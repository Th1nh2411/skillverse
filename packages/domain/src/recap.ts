/**
 * "Tổng kết tháng" / "Tổng kết năm" (D97): vài con số vui từ dữ liệu sẵn có, không có xếp hạng, không so với ai.
 * - Kỳ tính theo giờ Việt Nam. `month = null` → cả năm (lưu ở `recaps.month = 0`).
 * - Kỳ đã khép được tính MỘT lần rồi lưu ở `recaps` (ảnh chụp, không tính lại); kỳ đang chạy tính trực tiếp, không lưu.
 * - Thẻ chia sẻ công khai chỉ tồn tại khi chủ nhân CHỦ ĐỘNG tạo mã (`createRecapShare`), thu hồi được, và chỉ đọc
 *   từ ảnh chụp đã lưu — không lộ gì ngoài các con số, tên kỹ năng nổi bật và tóm tắt hồ sơ vốn công khai.
 */
import { randomBytes } from "node:crypto";
import { Prisma } from "@skillverse/db";
import { assertAgeAllowsPublic } from "./age";
import { recordEvent } from "./analytics";
import { getConfig } from "./config";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";
import { USER_SUMMARY_SELECT, type UserSummary } from "./userSummary";

const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
/** Năm sớm nhất có thể có dữ liệu (CHECK recaps.year). */
export const RECAP_MIN_YEAR = 2020;

/** app_config.recap (migration 0017). */
export type RecapConfig = { notify_days: number; batch: number };

/**
 * Một dòng vui cho thẻ tổng kết — UI ánh xạ khóa sang chữ. Luôn tích cực, không bao giờ trách móc:
 * verified (có mốc được xác thực) → steady (luyện đều ≥ 4 tuần) → helpful (mẹo được người khác lưu) → sharer (đã đăng mẹo)
 * → explorer (bắt đầu kỹ năng mới) → progress (có mốc mới) → showed_up (có tuần luyện) → warmup (tháng khởi động).
 */
export type RecapHighlight = "verified" | "steady" | "helpful" | "sharer" | "explorer" | "progress" | "showed_up" | "warmup";

export type RecapData = {
  year: number;
  /** null = tổng kết cả năm. */
  month: number | null;
  /** "Tháng 11, 2026" hoặc "Năm 2026". */
  monthLabel: string;
  /** Số mốc khác nhau đã tự đánh dấu hoặc được xác thực trong kỳ. */
  milestonesDone: number;
  /** Số mốc được cộng đồng xác thực trong kỳ. */
  verified: number;
  tipsPosted: number;
  /** Lượt người KHÁC lưu / thả cảm xúc bài của mình trong kỳ. */
  savesReceived: number;
  likesReceived: number;
  /** Số tuần có luyện (tính theo hành động đầu tiên của tuần rơi vào kỳ). */
  practicedWeeks: number;
  /** Số buổi luyện đã ghi nhanh. */
  practiceCheckins: number;
  /** Kỹ năng có nhiều hoạt động nhất trong kỳ. */
  topSkill: { name: string; slug: string } | null;
  newSkillsStarted: number;
  highlight: RecapHighlight;
};

export type RecapView = RecapData & {
  /** Kỳ đã khép (số liệu không đổi nữa, chia sẻ được). */
  complete: boolean;
  /** Mã chia sẻ đang hiệu lực của kỳ này (null nếu chưa tạo / đã thu hồi). */
  shareToken: string | null;
};

export type RecapShareCard = RecapData & { user: UserSummary };

/** Ảnh chụp lưu trong recaps.data: RecapData + tổng số hành động (để cron biết có nên báo `recap_ready`). */
type StoredRecap = RecapData & { totalActions: number };

type Period = { year: number; month: number | null; monthKey: number; from: Date; to: Date; label: string };

/** Tháng (1..12) và năm hiện tại theo giờ Việt Nam. */
export function vnYearMonth(now: Date): { year: number; month: number; day: number } {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate() };
}

function periodOf(year: number, month: number | null | undefined, now: Date): Period & { complete: boolean } {
  const m = month ?? null;
  if (!Number.isInteger(year) || year < RECAP_MIN_YEAR || (m !== null && (!Number.isInteger(m) || m < 1 || m > 12))) {
    throw new DomainError("BAD_REQUEST", "Kỳ tổng kết không hợp lệ.");
  }
  const from = new Date((m === null ? Date.UTC(year, 0, 1) : Date.UTC(year, m - 1, 1)) - VN_OFFSET_MS);
  const to = new Date((m === null ? Date.UTC(year + 1, 0, 1) : Date.UTC(year, m, 1)) - VN_OFFSET_MS);
  if (from.getTime() > now.getTime()) throw new DomainError("BAD_REQUEST", "Kỳ này chưa bắt đầu.");
  return {
    year,
    month: m,
    monthKey: m ?? 0,
    from,
    to,
    label: m === null ? `Năm ${year}` : `Tháng ${m}, ${year}`,
    complete: to.getTime() <= now.getTime(),
  };
}

