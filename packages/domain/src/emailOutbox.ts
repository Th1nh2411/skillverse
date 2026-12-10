/**
 * D90 / D91: email gọi lại — kênh chính của vòng quay lại.
 *
 * Nguồn sự kiện là bảng `notifications` (đã ghi trong transaction của thao tác gốc, nên không sự kiện nào bị mất).
 * Cron mỗi giờ:
 *   1. `collectActivityEmails` — gom thông báo CHƯA ĐỌC của mỗi người thành MỘT hàng `email_outbox` (không phải mỗi sự
 *      kiện một email), tối đa một email hoạt động mỗi người mỗi `activity_min_hours` giờ.
 *   2. `collectWeeklyDigests` — tối Chủ nhật giờ Việt Nam, mỗi người một hàng cho mỗi tuần ISO (kể cả hàng "bỏ qua").
 *   3. `drainEmailOutbox` — gửi từng lô nhỏ qua `EmailSender` được truyền vào, có thử lại và trần mỗi ngày.
 * Mọi bước đều chạy lại được: khóa `dedupe_key` duy nhất, hàng được giữ chỗ trước khi gửi.
 *
 * Mọi giới hạn / thời điểm nằm ở `app_config.email_rules`. Module này không đọc biến môi trường và không biết SMTP.
 */
import type { Prisma } from "@skillverse/db";
import { SERVER_ONLY_EVENTS } from "@skillverse/validation";
import { isoWeekLabel, isoWeekStartVn, recordEvent } from "./analytics";
import { getConfig } from "./config";
import type { Db } from "./db";
import type { UnsubscribeKind } from "./notifyPrefs";
import { visibleTip } from "./tips";

export type EmailRules = {
  /** Loại thông báo (notifications.kind) được đưa vào email hoạt động. */
  activity_kinds: string[];
  /** Khoảng cách tối thiểu giữa hai email hoạt động của một người. */
  activity_min_hours: number;
  /** Thông báo phải chưa đọc ít nhất chừng này phút (người đang mở ứng dụng thì không cần email). */
  activity_delay_minutes: number;
  activity_lookback_hours: number;
  activity_max_items: number;
  /** Tên miền email không bao giờ gửi (địa chỉ seed). */
  skip_domains: string[];
  /** Số email tối đa mỗi lượt cron. */
  send_batch: number;
  /** Trần email trong 24 giờ (gói SMTP miễn phí). */
  daily_cap: number;
  max_attempts: number;
  retry_minutes: number;
  /** Hàng đã xong (sent / skipped / failed) cũ hơn số ngày này được dọn. */
  retain_days: number;
  digest: {
    enabled: boolean;
    /** Thứ trong tuần theo giờ Việt Nam, 0 = Chủ nhật. */
    dow: number;
    hour: number;
    /** Cron lỡ lượt vẫn kịp tạo bản tin trong cửa sổ này. */
    window_hours: number;
    batch: number;
    lookback_days: number;
    active_skip_hours: number;
    max_skills: number;
    tips_per_skill: number;
    /** Bản tin chưa gửi được sau chừng này giờ thì bỏ (tin tuần cũ không còn giá trị). */
    expire_hours: number;
  };
};

export function getEmailRules(db: Db): Promise<EmailRules> {
  return getConfig<EmailRules>(db, "email_rules");
}

export type EmailKind = "activity" | "digest";

export type ActivityItem = {
  /** Câu chính, vd. `Có người lưu mẹo "…" của bạn.` */
  text: string;
  /** Dòng phụ (vd. mẹo của người duyệt khi video chưa đạt). */
  detail: string | null;
  /** Đường dẫn trong ứng dụng (chưa có src). */
  path: string;
  /** Chữ trên link. */
  cta: string;
};
export type ActivityPayload = { until: string; items: ActivityItem[]; more: number };

export type DigestSkill = {
  name: string;
  slug: string;
  /** "Mốc tiếp theo của bạn" (null nếu đã xong mọi mốc). */
  nextMilestone: string | null;
  /** Số người mới bắt đầu kỹ năng này trong tuần. */
  joined: number;
  tips: { title: string; saveCount: number }[];
};
export type DigestPayload = { week: string; skills: DigestSkill[] };

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
};
/** Gửi một email; ném lỗi nếu không gửi được (hàng sẽ được thử lại). */
export type EmailSender = (msg: OutgoingEmail) => Promise<void>;

