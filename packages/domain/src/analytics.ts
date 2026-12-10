/**
 * Analytics tự lưu (D80): bảng `events` chỉ INSERT, không dịch vụ ngoài.
 * - Client gọi `trackClientEvent` (qua analytics.track) với anonId ngẫu nhiên; props đã lọc ở validation.
 * - Domain tự ghi sự kiện phía server (`recordEvent`) ở các điểm tự nhiên: login_complete, onboarding_complete,
 *   milestone_check, proof_submit, save.
 * - `getMetrics` tổng hợp phễu theo tuần ISO (giờ Việt Nam) cho biên tập viên.
 */
import type { Prisma } from "@skillverse/db";
import { ANALYTICS_EVENTS, SERVER_ONLY_EVENTS, sanitizeEventProps, type AnalyticsEventName } from "@skillverse/validation";
import { getConfig, type RateLimits } from "./config";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { hitRateLimit, rateLimitKey } from "./rateLimit";

/** anon_id của sự kiện do server ghi (không có id ẩn danh của trình duyệt). */
export const SERVER_ANON_ID = "server";

type EventProps = Record<string, string | number | boolean | null>;

/** Ghi một sự kiện phía server, trong transaction của người gọi nếu có. Props vẫn đi qua bộ lọc dữ liệu cá nhân. */
export async function recordEvent(
  db: Db,
  p: { name: AnalyticsEventName; userId?: string | null; anonId?: string | null; props?: Record<string, unknown>; now?: Date },
): Promise<void> {
  await db.event.create({
    data: {
      name: p.name,
      userId: p.userId ?? null,
      anonId: p.anonId ?? SERVER_ANON_ID,
      props: sanitizeEventProps(p.props ?? {}) as Prisma.InputJsonValue,
      createdAt: p.now ?? new Date(),
    },
  });
}

/**
 * Sự kiện từ client (công khai). Giới hạn `rate_limits.analytics_per_minute` cho mỗi anonId;
 * vượt giới hạn → TOO_MANY_REQUESTS (reason RATE_LIMITED), không ghi.
 */
export async function trackClientEvent(
  db: Db,
  p: { name: AnalyticsEventName; anonId: string; userId?: string | null; props?: EventProps; now?: Date },
): Promise<{ ok: true }> {
  const now = p.now ?? new Date();
  const limits = await getConfig<RateLimits>(db, "rate_limits");
  const rl = await hitRateLimit(db, {
    key: rateLimitKey("analytics", p.anonId),
    limit: limits.analytics_per_minute,
    windowSeconds: 60,
    now,
  });
  if (!rl.allowed) throw new DomainError("TOO_MANY_REQUESTS", "Quá nhiều sự kiện, thử lại sau.", "RATE_LIMITED");
  await recordEvent(db, { name: p.name, anonId: p.anonId, userId: p.userId ?? null, props: p.props, now });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// admin.metrics
// ---------------------------------------------------------------------------

export type WeeklyMetrics = {
  /** Thứ Hai đầu tuần (giờ Việt Nam), dạng YYYY-MM-DD. */
  weekStart: string;
  /** Nhãn tuần ISO, vd. "2026-W50". */
  isoWeek: string;
  /** Số "người" khác nhau mỗi sự kiện (user_id nếu đã đăng nhập, không thì anon_id). Đủ mọi tên trong ANALYTICS_EVENTS. */
  events: Record<AnalyticsEventName, number>;
  /** Tài khoản tạo trong tuần. */
  signups: number;
  /** Trong số đó: tick hoặc nộp mốc đầu tiên trong activation_hours giờ sau khi đăng ký. */
  activated: number;
  /** activated / signups (null khi không có đăng ký). */
  activationRate: number | null;
  /** Quay lại ở tuần +1 / +4 sau tuần đăng ký (null khi tuần đó chưa tới). */
  retention: { cohortSize: number; w1: number | null; w4: number | null; w1Rate: number | null; w4Rate: number | null };
  /** login_start → login_complete theo `props.method`. */
  logins: { method: string; starts: number; completes: number }[];
  /**
   * D94: kênh gọi lại — TỔNG SỐ LƯỢT trong tuần (không phải số người; số người đã có ở `events`): email đã gửi và lượt
   * hủy nhận theo loại (activity = thông báo hoạt động, digest = bản tin tuần), số lần đẩy web push.
   */
  delivery: {
    emailSent: { activity: number; digest: number; total: number };
    emailUnsubscribes: { activity: number; digest: number; total: number };
    pushSent: number;
  };
  /**
   * D93: trong số tài khoản tạo trong tuần, bao nhiêu người NHẬN ít nhất một cảm xúc (`reaction_received`) trong
   * 7 ngày đầu. `rate` null khi không có đăng ký.
   */
  firstWeekReaction: { count: number; rate: number | null };
  /**
   * Giữ chân người dùng HIỆN TẠI (chỉ số định hướng Giai đoạn 3): trong số người hoạt động ở tuần TRƯỚC
   * (`activeLastWeek`), bao nhiêu người quay lại tuần này (`returned`). `rate` null khi tuần trước không có ai.
   * Tuần đang chạy vẫn tính — số tăng dần tới hết tuần.
   */
  currentUserRetention: { activeLastWeek: number; returned: number; rate: number | null };
};

export type Metrics = {
  generatedAt: Date;
  timezone: "Asia/Ho_Chi_Minh";
  activationHours: number;
  /** Tuần cũ trước, tuần hiện tại (chưa trọn) sau cùng. */
  weeks: WeeklyMetrics[];
};

const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;

/** Thứ Hai đầu tuần ISO theo giờ Việt Nam, biểu diễn bằng Date 00:00 UTC của ngày đó. */
export function isoWeekStartVn(now: Date): Date {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const dow = (new Date(day).getUTCDay() + 6) % 7; // 0 = thứ Hai
  return new Date(day - dow * DAY_MS);
}

/** Nhãn tuần ISO 8601 ("YYYY-Www") của một ngày (00:00 UTC). */
export function isoWeekLabel(dayUtc: Date): string {
  const d = new Date(dayUtc.getTime());
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow + 3); // thứ Năm của tuần quyết định năm ISO
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const fdow = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - fdow + 3);
  const week = 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * DAY_MS));
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const rate = (a: number | null, b: number) => (a === null || b === 0 ? null : a / b);