function pickHighlight(d: Omit<RecapData, "highlight">, weeksInPeriod: number): RecapHighlight {
  if (d.verified > 0) return "verified";
  if (d.practicedWeeks >= Math.min(4, weeksInPeriod)) return "steady";
  if (d.tipsPosted > 0 && d.savesReceived > 0) return "helpful";
  if (d.tipsPosted > 0) return "sharer";
  if (d.newSkillsStarted > 0) return "explorer";
  if (d.milestonesDone > 0) return "progress";
  if (d.practicedWeeks > 0) return "showed_up";
  return "warmup";
}

/** Tính tổng kết từ các bảng sẵn có: hai truy vấn (các số đếm + kỹ năng nổi bật). */
async function computeRecap(db: Db, userId: string, period: Period): Promise<StoredRecap> {
  const { from, to } = period;
  const u = Prisma.sql`${userId}::uuid`;
  const counts = await db.$queryRaw<
    {
      milestones_done: bigint;
      verified: bigint;
      tips_posted: bigint;
      saves_received: bigint;
      likes_received: bigint;
      practiced_weeks: bigint;
      checkins: bigint;
      proofs_submitted: bigint;
      new_skills: bigint;
    }[]
  >`
    SELECT
      (SELECT COUNT(*) FROM (
         SELECT mc.skill_level_id FROM milestone_checks mc
           WHERE mc.user_id = ${u} AND mc.created_at >= ${from} AND mc.created_at < ${to}
         UNION
         SELECT sl.id FROM proofs p JOIN skill_levels sl ON sl.skill_id = p.skill_id AND sl.level = p.target_level
           WHERE p.user_id = ${u} AND p.status = 'passed' AND p.decided_at >= ${from} AND p.decided_at < ${to}
       ) m) AS milestones_done,
      (SELECT COUNT(*) FROM proofs p
         WHERE p.user_id = ${u} AND p.status = 'passed' AND p.decided_at >= ${from} AND p.decided_at < ${to}) AS verified,
      (SELECT COUNT(*) FROM posts t
         WHERE t.author_id = ${u} AND t.kind = 'tip' AND t.deleted_at IS NULL AND t.created_at >= ${from} AND t.created_at < ${to}) AS tips_posted,
      (SELECT COUNT(*) FROM posts mine JOIN saves s ON s.target_type = 'post' AND s.target_id = mine.id
         WHERE mine.author_id = ${u} AND s.user_id <> ${u} AND s.created_at >= ${from} AND s.created_at < ${to}) AS saves_received,
      (SELECT COUNT(*) FROM posts mine JOIN reactions r ON r.post_id = mine.id
         WHERE mine.author_id = ${u} AND r.user_id <> ${u} AND r.created_at >= ${from} AND r.created_at < ${to}) AS likes_received,
      (SELECT COUNT(*) FROM weekly_activity wa
         WHERE wa.user_id = ${u} AND wa.first_action_at >= ${from} AND wa.first_action_at < ${to}) AS practiced_weeks,
      (SELECT COUNT(*) FROM practice_logs pl
         WHERE pl.user_id = ${u} AND pl.created_at >= ${from} AND pl.created_at < ${to}) AS checkins,
      (SELECT COUNT(*) FROM proofs p
         WHERE p.user_id = ${u} AND p.status <> 'disputed' AND p.created_at >= ${from} AND p.created_at < ${to}) AS proofs_submitted,
      (SELECT COUNT(*) FROM skill_follows sf
         WHERE sf.user_id = ${u} AND sf.created_at >= ${from} AND sf.created_at < ${to}) AS new_skills`;
  const top = await db.$queryRaw<{ name: string; slug: string }[]>`
    SELECT s.name, s.slug
    FROM (
      SELECT sl.skill_id FROM milestone_checks mc JOIN skill_levels sl ON sl.id = mc.skill_level_id
        WHERE mc.user_id = ${u} AND mc.created_at >= ${from} AND mc.created_at < ${to}
      UNION ALL
      SELECT p.skill_id FROM proofs p
        WHERE p.user_id = ${u} AND p.status <> 'disputed' AND p.created_at >= ${from} AND p.created_at < ${to}
      UNION ALL
      SELECT t.skill_id FROM posts t
        WHERE t.author_id = ${u} AND t.kind = 'tip' AND t.deleted_at IS NULL AND t.created_at >= ${from} AND t.created_at < ${to}
      UNION ALL
      SELECT pl.skill_id FROM practice_logs pl
        WHERE pl.user_id = ${u} AND pl.created_at >= ${from} AND pl.created_at < ${to}
    ) a
    JOIN skills s ON s.id = a.skill_id
    WHERE s.status = 'active'
    GROUP BY s.id, s.name, s.slug
    ORDER BY COUNT(*) DESC, s.name ASC
    LIMIT 1`;
  const c = counts[0]!;
  const base = {
    year: period.year,
    month: period.month,
    monthLabel: period.label,
    milestonesDone: Number(c.milestones_done),
    verified: Number(c.verified),
    tipsPosted: Number(c.tips_posted),
    savesReceived: Number(c.saves_received),
    likesReceived: Number(c.likes_received),
    practicedWeeks: Number(c.practiced_weeks),
    practiceCheckins: Number(c.checkins),
    topSkill: top[0] ? { name: top[0].name, slug: top[0].slug } : null,
    newSkillsStarted: Number(c.new_skills),
  };
  const weeksInPeriod = Math.floor((to.getTime() - from.getTime()) / (7 * DAY_MS));
  return {
    ...base,
    highlight: pickHighlight(base, weeksInPeriod),
    totalActions: Number(c.milestones_done) + Number(c.tips_posted) + Number(c.checkins) + Number(c.proofs_submitted) + Number(c.verified),
  };
}