export type EmailContext = {
  /** URL gốc của ứng dụng, không có dấu "/" cuối. */
  baseUrl: string;
  /** Link hủy nhận một chạm (token ký, không chứa dữ liệu cá nhân dạng đọc được). */
  unsubscribeUrl: (userId: string, kind: UnsubscribeKind) => string;
};

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * HOUR_MS;

const emailDomain = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

// ---------------------------------------------------------------------------
// 1. Email hoạt động
// ---------------------------------------------------------------------------

type NoteRow = { id: string; user_id: string; kind: string; ref_type: string | null; ref_id: string | null; created_at: Date };

/** Dựng các dòng của email hoạt động từ thông báo của MỘT người (đã gộp theo loại + đối tượng). */
async function buildActivityItems(db: Db, notes: NoteRow[], maxItems: number): Promise<{ items: ActivityItem[]; more: number }> {
  const groups = new Map<string, { kind: string; refType: string | null; refId: string | null; count: number; latest: number }>();
  for (const n of notes) {
    const k = `${n.kind}\n${n.ref_id ?? ""}`;
    const g = groups.get(k) ?? { kind: n.kind, refType: n.ref_type, refId: n.ref_id, count: 0, latest: 0 };
    g.count += 1;
    g.latest = Math.max(g.latest, n.created_at.getTime());
    groups.set(k, g);
  }
  const ordered = [...groups.values()].sort((a, b) => b.latest - a.latest);
  const shown = ordered.slice(0, Math.max(1, maxItems));

  const proofIds = shown.filter((g) => g.refType === "proof" && g.refId).map((g) => g.refId!);
  const postIds = shown.filter((g) => g.refType === "post" && g.refId).map((g) => g.refId!);
  const proofs = proofIds.length
    ? await db.proof.findMany({
        where: { id: { in: proofIds } },
        select: {
          id: true,
          targetLevel: true,
          skillId: true,
          skill: { select: { name: true } },
          reviews: { where: { verdict: "fail" }, orderBy: { createdAt: "asc" }, select: { tip: true, comment: true } },
        },
      })
    : [];
  const levels = proofs.length
    ? await db.skillLevel.findMany({
        where: { OR: proofs.map((p) => ({ skillId: p.skillId, level: p.targetLevel })) },
        select: { skillId: true, level: true, title: true },
      })
    : [];
  const posts = postIds.length
    ? await db.post.findMany({ where: { id: { in: postIds } }, select: { id: true, kind: true, title: true, skill: { select: { slug: true } } } })
    : [];
  const proofOf = new Map(proofs.map((p) => [p.id, p]));
  const postOf = new Map(posts.map((p) => [p.id, p]));

  const items: ActivityItem[] = [];
  for (const g of shown) {
    const proof = g.refId ? proofOf.get(g.refId) : undefined;
    const post = g.refId ? postOf.get(g.refId) : undefined;
    const milestone = proof
      ? (() => {
          const t = levels.find((l) => l.skillId === proof.skillId && l.level === proof.targetLevel)?.title;
          return t ? `mốc "${t}" (${proof.skill.name})` : `mốc ${proof.targetLevel} của ${proof.skill.name}`;
        })()
      : "một mốc";
    const postPath = post?.kind === "tip" && post.skill ? `/skills/${post.skill.slug}` : "/home";
    const what = post?.kind === "tip" && post.title ? `mẹo "${short(post.title, 60)}"` : "bài";
    switch (g.kind) {
      case "proof_passed":
        items.push({ text: `Video ${milestone} của bạn đã được duyệt. Chúc mừng bạn!`, detail: null, path: `/level-up/${g.refId}`, cta: "Xem thành tích" });
        break;
      case "proof_failed": {
        const fb = proof?.reviews.map((r) => r.tip ?? r.comment).find((t): t is string => !!t && t.trim().length > 0);
        items.push({
          text: `Video ${milestone} chưa qua lần này. Ai cũng cần vài lần thử.`,
          detail: fb ? `Mẹo từ người duyệt: "${short(fb.trim(), 200)}"` : null,
          path: `/proofs/${g.refId}`,
          cta: "Xem góp ý và thử lại",
        });
        break;
      }
      case "proof_expired":
        items.push({
          text: `Video ${milestone} chưa kịp được duyệt nên đã hết hạn. Mốc vẫn được giữ là Tự đánh dấu, bạn gửi lại lúc nào cũng được.`,
          detail: null,
          path: `/proofs/${g.refId}`,
          cta: "Xem video",
        });
        break;
      case "tip_saved":
        items.push({ text: `Có người lưu ${what} của bạn.`, detail: null, path: postPath, cta: "Xem mẹo" });
        break;
      case "tip_liked":
        items.push({ text: `Có người thích ${what} của bạn.`, detail: null, path: postPath, cta: "Xem mẹo" });
        break;
      case "post_reaction":
        items.push({ text: `Có người cổ vũ ${what} của bạn.`, detail: null, path: postPath, cta: "Xem bài" });
        break;
      case "post_comment":
        items.push({
          text: g.count > 1 ? `Có ${g.count} bình luận mới trên ${what} của bạn.` : `Có bình luận mới trên ${what} của bạn.`,
          detail: null,
          path: postPath,
          cta: "Xem bình luận",
        });
        break;
      case "proposal_comment":
        items.push({ text: "Có bình luận mới trên đề xuất của bạn.", detail: null, path: `/proposals/${g.refId}`, cta: "Xem đề xuất" });
        break;
      case "message":
        items.push({ text: "Bạn có tin nhắn mới.", detail: null, path: g.refId ? `/messages/${g.refId}` : "/messages", cta: "Mở tin nhắn" });
        break;
      default:
        items.push({ text: "Bạn có thông báo mới.", detail: null, path: "/notifications", cta: "Xem thông báo" });
    }
  }
  return { items, more: ordered.length - shown.length };
}

