/**
 * Nhịp tuần "Tuần này có luyện" (D95) + lời nhắc nhẹ cuối tuần (D96).
 * - Một tuần (thứ Hai 00:00 → Chủ nhật 23:59, giờ Việt Nam) là "có luyện" khi có ≥ 1 hành động: tự đánh dấu mốc,
 *   nộp bằng chứng, mốc được xác thực, đăng mẹo, hoặc ghi nhanh một buổi luyện (`practiceCheckIn`).
 * - `weekly_activity` được ghi trong CÙNG transaction với hành động (`recordWeeklyAction`); chỉ INSERT / tăng `actions`.
 * - Nhịp = số tuần có luyện liên tiếp; mỗi cửa sổ trượt `rest_every_weeks` tuần được tự động tha MỘT tuần trống
 *   ("tuần nghỉ"). Khi đứt thật, nhịp lặng lẽ bắt đầu lại ở tuần có luyện kế tiếp — KHÔNG có trạng thái "mất chuỗi".
 * - Không XP, không uy tín, không bảng xếp hạng; không ghi `user_skills.level`.
 */
import { cleanTipLine, PRACTICE_NOTE_MAX } from "@skillverse/validation";
import { isoWeekStartVn, recordEvent } from "./analytics";
import { getConfig } from "./config";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const VN_OFFSET_MS = 7 * 3_600_000;
/** 1970-01-05 — thứ Hai đầu tiên của epoch; mọi thứ Hai cách mốc này đúng bội số tuần. */
const FIRST_MONDAY_MS = 4 * DAY_MS;
const weekIndex = (ms: number) => Math.round((ms - FIRST_MONDAY_MS) / WEEK_MS);
const weekOfIndex = (w: number) => new Date(w * WEEK_MS + FIRST_MONDAY_MS);

/** app_config.weekly_rhythm (migration 0017). */
export type WeeklyRhythmConfig = {
  /** Mỗi cửa sổ trượt ngần này tuần được tha một tuần trống. ≤ 0 = không tha. */
  rest_every_weeks: number;
  /** Thứ gửi lời nhắc theo ISO: 1 = thứ Hai … 6 = thứ Bảy, 7 (hoặc 0) = Chủ nhật. */
  reminder_dow: number;
  /** Giờ Việt Nam bắt đầu gửi lời nhắc. */
  reminder_hour: number;
  /** Cron trễ vẫn gửi bù trong ngần này giờ kể từ reminder_hour. */
  reminder_window_hours?: number;
  /** Chỉ nhắc người đang có nhịp ít nhất ngần này tuần. */
  min_weeks_for_reminder: number;
  /** Chỉ nhắc người có tuần luyện gần nhất trong ngần này ngày. */
  active_within_days?: number;
  nudge_batch?: number;
};