function toData(s: StoredRecap): RecapData {
  const { totalActions: _total, ...data } = s;
  return data;
}

/** Ảnh chụp của kỳ: đọc từ `recaps` nếu có; chưa có thì tính, và LƯU nếu kỳ đã khép (idempotent — ai ghi trước thắng). */
async function loadOrCompute(db: Db, userId: string, period: Period & { complete: boolean }): Promise<StoredRecap> {
  const key = { userId_year_month: { userId, year: period.year, month: period.monthKey } };
  if (period.complete) {
    const cached = await db.recap.findUnique({ where: key, select: { data: true } });
    if (cached) return cached.data as unknown as StoredRecap;
  }
  const data = await computeRecap(db, userId, period);
  if (!period.complete) return data;
  await db.recap.createMany({
    data: [{ userId, year: period.year, month: period.monthKey, data: data as unknown as Prisma.InputJsonValue }],
    skipDuplicates: true,
  });
  const stored = await db.recap.findUnique({ where: key, select: { data: true } });
  return (stored?.data as unknown as StoredRecap | undefined) ?? data;
}

/**
 * Tổng kết của CHÍNH người dùng cho một tháng (`month` 1..12) hoặc cả năm (`month` null / bỏ trống).
 * Kỳ chưa bắt đầu → BAD_REQUEST. Ghi sự kiện `recap_view`.
 */
export async function getRecap(
  db: Db,
  p: { userId: string; year: number; month?: number | null; now?: Date },
): Promise<RecapView> {
  const now = p.now ?? new Date();
  const period = periodOf(p.year, p.month, now);
  const stored = await loadOrCompute(db, p.userId, period);
  const share = await db.recapShare.findFirst({
    where: { userId: p.userId, year: period.year, month: period.monthKey, revokedAt: null },
    select: { token: true },
  });
  await recordEvent(db, { name: "recap_view", userId: p.userId, props: { year: period.year, month: period.monthKey, complete: period.complete }, now });
  return { ...toData(stored), complete: period.complete, shareToken: share?.token ?? null };
}

/**
 * recap.available — kỳ này có gì để xem không, RẺ và không có tác dụng phụ (D119): KHÔNG ghi `recap_view`, KHÔNG tính /
 * lưu ảnh chụp. Kỳ đã khép có sẵn ảnh chụp → đọc ảnh chụp; còn lại một truy vấn EXISTS trên các bảng hoạt động (cùng
 * các nguồn mà tổng kết đếm: mốc tự đánh dấu, bằng chứng nộp / được xác thực, mẹo, buổi luyện, tuần có luyện).
 * Kỳ chưa bắt đầu → `{ available: false, complete: false }` thay vì lỗi, để UI gọi thoải mái.
 */