/**
 * Gom thông báo chưa đọc thành email hoạt động: MỘT hàng outbox mỗi người mỗi lượt, liệt kê mọi việc vừa xảy ra.
 * Điều kiện: loại thuộc `activity_kinds`; chưa đọc; tạo cách đây ≥ `activity_delay_minutes` và trong `activity_lookback_hours`;
 * mới hơn mốc `until` của email hoạt động trước; email trước đó cách ≥ `activity_min_hours`; người nhận còn hoạt động,
 * không tắt `email_activity`, email không thuộc `skip_domains`. Người dưới 16 tuổi VẪN nhận loại email này (không phải
 * tiếp thị). Khóa `activity:<user>:<giờ>` chặn hai lượt chạy song song tạo trùng.
 */
export async function collectActivityEmails(db: Db, p: { now?: Date } = {}): Promise<{ queued: number }> {
  const now = p.now ?? new Date();
  const rules = await getEmailRules(db);
  if (rules.activity_kinds.length === 0) return { queued: 0 };
  const since = new Date(now.getTime() - rules.activity_lookback_hours * HOUR_MS);
  const until = new Date(now.getTime() - rules.activity_delay_minutes * MIN_MS);
  const capFrom = new Date(now.getTime() - rules.activity_min_hours * HOUR_MS);
  const notes = await db.$queryRaw<NoteRow[]>`
    WITH last AS (
      SELECT DISTINCT ON (user_id) user_id, created_at, (payload->>'until')::timestamptz AS until
      FROM email_outbox WHERE kind = 'activity'
      ORDER BY user_id, created_at DESC
    )
    SELECT n.id, n.user_id, n.kind, n.ref_type, n.ref_id, n.created_at
    FROM notifications n
    JOIN users u ON u.id = n.user_id
    LEFT JOIN last l ON l.user_id = n.user_id
    WHERE n.read_at IS NULL
      AND n.kind = ANY(${rules.activity_kinds}::text[])
      AND n.created_at >= ${since} AND n.created_at <= ${until}
      AND u.deleted_at IS NULL AND u.status <> 'banned'
      AND u.email IS NOT NULL AND lower(split_part(u.email, '@', 2)) <> ALL(${rules.skip_domains}::text[])
      AND NOT EXISTS (SELECT 1 FROM notification_prefs np WHERE np.user_id = n.user_id AND np.email_activity = false)
      AND (l.user_id IS NULL OR (l.created_at <= ${capFrom} AND n.created_at > l.until))
    ORDER BY n.user_id, n.created_at DESC
    LIMIT 2000`;
  const byUser = new Map<string, NoteRow[]>();
  for (const n of notes) byUser.set(n.user_id, [...(byUser.get(n.user_id) ?? []), n]);
  const bucket = now.toISOString().slice(0, 13);
  let queued = 0;
  for (const [userId, list] of byUser) {
    const { items, more } = await buildActivityItems(db, list, rules.activity_max_items);
    if (items.length === 0) continue;
    const payload: ActivityPayload = { until: until.toISOString(), items, more };
    const r = await db.emailOutbox.createMany({
      data: [{ userId, kind: "activity", dedupeKey: `activity:${userId}:${bucket}`, payload: payload as Prisma.InputJsonValue, sendAfter: now, createdAt: now }],
      skipDuplicates: true,
    });
    queued += r.count;
  }
  return { queued };
}