export function getWeeklyRhythmConfig(db: Db): Promise<WeeklyRhythmConfig> {
  return getConfig<WeeklyRhythmConfig>(db, "weekly_rhythm");
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Tính nhịp (hàm thuần)
// ---------------------------------------------------------------------------

/** done = có luyện; rest = tuần nghỉ được tha; none = tuần trống; current = tuần này, chưa luyện (chưa có gì để lo). */
export type RhythmWeekState = "done" | "rest" | "none" | "current";

export type Rhythm = {
  /** Số tuần CÓ LUYỆN trong nhịp hiện tại (tuần nghỉ giữ nhịp nhưng không cộng). 0 = chưa có nhịp — chỉ cần luyện là bắt đầu. */
  currentWeeks: number;
  /** Nhịp dài nhất từng đạt (gồm cả nhịp hiện tại). */
  bestWeeks: number;
  thisWeekDone: boolean;
  /** Nhịp hiện tại đã dùng tuần nghỉ trong cửa sổ `rest_every_weeks` tuần gần đây (tuần trống kế tiếp sẽ không được tha). */
  restWeekUsed: boolean;
  /** `historyWeeks` tuần gần nhất, cũ trước, tuần hiện tại sau cùng. */
  weeks: { weekStart: string; state: RhythmWeekState }[];
};

/**
 * Tính nhịp từ danh sách thứ Hai đầu tuần (YYYY-MM-DD) của các tuần có luyện.
 * Tuần trống đơn lẻ giữa hai tuần có luyện được tha nếu trong `restEvery` tuần trước đó chưa tha tuần nào.
 * Tuần trước còn trống mà tuần này chưa luyện: nếu còn quyền tha thì hiện là "tuần nghỉ" và nhịp vẫn sống.
 */
export function computeRhythm(
  practicedWeekStarts: Iterable<string>,
  currentWeekStart: Date,
  restEvery: number,
  historyWeeks = 8,
): Rhythm {
  const cur = weekIndex(currentWeekStart.getTime());
  const idx = (s: string) => weekIndex(Date.parse(`${s}T00:00:00Z`));
  const practiced = [...new Set([...practicedWeekStarts].map(idx))].filter((w) => w <= cur).sort((a, b) => a - b);
  const done = new Set(practiced);
  const rests = new Set<number>();
  let run = 0;
  let best = 0;
  let lastRest = Number.NEGATIVE_INFINITY;
  let prev: number | null = null;
  const canRest = (missed: number) => restEvery > 0 && missed - lastRest >= restEvery;

  for (const w of practiced) {
    const gap: number = prev === null ? -1 : w - prev - 1;
    if (prev === null) run = 1;
    else if (gap === 0) run += 1;
    else if (gap === 1 && canRest(prev + 1)) {
      rests.add(prev + 1);
      lastRest = prev + 1;
      run += 1;
    } else {
      // Đứt thật: lặng lẽ bắt đầu lại từ tuần này.
      run = 1;
      lastRest = Number.NEGATIVE_INFINITY;
    }
    best = Math.max(best, run);
    prev = w;
  }

  let current = 0;
  if (prev !== null) {
    if (prev === cur || prev === cur - 1) current = run;
    else if (prev === cur - 2 && canRest(cur - 1)) {
      rests.add(cur - 1);
      lastRest = cur - 1;
      current = run;
    }
  }
  const weeks: Rhythm["weeks"] = [];
  for (let w = cur - historyWeeks + 1; w <= cur; w++) {
    const state: RhythmWeekState = done.has(w) ? "done" : w === cur ? "current" : rests.has(w) ? "rest" : "none";
    weeks.push({ weekStart: ymd(weekOfIndex(w)), state });
  }
  return {
    currentWeeks: current,
    bestWeeks: best,
    thisWeekDone: done.has(cur),
    restWeekUsed: current > 0 && cur - lastRest < restEvery,
    weeks,
  };
}

// ---------------------------------------------------------------------------
// Ghi tuần có luyện
// ---------------------------------------------------------------------------

/**
 * Ghi nhận một hành động "có luyện" cho tuần chứa `now`. GỌI TRONG transaction của chính hành động đó.
 * Lần đầu trong tuần → tạo dòng + sự kiện `rhythm_week_done`; các lần sau chỉ tăng `actions`.
 */
export async function recordWeeklyAction(db: Db, p: { userId: string; now?: Date }): Promise<{ weekStart: string; firstThisWeek: boolean }> {
  const now = p.now ?? new Date();
  const weekStart = ymd(isoWeekStartVn(now));
  const rows = await db.$queryRaw<{ inserted: boolean }[]>`
    INSERT INTO weekly_activity (user_id, iso_week_start, first_action_at, actions)
    VALUES (${p.userId}::uuid, ${weekStart}::date, ${now}, 1)
    ON CONFLICT (user_id, iso_week_start) DO UPDATE SET actions = weekly_activity.actions + 1
    RETURNING (xmax = 0) AS inserted`;
  const firstThisWeek = rows[0]?.inserted === true;
  if (firstThisWeek) await recordEvent(db, { name: "rhythm_week_done", userId: p.userId, props: { week: weekStart }, now });
  return { weekStart, firstThisWeek };
}

async function practicedWeeks(db: Db, userId: string): Promise<string[]> {
  const rows = await db.weeklyActivity.findMany({ where: { userId }, select: { isoWeekStart: true } });
  return rows.map((r) => ymd(r.isoWeekStart));
}

/** Nhịp tuần của một người (rhythm.me). */
export async function getRhythm(db: Db, p: { userId: string; now?: Date }): Promise<Rhythm> {
  const now = p.now ?? new Date();
  const [cfg, weeks] = await Promise.all([getWeeklyRhythmConfig(db), practicedWeeks(db, p.userId)]);
  return computeRhythm(weeks, isoWeekStartVn(now), cfg.rest_every_weeks);
}

/** Phần công khai trên hồ sơ: chỉ số tuần của nhịp hiện tại. */
export async function getPublicRhythmWeeks(db: Db, p: { userId: string; now?: Date }): Promise<number> {
  return (await getRhythm(db, p)).currentWeeks;
}

// ---------------------------------------------------------------------------
// Ghi nhanh buổi luyện
// ---------------------------------------------------------------------------

export type PracticeCheckInResult = {
  logId: string;
  /** Buổi này có được tính vào nhịp tuần không (mỗi ngày chỉ buổi đầu tiên được tính). */
  counted: boolean;
  /** Hôm nay đã ghi kỹ năng này rồi — không tạo dòng mới (ghi chú mới, nếu có, thay ghi chú cũ). */
  alreadyToday: boolean;
  rhythm: Rhythm;
};

/** 00:00 hôm nay theo giờ Việt Nam (mốc thời gian thật). */
function vnDayStart(now: Date): Date {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - VN_OFFSET_MS);
}