export async function getRecapAvailability(
  db: Db,
  p: { userId: string; year: number; month?: number | null; now?: Date },
): Promise<{ available: boolean; complete: boolean }> {
  const now = p.now ?? new Date();
  let period: ReturnType<typeof periodOf>;
  try {
    period = periodOf(p.year, p.month, now);
  } catch (e) {
    if (e instanceof DomainError && e.code === "BAD_REQUEST") return { available: false, complete: false };
    throw e;
  }
  if (period.complete) {
    const cached = await db.recap.findUnique({
      where: { userId_year_month: { userId: p.userId, year: period.year, month: period.monthKey } },
      select: { data: true },
    });
    if (cached) {
      const d = cached.data as unknown as StoredRecap;
      return { available: d.totalActions > 0 || d.practicedWeeks > 0, complete: true };
    }
  }
  const { from, to } = period;
  const u = Prisma.sql`${p.userId}::uuid`;
  const rows = await db.$queryRaw<{ has: boolean }[]>`
    SELECT (
      EXISTS (SELECT 1 FROM milestone_checks mc WHERE mc.user_id = ${u} AND mc.created_at >= ${from} AND mc.created_at < ${to})
      OR EXISTS (SELECT 1 FROM proofs p WHERE p.user_id = ${u} AND p.status <> 'disputed' AND p.created_at >= ${from} AND p.created_at < ${to})
      OR EXISTS (SELECT 1 FROM proofs p WHERE p.user_id = ${u} AND p.status = 'passed' AND p.decided_at >= ${from} AND p.decided_at < ${to})
      OR EXISTS (SELECT 1 FROM posts t WHERE t.author_id = ${u} AND t.kind = 'tip' AND t.deleted_at IS NULL AND t.created_at >= ${from} AND t.created_at < ${to})
      OR EXISTS (SELECT 1 FROM practice_logs pl WHERE pl.user_id = ${u} AND pl.created_at >= ${from} AND pl.created_at < ${to})
      OR EXISTS (SELECT 1 FROM weekly_activity wa WHERE wa.user_id = ${u} AND wa.first_action_at >= ${from} AND wa.first_action_at < ${to})
    ) AS has`;
  return { available: rows[0]?.has === true, complete: period.complete };
}

/**
 * Tạo mã chia sẻ thẻ tổng kết (chỉ kỳ ĐÃ KHÉP). Idempotent: kỳ đã có mã hiệu lực → trả lại đúng mã đó.
 * Chia sẻ là nội dung công khai nên theo quy tắc tuổi D78 (AGE_REQUIRED / AGE_RESTRICTED); tài khoản bị khóa → FORBIDDEN.
 */
export async function createRecapShare(
  db: Db,
  p: { userId: string; year: number; month?: number | null; now?: Date },
): Promise<{ token: string; created: boolean }> {
  const now = p.now ?? new Date();
  const period = periodOf(p.year, p.month, now);
  if (!period.complete) {
    throw new DomainError("PRECONDITION_FAILED", `${period.label} chưa khép lại — sang kỳ sau hãy chia sẻ nhé.`);
  }
  const user = await db.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { status: true, ageBand: true } });
  if (!user) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  if (user.status === "banned") throw new DomainError("FORBIDDEN", "Tài khoản đã bị khóa.");
  assertAgeAllowsPublic(user.ageBand);
  await loadOrCompute(db, p.userId, period);
  const where = { userId: p.userId, year: period.year, month: period.monthKey, revokedAt: null };
  const existing = await db.recapShare.findFirst({ where, select: { token: true } });
  if (existing) return { token: existing.token, created: false };
  const token = randomBytes(24).toString("base64url");
  // Partial unique index (một mã hiệu lực mỗi kỳ): hai lần bấm song song → lần sau không tạo, đọc lại mã của lần trước.
  const ins = await db.recapShare.createMany({
    data: [{ token, userId: p.userId, year: period.year, month: period.monthKey, createdAt: now }],
    skipDuplicates: true,
  });
  if (ins.count === 0) {
    const again = await db.recapShare.findFirst({ where, select: { token: true } });
    if (!again) throw new DomainError("CONFLICT", "Chưa tạo được mã chia sẻ, thử lại nhé.");
    return { token: again.token, created: false };
  }
  await recordEvent(db, { name: "recap_share", userId: p.userId, props: { year: period.year, month: period.monthKey }, now });
  return { token, created: true };
}

/** Thu hồi mã chia sẻ của một kỳ: thẻ công khai lập tức NOT_FOUND. Idempotent. */
export async function revokeRecapShare(
  db: Db,
  p: { userId: string; year: number; month?: number | null; now?: Date },
): Promise<{ revoked: boolean }> {
  const r = await db.recapShare.updateMany({
    where: { userId: p.userId, year: p.year, month: p.month ?? 0, revokedAt: null },
    data: { revokedAt: p.now ?? new Date() },
  });
  return { revoked: r.count > 0 };
}