// ---------------------------------------------------------------------------
// 2. Bản tin tuần
// ---------------------------------------------------------------------------

/** Đang trong cửa sổ tạo bản tin (vd. Chủ nhật 19:00–23:00 giờ Việt Nam)? */
export function inDigestWindow(now: Date, d: EmailRules["digest"]): boolean {
  if (!d.enabled) return false;
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  const h = local.getUTCHours();
  return local.getUTCDay() === d.dow && h >= d.hour && h < Math.min(24, d.hour + d.window_hours);
}

export type DigestResult = { inWindow: boolean; week: string; queued: number; skipped: number; remaining: boolean };

/**
 * Bản tin tuần theo kỹ năng đã chọn: mẹo mới nổi bật, số người mới bắt đầu, mốc tiếp theo của bạn.
 * Idempotent theo tuần ISO: mỗi người đúng một hàng `digest:<user>:<tuần>` — kể cả khi bị bỏ qua (status = skipped,
 * error = lý do) nên lượt chạy sau không xét lại. Mỗi lượt xử lý tối đa `digest.batch` người; còn người thì lượt cron
 * kế tiếp trong cửa sổ làm tiếp.
 * Không gửi: người dưới 16 tuổi (không bao giờ nhận email kiểu bản tin), người tắt `email_digest`, email seed, người
 * chưa chọn kỹ năng nào. Bỏ qua: tuần không có gì mới (`no_content`); người vừa hoạt động trong `active_skip_hours`
 * giờ mà từ đó không có mẹo mới (`active_nothing_new`).
 */