function cleanNote(note: string | null | undefined): string | null {
  if (note == null) return null;
  const n = cleanTipLine(note);
  if (n.length > PRACTICE_NOTE_MAX) throw new DomainError("BAD_REQUEST", `Ghi chú tối đa ${PRACTICE_NOTE_MAX} ký tự.`);
  return n.length > 0 ? n : null;
}

/**
 * "Hôm nay mình có luyện": ghi một buổi luyện cho một kỹ năng, kèm ghi chú riêng tư (≤ 140 ký tự, chỉ chủ nhân thấy).
 * Mỗi ngày (giờ Việt Nam) chỉ buổi ĐẦU TIÊN được tính vào nhịp tuần; cùng kỹ năng trong ngày → idempotent.
 * Tự theo dõi kỹ năng (như tự đánh dấu mốc). Không XP, không uy tín.
 */
export async function practiceCheckIn(
  db: Db,
  p: { userId: string; skillId: string; note?: string | null; now?: Date },
): Promise<PracticeCheckInResult> {
  const now = p.now ?? new Date();
  const note = cleanNote(p.note);
  return withTx(db, async (tx) => {
    // Khóa dòng người dùng để hai lần bấm song song không cùng được tính.
    const users = await tx.$queryRaw<{ status: string }[]>`
      SELECT status::text AS status FROM users WHERE id = ${p.userId}::uuid AND deleted_at IS NULL FOR NO KEY UPDATE`;
    const user = users[0];
    if (!user) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
    if (user.status === "banned") throw new DomainError("FORBIDDEN", "Tài khoản đã bị khóa.");
    const skill = await tx.skill.findFirst({ where: { id: p.skillId, status: "active" }, select: { id: true } });
    if (!skill) throw new DomainError("NOT_FOUND", "Không tìm thấy kỹ năng.");

    const dayStart = vnDayStart(now);
    const today = await tx.practiceLog.findMany({
      where: { userId: p.userId, createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) } },
      select: { id: true, skillId: true },
    });
    const same = today.find((l) => l.skillId === skill.id);
    let logId: string;
    let counted = false;
    if (same) {
      logId = same.id;
      if (note !== null) await tx.practiceLog.update({ where: { id: same.id }, data: { note } });
    } else {
      // Bắt đầu theo kỹ năng như tự đánh dấu mốc (level mặc định 0 của cột — KHÔNG đặt level).
      await tx.userSkill.createMany({ data: [{ userId: p.userId, skillId: skill.id }], skipDuplicates: true });
      await tx.skillFollow.createMany({ data: [{ userId: p.userId, skillId: skill.id }], skipDuplicates: true });
      const log = await tx.practiceLog.create({ data: { userId: p.userId, skillId: skill.id, note, createdAt: now }, select: { id: true } });
      logId = log.id;
      counted = today.length === 0;
      if (counted) await recordWeeklyAction(tx, { userId: p.userId, now });
      await recordEvent(tx, { name: "practice_checkin", userId: p.userId, props: { counted, hasNote: note !== null }, now });
    }
    return { logId, counted, alreadyToday: !!same, rhythm: await getRhythm(tx, { userId: p.userId, now }) };
  });
}