/**
 * Thẻ tổng kết công khai theo mã. Mã sai / đã thu hồi, hoặc chủ nhân đã xóa tài khoản / bị khóa / dưới 16 tuổi →
 * NOT_FOUND (không phân biệt để không dò được mã). Chỉ đọc ảnh chụp đã lưu — không ghi gì.
 */
export async function getRecapShareCard(db: Db, p: { token: string }): Promise<RecapShareCard> {
  const notFound = () => new DomainError("NOT_FOUND", "Không tìm thấy thẻ tổng kết.");
  const share = await db.recapShare.findFirst({
    where: { token: p.token, revokedAt: null },
    select: { userId: true, year: true, month: true, user: { select: { ...USER_SUMMARY_SELECT, deletedAt: true, status: true, ageBand: true } } },
  });
  if (!share || share.user.deletedAt || share.user.status === "banned" || share.user.ageBand === "u16") throw notFound();
  const recap = await db.recap.findUnique({
    where: { userId_year_month: { userId: share.userId, year: share.year, month: share.month } },
    select: { data: true },
  });
  if (!recap) throw notFound();
  const { handle, displayName, avatarUrl, isFounding } = share.user;
  return { ...toData(recap.data as unknown as StoredRecap), user: { handle, displayName, avatarUrl, isFounding } };
}

// ---------------------------------------------------------------------------
// Cron: báo "tổng kết tháng đã sẵn sàng"
// ---------------------------------------------------------------------------

/** Tháng vừa khép (theo giờ Việt Nam) và ngày hiện tại trong tháng. */
export function previousVnMonth(now: Date): { year: number; month: number; day: number } {
  const { year, month, day } = vnYearMonth(now);
  return month === 1 ? { year: year - 1, month: 12, day } : { year, month: month - 1, day };
}

/**
 * Trong `recap.notify_days` ngày đầu tháng: với người có hoạt động trong tháng vừa khép → lưu ảnh chụp tổng kết và tạo
 * MỘT thông báo kind `recap_ready` (ref_type = "recap"). Idempotent: `recaps.notified_at` được đặt trong cùng
 * transaction với thông báo, có điều kiện `notified_at IS NULL`. Mỗi lần chạy tối đa `recap.batch` người.
 */
export async function notifyRecapReady(db: Db, p: { now?: Date; force?: boolean } = {}): Promise<{ notified: number; checked: number }> {
  const now = p.now ?? new Date();
  const cfg = await getConfig<RecapConfig>(db, "recap");
  const prev = previousVnMonth(now);
  if (!p.force && prev.day > cfg.notify_days) return { notified: 0, checked: 0 };
  const period = periodOf(prev.year, prev.month, now);
  const monthStart = new Date(Date.UTC(prev.year, prev.month - 1, 1));
  const fromWeek = new Date(monthStart.getTime() - 6 * DAY_MS).toISOString().slice(0, 10);
  const toDay = new Date(Date.UTC(prev.year, prev.month, 1)).toISOString().slice(0, 10);
  // Ứng viên: có tuần luyện chạm vào tháng đó, chưa được cron xử lý. Có thật sự hoạt động trong tháng hay không do
  // ảnh chụp quyết định (totalActions) — tuần vắt qua hai tháng không tạo thông báo cho tháng trống.
  const candidates = await db.$queryRaw<{ user_id: string }[]>`
    SELECT DISTINCT wa.user_id
    FROM weekly_activity wa
    JOIN users u ON u.id = wa.user_id
    WHERE wa.iso_week_start >= ${fromWeek}::date AND wa.iso_week_start < ${toDay}::date
      AND u.deleted_at IS NULL AND u.status <> 'banned'
      AND NOT EXISTS (
        SELECT 1 FROM recaps r
        WHERE r.user_id = wa.user_id AND r.year = ${prev.year} AND r.month = ${prev.month} AND r.notified_at IS NOT NULL)
    ORDER BY wa.user_id
    LIMIT ${Math.max(1, cfg.batch)}`;
  let notified = 0;
  for (const { user_id: userId } of candidates) {
    const sent = await withTx(db, async (tx) => {
      const stored = await loadOrCompute(tx, userId, period);
      const marked = await tx.recap.updateMany({
        where: { userId, year: prev.year, month: prev.month, notifiedAt: null },
        data: { notifiedAt: now },
      });
      if (marked.count === 0 || stored.totalActions <= 0) return false;
      await tx.notification.create({ data: { userId, kind: "recap_ready", refType: "recap", createdAt: now } });
      return true;
    });
    if (sent) notified += 1;
  }
  return { notified, checked: candidates.length };
}