export async function collectWeeklyDigests(db: Db, p: { now?: Date; force?: boolean } = {}): Promise<DigestResult> {
  const now = p.now ?? new Date();
  const rules = await getEmailRules(db);
  const d = rules.digest;
  const week = isoWeekLabel(isoWeekStartVn(now));
  const out: DigestResult = { inWindow: p.force === true || inDigestWindow(now, d), week, queued: 0, skipped: 0, remaining: false };
  if (!out.inWindow) return out;
  const batch = Math.max(1, d.batch);
  const users = await db.$queryRaw<{ id: string }[]>`
    SELECT u.id FROM users u
    WHERE u.deleted_at IS NULL AND u.status <> 'banned' AND u.onboarded_at IS NOT NULL
      AND (u.age_band IS NULL OR u.age_band <> 'u16')
      AND u.email IS NOT NULL AND lower(split_part(u.email, '@', 2)) <> ALL(${rules.skip_domains}::text[])
      AND NOT EXISTS (SELECT 1 FROM notification_prefs np WHERE np.user_id = u.id AND np.email_digest = false)
      AND NOT EXISTS (SELECT 1 FROM email_outbox o WHERE o.dedupe_key = 'digest:' || u.id::text || ':' || ${week})
      AND (EXISTS (SELECT 1 FROM user_skills us WHERE us.user_id = u.id)
           OR EXISTS (SELECT 1 FROM skill_follows sf WHERE sf.user_id = u.id))
    ORDER BY u.id LIMIT ${batch + 1}`;
  out.remaining = users.length > batch;
  const ids = users.slice(0, batch).map((u) => u.id);
  if (ids.length === 0) return out;

  const since = new Date(now.getTime() - d.lookback_days * DAY_MS);
  const chosen = await db.$queryRaw<{ user_id: string; skill_id: string; slug: string; name: string; max_level: number; level: number; checked: number }[]>`
    SELECT c.user_id, s.id AS skill_id, s.slug, s.name, s.max_level,
           COALESCE((SELECT us.level FROM user_skills us WHERE us.user_id = c.user_id AND us.skill_id = s.id), 0)::int AS level,
           COALESCE((SELECT max(sl.level) FROM milestone_checks mc JOIN skill_levels sl ON sl.id = mc.skill_level_id
                     WHERE mc.user_id = c.user_id AND sl.skill_id = s.id), 0)::int AS checked
    FROM (
      SELECT user_id, skill_id FROM user_skills WHERE user_id = ANY(${ids}::uuid[])
      UNION
      SELECT user_id, skill_id FROM skill_follows WHERE user_id = ANY(${ids}::uuid[])
    ) c
    JOIN skills s ON s.id = c.skill_id AND s.status = 'active'`;
  const activeFrom = new Date(now.getTime() - d.active_skip_hours * HOUR_MS);
  const activeRows = await db.$queryRaw<{ user_id: string; last: Date }[]>`
    SELECT user_id, max(created_at) AS last FROM events
    WHERE user_id = ANY(${ids}::uuid[]) AND created_at >= ${activeFrom} AND created_at <= ${now}
      AND name <> ALL(${[...SERVER_ONLY_EVENTS]}::text[])
    GROUP BY user_id`;
  const lastActive = new Map(activeRows.map((r) => [r.user_id, r.last]));

  // Dữ liệu theo kỹ năng không phụ thuộc người nhận (trừ việc loại chính họ) → nạp một lần cho cả lô.
  const skillIds = [...new Set(chosen.map((c) => c.skill_id))];
  const tipRows = skillIds.length
    ? await db.post.findMany({
        where: { ...visibleTip, skillId: { in: skillIds }, createdAt: { gte: since, lte: now } },
        orderBy: [{ saveCount: "desc" }, { likeCount: "desc" }, { createdAt: "desc" }],
        select: { skillId: true, authorId: true, title: true, saveCount: true, createdAt: true },
        take: 1000,
      })
    : [];
  const joinRows = skillIds.length
    ? await db.$queryRaw<{ skill_id: string; user_id: string }[]>`
        SELECT skill_id, user_id FROM skill_follows
        WHERE skill_id = ANY(${skillIds}::uuid[]) AND created_at >= ${since} AND created_at <= ${now}
        UNION
        SELECT sl.skill_id, mc.user_id FROM milestone_checks mc JOIN skill_levels sl ON sl.id = mc.skill_level_id
        WHERE sl.skill_id = ANY(${skillIds}::uuid[]) AND sl.level = 1 AND mc.created_at >= ${since} AND mc.created_at <= ${now}`
    : [];
  const levelRows = skillIds.length
    ? await db.skillLevel.findMany({ where: { skillId: { in: skillIds } }, select: { skillId: true, level: true, title: true } })
    : [];
  const titleOf = (skillId: string, level: number) => levelRows.find((l) => l.skillId === skillId && l.level === level)?.title ?? `Mốc ${level}`;

  for (const userId of ids) {
    const seenAt = lastActive.get(userId);
    let freshTips = 0;
    const skills = chosen
      .filter((c) => c.user_id === userId)
      .map((c) => {
        const tips = tipRows.filter((t) => t.skillId === c.skill_id && t.authorId !== userId && t.title);
        if (seenAt) freshTips += tips.filter((t) => t.createdAt.getTime() > seenAt.getTime()).length;
        const next = Math.max(c.level, c.checked) + 1;
        return {
          name: c.name,
          slug: c.slug,
          nextMilestone: next <= c.max_level ? titleOf(c.skill_id, next) : null,
          joined: new Set(joinRows.filter((j) => j.skill_id === c.skill_id && j.user_id !== userId).map((j) => j.user_id)).size,
          tips: tips.slice(0, Math.max(1, d.tips_per_skill)).map((t) => ({ title: t.title!, saveCount: t.saveCount })),
        } satisfies DigestSkill;
      })
      .filter((s) => s.tips.length > 0 || s.joined > 0)
      .sort((a, b) => b.tips.length - a.tips.length || b.joined - a.joined || a.name.localeCompare(b.name))
      .slice(0, Math.max(1, d.max_skills));
    const reason = skills.length === 0 ? "no_content" : seenAt && freshTips === 0 ? "active_nothing_new" : null;
    const payload: DigestPayload = { week, skills: reason ? [] : skills };
    const r = await db.emailOutbox.createMany({
      data: [
        {
          userId,
          kind: "digest",
          dedupeKey: `digest:${userId}:${week}`,
          payload: payload as Prisma.InputJsonValue,
          status: reason ? "skipped" : "pending",
          error: reason,
          sendAfter: now,
          createdAt: now,
        },
      ],
      skipDuplicates: true,
    });
    if (r.count > 0) {
      if (reason) out.skipped += 1;
      else out.queued += 1;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dựng nội dung
// ---------------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function link(ctx: EmailContext, path: string, src: "email_activity" | "email_digest"): string {
  return `${ctx.baseUrl}${path}${path.includes("?") ? "&" : "?"}src=${src}`;
}

const WRAP = 'style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:16px;line-height:1.55;color:#1a2b22;max-width:520px;margin:0 auto;padding:8px 4px"';
const LINK = 'style="color:#1f4d36;font-weight:600"';
const MUTED = 'style="color:#5b6b62;font-size:13px;line-height:1.5;margin:24px 0 0;border-top:1px solid #e3e8e4;padding-top:12px"';

function footer(unsub: string, what: string): { text: string; html: string } {
  return {
    text: `\n--\nBạn nhận email này vì ${what} trên SkillVerse.\nKhông muốn nhận nữa? Hủy bằng một chạm: ${unsub}\n`,
    html: `<p ${MUTED}>Bạn nhận email này vì ${esc(what)} trên SkillVerse. Không muốn nhận nữa? <a href="${esc(unsub)}" style="color:#5b6b62">Hủy nhận bằng một chạm</a>.</p>`,
  };
}

function unsubHeaders(unsub: string): Record<string, string> {
  // RFC 8058: hộp thư (Gmail, Yahoo...) POST thẳng tới URL này khi người dùng bấm "Hủy đăng ký".
  return { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

/** Email hoạt động: một email, mỗi việc một dòng. Chữ thuần + HTML tối giản, CSS nội dòng, không ảnh theo dõi. */
export function renderActivityEmail(p: { to: string; userId: string; payload: ActivityPayload; ctx: EmailContext }): OutgoingEmail {
  const { items, more } = p.payload;
  const unsub = p.ctx.unsubscribeUrl(p.userId, "activity");
  const total = items.length + more;
  const subject = total === 1 ? short(items[0]!.text.replace(/[.!]+$/, ""), 90) : `Bạn có ${total} điều mới trên SkillVerse`;
  const moreLine = more > 0 ? `Và ${more} cập nhật khác đang chờ bạn.` : null;
  const all = link(p.ctx, "/notifications", "email_activity");
  const f = footer(unsub, "có hoạt động liên quan tới bạn");
  const text =
    `Chào bạn,\n\n` +
    items.map((i) => `- ${i.text}${i.detail ? `\n  ${i.detail}` : ""}\n  ${i.cta}: ${link(p.ctx, i.path, "email_activity")}`).join("\n\n") +
    (moreLine ? `\n\n${moreLine}\n${all}` : "") +
    `\n\nHẹn gặp bạn trên SkillVerse.\n` +
    f.text;
  const html =
    `<div ${WRAP}><p style="margin:0 0 16px">Chào bạn,</p>` +
    items
      .map(
        (i) =>
          `<div style="margin:0 0 16px;padding:12px 14px;background:#f4f7f4;border-radius:10px"><p style="margin:0 0 6px">${esc(i.text)}</p>` +
          (i.detail ? `<p style="margin:0 0 6px;color:#3d5347;font-style:italic">${esc(i.detail)}</p>` : "") +
          `<p style="margin:0"><a href="${esc(link(p.ctx, i.path, "email_activity"))}" ${LINK}>${esc(i.cta)}</a></p></div>`,
      )
      .join("") +
    (moreLine ? `<p style="margin:0 0 16px">${esc(moreLine)} <a href="${esc(all)}" ${LINK}>Xem tất cả</a></p>` : "") +
    `<p style="margin:0">Hẹn gặp bạn trên SkillVerse.</p>${f.html}</div>`;
  return { to: p.to, subject, text, html, headers: unsubHeaders(unsub) };
}

/** Bản tin tuần theo kỹ năng đã chọn. */
export function renderDigestEmail(p: { to: string; userId: string; payload: DigestPayload; ctx: EmailContext }): OutgoingEmail {
  const { skills } = p.payload;
  const unsub = p.ctx.unsubscribeUrl(p.userId, "digest");
  const first = skills[0]!;
  const tipCount = skills.reduce((n, s) => n + s.tips.length, 0);
  const subject =
    tipCount > 0
      ? short(`Tuần này ở ${first.name}: ${tipCount} mẹo mới đáng thử`, 90)
      : short(`${first.joined} người mới cùng học ${first.name} tuần này`, 90);
  const f = footer(unsub, "bạn đang theo các kỹ năng này");
  const blockText = (s: DigestSkill) =>
    [
      `${s.name.toUpperCase()}`,
      ...s.tips.map((t) => `- Mẹo: ${t.title}${t.saveCount > 0 ? ` (${t.saveCount} lượt lưu)` : ""}`),
      s.joined > 0 ? `- ${s.joined} người mới bắt đầu tuần này` : null,
      s.nextMilestone ? `- Mốc tiếp theo của bạn: ${s.nextMilestone}` : null,
      `  Xem: ${link(p.ctx, `/skills/${s.slug}`, "email_digest")}`,
    ]
      .filter((l): l is string => l !== null)
      .join("\n");
  const text = `Chào bạn,\n\nTuần qua ở các kỹ năng bạn chọn:\n\n${skills.map(blockText).join("\n\n")}\n\nChúc bạn một tuần luyện tập vui.\n${f.text}`;
  const blockHtml = (s: DigestSkill) =>
    `<div style="margin:0 0 16px;padding:12px 14px;background:#f4f7f4;border-radius:10px">` +
    `<p style="margin:0 0 8px;font-weight:700">${esc(s.name)}</p>` +
    s.tips
      .map((t) => `<p style="margin:0 0 6px">Mẹo: ${esc(t.title)}${t.saveCount > 0 ? ` <span style="color:#5b6b62">(${t.saveCount} lượt lưu)</span>` : ""}</p>`)
      .join("") +
    (s.joined > 0 ? `<p style="margin:0 0 6px">${s.joined} người mới bắt đầu tuần này.</p>` : "") +
    (s.nextMilestone ? `<p style="margin:0 0 6px">Mốc tiếp theo của bạn: <strong>${esc(s.nextMilestone)}</strong></p>` : "") +
    `<p style="margin:0"><a href="${esc(link(p.ctx, `/skills/${s.slug}`, "email_digest"))}" ${LINK}>Xem ${esc(s.name)}</a></p></div>`;
  const html =
    `<div ${WRAP}><p style="margin:0 0 16px">Chào bạn, tuần qua ở các kỹ năng bạn chọn:</p>` +
    skills.map(blockHtml).join("") +
    `<p style="margin:0">Chúc bạn một tuần luyện tập vui.</p>${f.html}</div>`;
  return { to: p.to, subject, text, html, headers: unsubHeaders(unsub) };
}

// ---------------------------------------------------------------------------
// 3. Gửi
// ---------------------------------------------------------------------------

export type EmailDrainResult = { sent: number; skipped: number; retried: number; failed: number; capped: boolean };

type ClaimedEmail = { id: string; user_id: string; kind: EmailKind; payload: unknown; attempts: number };

/**
 * Gửi các email đến hạn, email hoạt động trước bản tin. Mỗi lượt tối đa `send_batch`, và không vượt `daily_cap` email
 * trong 24 giờ. Hàng được giữ chỗ trước khi gửi (tăng `attempts`, dời `send_after` theo cấp số nhân) nên hai lượt
 * chạy song song không gửi trùng; lỗi SMTP → tự thử lại, quá `max_attempts` → failed. Kiểm tra lại tùy chọn và trạng
 * thái người nhận NGAY trước khi gửi (hủy nhận sau khi xếp hàng vẫn có hiệu lực). Bản tin để quá `digest.expire_hours` → bỏ.
 */
export async function drainEmailOutbox(
  db: Db,
  p: { send: EmailSender; ctx: EmailContext; now?: Date; limit?: number },
): Promise<EmailDrainResult> {
  const now = p.now ?? new Date();
  const rules = await getEmailRules(db);
  const res: EmailDrainResult = { sent: 0, skipped: 0, retried: 0, failed: 0, capped: false };

  const stale = await db.emailOutbox.updateMany({
    where: { kind: "digest", status: "pending", createdAt: { lt: new Date(now.getTime() - rules.digest.expire_hours * HOUR_MS) } },
    data: { status: "skipped", error: "stale" },
  });
  res.skipped += stale.count;

  const sentToday = await db.emailOutbox.count({ where: { status: "sent", sentAt: { gt: new Date(now.getTime() - DAY_MS) } } });
  const room = rules.daily_cap - sentToday;
  if (room <= 0) {
    res.capped = true;
    return res;
  }
  const take = Math.max(1, Math.min(p.limit ?? rules.send_batch, room));
  const rows = await db.$queryRaw<ClaimedEmail[]>`
    UPDATE email_outbox
    SET attempts = attempts + 1,
        send_after = ${now}::timestamptz + make_interval(mins => ${rules.retry_minutes}::int * (2 ^ LEAST(attempts, 6))::int)
    WHERE id IN (
      SELECT id FROM email_outbox WHERE status = 'pending' AND send_after <= ${now}
      ORDER BY (kind = 'activity') DESC, send_after ASC LIMIT ${take} FOR UPDATE SKIP LOCKED
    )
    RETURNING id, user_id, kind, payload, attempts`;
  if (rows.length === 0) return res;
  // Lô chạm trần → báo để người vận hành biết còn email đang chờ tới lượt sau.
  res.capped = rows.length === room;

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const users = await db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, status: true, deletedAt: true, ageBand: true } });
  const prefs = await db.notificationPrefs.findMany({ where: { userId: { in: userIds } } });
  const userOf = new Map(users.map((u) => [u.id, u]));
  const prefOf = new Map(prefs.map((x) => [x.userId, x]));

  for (const r of rows) {
    const u = userOf.get(r.user_id);
    const pref = prefOf.get(r.user_id);
    const skip = async (reason: string) => {
      await db.emailOutbox.updateMany({ where: { id: r.id }, data: { status: "skipped", error: reason } });
      res.skipped += 1;
    };
    if (!u || u.deletedAt || u.status === "banned") {
      await skip("user_unavailable");
      continue;
    }
    // D114: tài khoản Zalo / Facebook không có email → không có gì để gửi.
    const to = u.email;
    if (!to) {
      await skip("no_email");
      continue;
    }
    if (rules.skip_domains.includes(emailDomain(to))) {
      await skip("skip_domain");
      continue;
    }
    if (r.kind === "activity" ? pref?.emailActivity === false : pref?.emailDigest === false) {
      await skip("unsubscribed");
      continue;
    }
    if (r.kind === "digest" && u.ageBand === "u16") {
      await skip("under_16");
      continue;
    }
    try {
      const msg =
        r.kind === "activity"
          ? renderActivityEmail({ to, userId: u.id, payload: r.payload as ActivityPayload, ctx: p.ctx })
          : renderDigestEmail({ to, userId: u.id, payload: r.payload as DigestPayload, ctx: p.ctx });
      await p.send(msg);
      await db.emailOutbox.updateMany({ where: { id: r.id }, data: { status: "sent", sentAt: now, error: null } });
      await recordEvent(db, { name: "email_sent", userId: u.id, props: { kind: r.kind }, now });
      res.sent += 1;
    } catch (e) {
      const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      const giveUp = r.attempts >= rules.max_attempts;
      await db.emailOutbox.updateMany({ where: { id: r.id }, data: { error, ...(giveUp ? { status: "failed" } : {}) } });
      if (giveUp) res.failed += 1;
      else res.retried += 1;
    }
  }
  return res;
}

/** Dọn hàng đã xong (sent / skipped / failed) cũ hơn `retain_days` ở cả hai hộp thư đi. */
export async function cleanupOutboxes(db: Db, p: { now?: Date } = {}): Promise<{ emails: number; pushes: number }> {
  const now = p.now ?? new Date();
  const rules = await getEmailRules(db);
  const cutoff = new Date(now.getTime() - rules.retain_days * DAY_MS);
  const emails = await db.emailOutbox.deleteMany({ where: { status: { not: "pending" }, createdAt: { lt: cutoff } } });
  const pushes = await db.pushOutbox.deleteMany({ where: { status: { not: "pending" }, createdAt: { lt: cutoff } } });
  return { emails: emails.count, pushes: pushes.count };
}

/**
 * Lượt cron của kênh email: gom hoạt động → (trong cửa sổ) tạo bản tin tuần → gửi → dọn hàng cũ.
 */
export async function runEmailCycle(
  db: Db,
  p: { send: EmailSender; ctx: EmailContext; now?: Date },
): Promise<{ activity: { queued: number }; digest: DigestResult; drain: EmailDrainResult; cleaned: { emails: number; pushes: number } }> {
  const activity = await collectActivityEmails(db, { now: p.now });
  const digest = await collectWeeklyDigests(db, { now: p.now });
  const drain = await drainEmailOutbox(db, p);
  const cleaned = await cleanupOutboxes(db, { now: p.now });
  return { activity, digest, drain, cleaned };
}