export type PracticeLogView = { id: string; skill: { slug: string; name: string }; note: string | null; createdAt: Date };

/** Các buổi luyện gần đây của CHÍNH người dùng (ghi chú riêng tư — không có thủ tục nào trả cho người khác). */
export async function listPracticeLogs(db: Db, p: { userId: string; limit?: number }): Promise<{ items: PracticeLogView[] }> {
  const rows = await db.practiceLog.findMany({
    where: { userId: p.userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: p.limit ?? 20,
    select: { id: true, note: true, createdAt: true, skill: { select: { slug: true, name: true } } },
  });
  return { items: rows };
}

// ---------------------------------------------------------------------------
// Lời nhắc nhẹ cuối tuần (cron)
// ---------------------------------------------------------------------------

/** Chữ cho web push của lời nhắc (thông báo trong ứng dụng chỉ mang kind `rhythm_nudge`, UI tự hiển thị theo khóa). */
export function rhythmNudgeCopy(daysLeft: number): { key: "rhythm_nudge.days_left" | "rhythm_nudge.last_day"; title: string; body: string } {
  return daysLeft <= 1
    ? { key: "rhythm_nudge.last_day", title: "Giữ nhịp tuần này nhé", body: "Hôm nay là ngày cuối để giữ nhịp tuần này. Một buổi luyện ngắn cũng tính." }
    : { key: "rhythm_nudge.days_left", title: "Giữ nhịp tuần này nhé", body: `Còn ${daysLeft} ngày để giữ nhịp tuần này. Một buổi luyện ngắn cũng tính.` };
}

/** Gửi web push (do tầng gọi cung cấp). Lỗi push không được làm hỏng thông báo trong ứng dụng. */
export type RhythmPushFn = (userId: string, msg: { title: string; body: string; url: string; tag: string }) => Promise<unknown>;

/** Thứ theo ISO (1 = thứ Hai … 7 = Chủ nhật) và giờ theo giờ Việt Nam. */
function vnClock(now: Date): { isoDow: number; hour: number } {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  return { isoDow: ((local.getUTCDay() + 6) % 7) + 1, hour: local.getUTCHours() };
}

/** Đang trong khung giờ nhắc của tuần này chưa (reminder_dow, reminder_hour … + reminder_window_hours). */
export function inRhythmReminderWindow(cfg: WeeklyRhythmConfig, now: Date): boolean {
  const { isoDow, hour } = vnClock(now);
  const start = cfg.reminder_hour;
  return isoDow % 7 === cfg.reminder_dow % 7 && hour >= start && hour < start + (cfg.reminder_window_hours ?? 4);
}

/**
 * Lời nhắc giữ nhịp: người đang có nhịp ≥ `min_weeks_for_reminder` tuần, tuần này CHƯA luyện, tuần luyện gần nhất còn
 * trong `active_within_days` ngày → MỘT thông báo trong ứng dụng kind `rhythm_nudge` (+ web push nếu có `push`).
 * Idempotent theo người + tuần (khóa chính `rhythm_nudges`): chạy lại / chạy song song không bao giờ nhắc lần hai.
 * Ngoài khung giờ nhắc → không làm gì (trừ khi `force`).
 */
export async function sendRhythmNudges(
  db: Db,
  p: { now?: Date; push?: RhythmPushFn; force?: boolean } = {},
): Promise<{ nudged: number; pushed: number }> {
  const now = p.now ?? new Date();
  const cfg = await getWeeklyRhythmConfig(db);
  if (!p.force && !inRhythmReminderWindow(cfg, now)) return { nudged: 0, pushed: 0 };
  const week = isoWeekStartVn(now);
  const weekStr = ymd(week);
  const sinceStr = ymd(new Date(week.getTime() - 2 * WEEK_MS));
  const activeCutoff = ymd(new Date(now.getTime() + VN_OFFSET_MS - (cfg.active_within_days ?? 30) * DAY_MS));
  const batch = Math.max(1, cfg.nudge_batch ?? 500);
  const copy = rhythmNudgeCopy(8 - vnClock(now).isoDow);
  let nudged = 0;
  let pushed = 0;
  let after = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    // Ứng viên: có luyện ở một trong hai tuần trước (nhịp còn sống được), tuần này chưa luyện, chưa được nhắc tuần này.
    const candidates = await db.$queryRaw<{ user_id: string }[]>`
      SELECT DISTINCT wa.user_id
      FROM weekly_activity wa
      JOIN users u ON u.id = wa.user_id
      WHERE wa.iso_week_start >= ${sinceStr}::date AND wa.iso_week_start < ${weekStr}::date
        AND wa.iso_week_start + 7 > ${activeCutoff}::date
        AND wa.user_id > ${after}::uuid
        AND u.deleted_at IS NULL AND u.status <> 'banned'
        AND NOT EXISTS (SELECT 1 FROM weekly_activity c WHERE c.user_id = wa.user_id AND c.iso_week_start = ${weekStr}::date)
        AND NOT EXISTS (SELECT 1 FROM rhythm_nudges n WHERE n.user_id = wa.user_id AND n.iso_week_start = ${weekStr}::date)
      ORDER BY wa.user_id
      LIMIT ${batch}`;
    if (candidates.length === 0) break;
    const ids = candidates.map((c) => c.user_id);
    after = ids[ids.length - 1]!;
    const rows = await db.weeklyActivity.findMany({ where: { userId: { in: ids } }, select: { userId: true, isoWeekStart: true } });
    const byUser = new Map<string, string[]>();
    for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), ymd(r.isoWeekStart)]);
    for (const userId of ids) {
      const rhythm = computeRhythm(byUser.get(userId) ?? [], week, cfg.rest_every_weeks);
      if (rhythm.thisWeekDone || rhythm.currentWeeks < Math.max(1, cfg.min_weeks_for_reminder)) continue;
      const created = await withTx(db, async (tx) => {
        const ins = await tx.rhythmNudge.createMany({ data: [{ userId, isoWeekStart: week, createdAt: now }], skipDuplicates: true });
        if (ins.count === 0) return false;
        await tx.notification.create({ data: { userId, kind: "rhythm_nudge", createdAt: now } });
        return true;
      });
      if (!created) continue;
      nudged += 1;
      if (p.push) {
        try {
          await p.push(userId, { title: copy.title, body: copy.body, url: "/?src=push", tag: `rhythm-${weekStr}` });
          pushed += 1;
        } catch {
          // Push là phụ: thông báo trong ứng dụng đã có.
        }
      }
    }
    if (candidates.length < batch) break;
  }
  return { nudged, pushed };
}