/**
 * Phễu theo tuần ISO cho `weeks` tuần gần nhất (gồm tuần hiện tại). Chỉ trả số đếm — không có dòng dữ liệu cá nhân.
 * "Hoạt động" để tính quay lại = có sự kiện gắn user_id, tự đánh dấu mốc, nộp bằng chứng hoặc chấm duyệt trong tuần đó.
 */
export async function getMetrics(db: Db, p: { weeks?: number; now?: Date } = {}): Promise<Metrics> {
  const now = p.now ?? new Date();
  const weeks = Math.min(26, Math.max(1, Math.floor(p.weeks ?? 8)));
  const { activation_hours: activationHours } = await getConfig<{ activation_hours: number }>(db, "metrics_rules");
  const currentWeek = isoWeekStartVn(now);
  const firstWeek = new Date(currentWeek.getTime() - (weeks - 1) * 7 * DAY_MS);
  /** Mốc thời gian thật của 00:00 thứ Hai đầu tiên theo giờ Việt Nam. */
  const from = new Date(firstWeek.getTime() - VN_OFFSET_MS);

  const eventRows = await db.$queryRaw<{ week: Date; name: string; actors: bigint }[]>`
    SELECT date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS week, name,
           COUNT(DISTINCT COALESCE(user_id::text, anon_id)) AS actors
    FROM events WHERE created_at >= ${from}
    GROUP BY 1, 2`;

  const loginRows = await db.$queryRaw<{ week: Date; name: string; method: string; actors: bigint }[]>`
    SELECT date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS week, name,
           COALESCE(props->>'method', 'unknown') AS method,
           COUNT(DISTINCT COALESCE(user_id::text, anon_id)) AS actors
    FROM events WHERE created_at >= ${from} AND name IN ('login_start', 'login_complete')
    GROUP BY 1, 2, 3`;

  const passive = [...SERVER_ONLY_EVENTS] as string[];
  const deliveryRows = await db.$queryRaw<{ week: Date; name: string; kind: string; n: bigint }[]>`
    SELECT date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS week, name,
           COALESCE(props->>'kind', '') AS kind, COUNT(*) AS n
    FROM events WHERE created_at >= ${from} AND name IN ('email_sent', 'email_unsubscribe', 'push_sent')
    GROUP BY 1, 2, 3`;

  const cohortRows = await db.$queryRaw<{ week: Date; signups: bigint; activated: bigint; w1: bigint; w4: bigint; reacted: bigint }[]>`
    WITH cohort AS (
      SELECT id, created_at, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS week
      FROM users WHERE created_at >= ${from}
    ),
    act AS (
      -- Sự kiện server ghi cho NGƯỜI NHẬN (email / push đã gửi, được thả cảm xúc) không phải là "hoạt động".
      SELECT user_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS week
        FROM events WHERE user_id IS NOT NULL AND created_at >= ${from} AND name <> ALL(${passive}::text[])
      UNION
      SELECT user_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        FROM milestone_checks WHERE created_at >= ${from}
      UNION
      SELECT user_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        FROM proofs WHERE created_at >= ${from}
      UNION
      SELECT reviewer_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        FROM reviews WHERE created_at >= ${from}
    )
    SELECT c.week,
      COUNT(*) AS signups,
      COUNT(*) FILTER (WHERE
        EXISTS (SELECT 1 FROM milestone_checks m WHERE m.user_id = c.id
                AND m.created_at < c.created_at + make_interval(hours => ${activationHours}::int))
        OR EXISTS (SELECT 1 FROM proofs pr WHERE pr.user_id = c.id
                AND pr.created_at < c.created_at + make_interval(hours => ${activationHours}::int))
      ) AS activated,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM act a WHERE a.user_id = c.id AND a.week = c.week + 7)) AS w1,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM act a WHERE a.user_id = c.id AND a.week = c.week + 28)) AS w4,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM events e WHERE e.user_id = c.id AND e.name = 'reaction_received'
                AND e.created_at < c.created_at + interval '7 days')) AS reacted
    FROM cohort c GROUP BY 1`;

  /** Cùng định nghĩa "hoạt động" với nhóm đăng ký ở trên, lùi thêm một tuần để tuần đầu tiên có tuần trước. */
  const fromPrev = new Date(from.getTime() - 7 * DAY_MS);
  const returnRows = await db.$queryRaw<{ week: Date; active: bigint; returned: bigint }[]>`
    WITH act AS (
      SELECT user_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS week
        FROM events WHERE user_id IS NOT NULL AND created_at >= ${fromPrev} AND name <> ALL(${passive}::text[])
      UNION
      SELECT user_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        FROM milestone_checks WHERE created_at >= ${fromPrev}
      UNION
      SELECT user_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        FROM proofs WHERE created_at >= ${fromPrev}
      UNION
      SELECT reviewer_id, date_trunc('week', created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
        FROM reviews WHERE created_at >= ${fromPrev}
    )
    SELECT a.week,
      COUNT(*) AS active,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM act b WHERE b.user_id = a.user_id AND b.week = a.week + 7)) AS returned
    FROM act a GROUP BY 1`;

  const out: WeeklyMetrics[] = [];
  for (let i = 0; i < weeks; i++) {
    const start = new Date(firstWeek.getTime() + i * 7 * DAY_MS);
    const key = ymd(start);
    const events = Object.fromEntries(ANALYTICS_EVENTS.map((n) => [n, 0])) as Record<AnalyticsEventName, number>;
    for (const r of eventRows) {
      if (ymd(r.week) === key && (ANALYTICS_EVENTS as readonly string[]).includes(r.name)) {
        events[r.name as AnalyticsEventName] = Number(r.actors);
      }
    }
    const methods = new Map<string, { method: string; starts: number; completes: number }>();
    for (const r of loginRows) {
      if (ymd(r.week) !== key) continue;
      const m = methods.get(r.method) ?? { method: r.method, starts: 0, completes: 0 };
      if (r.name === "login_start") m.starts = Number(r.actors);
      else m.completes = Number(r.actors);
      methods.set(r.method, m);
    }
    const c = cohortRows.find((r) => ymd(r.week) === key);
    const delivered = (name: string, kind?: string) =>
      deliveryRows
        .filter((r) => ymd(r.week) === key && r.name === name && (kind === undefined || r.kind === kind))
        .reduce((n, r) => n + Number(r.n), 0);
    const byKind = (name: string) => ({ activity: delivered(name, "activity"), digest: delivered(name, "digest"), total: delivered(name) });
    const signups = Number(c?.signups ?? 0);
    const activated = Number(c?.activated ?? 0);
    // Tuần +1 / +4 đã bắt đầu thì mới có số (tuần đang chạy vẫn tính, số sẽ tăng dần).
    const reached = (offsetWeeks: number) => start.getTime() + offsetWeeks * 7 * DAY_MS <= currentWeek.getTime();
    const w1 = reached(1) ? Number(c?.w1 ?? 0) : null;
    const w4 = reached(4) ? Number(c?.w4 ?? 0) : null;
    const prevKey = ymd(new Date(start.getTime() - 7 * DAY_MS));
    const ret = returnRows.find((r) => ymd(r.week) === prevKey);
    const activeLastWeek = Number(ret?.active ?? 0);
    const returned = Number(ret?.returned ?? 0);
    out.push({
      weekStart: key,
      isoWeek: isoWeekLabel(start),
      events,
      signups,
      activated,
      activationRate: rate(activated, signups),
      retention: { cohortSize: signups, w1, w4, w1Rate: rate(w1, signups), w4Rate: rate(w4, signups) },
      logins: [...methods.values()].sort((a, b) => a.method.localeCompare(b.method)),
      delivery: { emailSent: byKind("email_sent"), emailUnsubscribes: byKind("email_unsubscribe"), pushSent: delivered("push_sent") },
      firstWeekReaction: { count: Number(c?.reacted ?? 0), rate: rate(Number(c?.reacted ?? 0), signups) },
      currentUserRetention: { activeLastWeek, returned, rate: rate(returned, activeLastWeek) },
    });
  }
  return { generatedAt: now, timezone: "Asia/Ho_Chi_Minh", activationHours, weeks: out };
}
