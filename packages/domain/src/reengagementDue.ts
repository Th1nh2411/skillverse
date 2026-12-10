/**
 * "Kênh gọi lại có việc không?" cho /api/cron (D90–D92) — MỘT truy vấn EXISTS trên index, tách khỏi câu hỏi chung của
 * `getCronDue` để hai nhóm tác vụ không sửa chung một câu SQL. Bản tin tuần đến hạn theo đồng hồ (tối Chủ nhật giờ
 * Việt Nam): cấu hình của nó được đọc ngay trong cùng truy vấn.
 */
import type { Db } from "./db";
import { inDigestWindow, type EmailRules } from "./emailOutbox";

export async function getReengagementDue(db: Db, p: { now?: Date } = {}): Promise<{ email: boolean; push: boolean }> {
  const now = p.now ?? new Date();
  const rows = await db.$queryRaw<{ email: boolean; push: boolean; digest: EmailRules["digest"] | null }[]>`
    WITH cfg AS (SELECT COALESCE((SELECT value FROM app_config WHERE key = 'email_rules'), '{}'::jsonb) AS v)
    SELECT
      (
        EXISTS (SELECT 1 FROM email_outbox WHERE status = 'pending' AND send_after <= ${now})
        OR EXISTS (
          -- Cùng điều kiện với collectActivityEmails: thông báo chưa đọc đã đủ "chín", người nhận còn nhận email,
          -- chưa nằm trong email hoạt động nào và chưa chạm trần một email mỗi activity_min_hours giờ.
          SELECT 1 FROM notifications n JOIN users u ON u.id = n.user_id, cfg
          WHERE n.read_at IS NULL
            AND n.created_at >= ${now}::timestamptz - make_interval(hours => COALESCE((cfg.v->>'activity_lookback_hours')::int, 72))
            AND n.created_at <= ${now}::timestamptz - make_interval(mins => COALESCE((cfg.v->>'activity_delay_minutes')::int, 15))
            AND n.kind IN (SELECT jsonb_array_elements_text(cfg.v->'activity_kinds'))
            AND u.deleted_at IS NULL AND u.status <> 'banned'
            AND u.email IS NOT NULL AND lower(split_part(u.email, '@', 2)) NOT IN (SELECT jsonb_array_elements_text(cfg.v->'skip_domains'))
            AND NOT EXISTS (SELECT 1 FROM notification_prefs np WHERE np.user_id = n.user_id AND np.email_activity = false)
            AND NOT EXISTS (
              SELECT 1 FROM email_outbox o
              WHERE o.user_id = n.user_id AND o.kind = 'activity'
                AND ((o.payload->>'until')::timestamptz >= n.created_at
                  OR o.created_at > ${now}::timestamptz - make_interval(hours => COALESCE((cfg.v->>'activity_min_hours')::int, 24)))
            )
        )
      ) AS email,
      (
        EXISTS (SELECT 1 FROM push_outbox WHERE status = 'pending' AND send_after <= ${now})
        OR (
          EXISTS (SELECT 1 FROM push_subscriptions WHERE failed_at IS NULL)
          AND EXISTS (
            SELECT 1 FROM notifications n
            WHERE n.read_at IS NULL
              AND n.created_at >= ${now}::timestamptz - make_interval(mins =>
                COALESCE((SELECT (value->>'scan_minutes')::int FROM app_config WHERE key = 'push_rules'), 180))
              AND n.kind IN (SELECT jsonb_array_elements_text(value->'kinds') FROM app_config WHERE key = 'push_rules')
              AND NOT EXISTS (SELECT 1 FROM push_outbox o WHERE o.dedupe_key = 'n:' || n.id::text)
          )
        )
      ) AS push,
      (SELECT v->'digest' FROM cfg) AS digest`;
  const r = rows[0]!;
  return { email: r.email || (r.digest ? inDigestWindow(now, r.digest) : false), push: r.push };
}
