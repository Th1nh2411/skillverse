/**
 * D95–D98 — nhịp tuần "Tuần này có luyện" (ranh giới tuần theo giờ Việt Nam, tuần nghỉ, bắt đầu lại lặng lẽ, upsert
 * idempotent), ghi nhanh buổi luyện, lời nhắc một lần mỗi tuần, tổng kết tháng / năm + mã chia sẻ, giữ chân người dùng
 * hiện tại trong admin.metrics, và các việc nối tiếp giai đoạn 2 (cờ sáng lập trên mẹo, feed, dọn media của mẹo).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  checkMilestone,
  computeRhythm,
  createRecapShare,
  createTip,
  deleteTip,
  DomainError,
  getCronDue,
  getHomeFeed,
  getMetrics,
  getProfile,
  getRecap,
  getRecapShareCard,
  getRhythm,
  getTip,
  inRhythmReminderWindow,
  listPracticeLogs,
  listTipMediaToClean,
  markTipMediaDeleted,
  notifyRecapReady,
  practiceCheckIn,
  reactToPost,
  recordEvent,
  recordWeeklyAction,
  revokeRecapShare,
  sendRhythmNudges,
  setSaved,
  uncheckMilestone,
  type WeeklyRhythmConfig,
} from "../src";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "../src/testing";
import { NOW as LOOP_NOW, proofThroughLoop } from "./helpers";

const db = getTestDb();
const DAY = 86_400_000;
const CFG: WeeklyRhythmConfig = {
  rest_every_weeks: 4,
  reminder_dow: 6,
  reminder_hour: 18,
  reminder_window_hours: 4,
  min_weeks_for_reminder: 1,
  active_within_days: 30,
  nudge_batch: 500,
};
/** Thứ Hai 2026-12-07 là tuần "hiện tại" của các phép tính thuần. */
const CUR = new Date("2026-12-07T00:00:00Z");
const wk = (back: number) => new Date(CUR.getTime() - back * 7 * DAY).toISOString().slice(0, 10);
const states = (r: { weeks: { state: string }[] }) => r.weeks.map((w) => w.state[0]).join("");

let cat: { id: string };
let skill: FxSkill;
let skill2: FxSkill;

async function expectDomain(p: Promise<unknown>, code: DomainError["code"], reason?: DomainError["reason"]) {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code && (reason === undefined || e.reason === reason));
}
const weeksOf = (userId: string) => db.weeklyActivity.findMany({ where: { userId }, orderBy: { isoWeekStart: "asc" } });
const weekRow = (userId: string, weekStart: string, at?: Date) =>
  db.weeklyActivity.create({
    data: { userId, isoWeekStart: new Date(`${weekStart}T00:00:00Z`), firstActionAt: at ?? new Date(`${weekStart}T05:00:00Z`) },
  });

beforeAll(async () => {
  await resetDb(db);
  await setConfig(db, "weekly_rhythm", CFG);
  await setConfig(db, "recap", { notify_days: 3, batch: 200 });
  cat = await fx.category(db);
  skill = await fx.skill(db, { categoryId: cat.id, slug: "tung-hung", name: "Tung hứng" });
  skill2 = await fx.skill(db, { categoryId: cat.id, slug: "that-nut", name: "Thắt nút" });
});
afterAll(async () => {
  await closeTestDb();
});

describe("computeRhythm (hàm thuần)", () => {
  it("chưa có gì: 0 tuần, 8 tuần gần nhất, tuần này là 'current', không có trường nào kiểu 'đã mất'", () => {
    const r = computeRhythm([], CUR, 4);
    expect(r).toMatchObject({ currentWeeks: 0, bestWeeks: 0, thisWeekDone: false, restWeekUsed: false });
    expect(r.weeks).toHaveLength(8);
    expect(r.weeks[7]).toEqual({ weekStart: "2026-12-07", state: "current" });
    expect(r.weeks[0]).toEqual({ weekStart: "2026-10-19", state: "none" });
    expect(Object.keys(r).sort()).toEqual(["bestWeeks", "currentWeeks", "restWeekUsed", "thisWeekDone", "weeks"]);
  });

  it("liên tiếp tới tuần này; tuần này chưa luyện thì nhịp vẫn sống", () => {
    expect(computeRhythm([wk(2), wk(1), wk(0)], CUR, 4)).toMatchObject({ currentWeeks: 3, bestWeeks: 3, thisWeekDone: true, restWeekUsed: false });
    const alive = computeRhythm([wk(2), wk(1)], CUR, 4);
    expect(alive).toMatchObject({ currentWeeks: 2, thisWeekDone: false });
    expect(states(alive)).toBe("nnnnnddc");
    // Trùng lặp và tuần tương lai không ảnh hưởng.
    expect(computeRhythm([wk(1), wk(1), wk(-1)], CUR, 4)).toMatchObject({ currentWeeks: 1, bestWeeks: 1, thisWeekDone: false });
  });

  it("một tuần trống giữa hai tuần có luyện được tha: hiện 'rest', nhịp tiếp tục, tuần nghỉ không cộng vào số tuần", () => {
    const r = computeRhythm([wk(5), wk(4), wk(2), wk(1)], CUR, 4);
    expect(r).toMatchObject({ currentWeeks: 4, bestWeeks: 4, restWeekUsed: true, thisWeekDone: false });
    expect(states(r)).toBe("nnddrddc");
  });

  it("tuần trống thứ hai trong cùng cửa sổ 4 tuần không được tha → lặng lẽ bắt đầu lại; ngoài cửa sổ thì lại được tha", () => {
    const broken = computeRhythm([wk(6), wk(5), wk(3), wk(1)], CUR, 4);
    expect(broken).toMatchObject({ currentWeeks: 1, bestWeeks: 3, restWeekUsed: false });
    expect(states(broken)).toBe("nddrdndc");
    // Tuần nghỉ ở −6, tuần trống kế ở −2: cách đúng 4 tuần → được tha lần nữa.
    const again = computeRhythm([wk(7), wk(5), wk(4), wk(3), wk(1)], CUR, 4);
    expect(again).toMatchObject({ currentWeeks: 5, bestWeeks: 5, restWeekUsed: true });
    expect(states(again)).toBe("drdddrdc");
    // Cách 3 tuần → chưa đủ.
    expect(computeRhythm([wk(6), wk(4), wk(3), wk(1)], CUR, 4)).toMatchObject({ currentWeeks: 1, bestWeeks: 3 });
  });

  it("hai tuần trống liên tiếp: nhịp bắt đầu lại ở tuần có luyện kế tiếp, bestWeeks giữ kỷ lục cũ", () => {
    const r = computeRhythm([wk(6), wk(5), wk(4), wk(1), wk(0)], CUR, 4);
    expect(r).toMatchObject({ currentWeeks: 2, bestWeeks: 3, thisWeekDone: true, restWeekUsed: false });
    expect(states(r)).toBe("ndddnndd");
  });

  it("tuần trước trống, tuần này chưa luyện: còn quyền nghỉ → 'rest' và nhịp sống; hết quyền → về 0, không báo gì", () => {
    const pending = computeRhythm([wk(3), wk(2)], CUR, 4);
    expect(pending).toMatchObject({ currentWeeks: 2, bestWeeks: 2, restWeekUsed: true, thisWeekDone: false });
    expect(states(pending)).toBe("nnnnddrc");
    const used = computeRhythm([wk(4), wk(2)], CUR, 4);
    expect(used).toMatchObject({ currentWeeks: 0, bestWeeks: 2, restWeekUsed: false, thisWeekDone: false });
    expect(states(used)).toBe("nnndrdnc");
    // Nghỉ quá lâu: nhịp 0, kỷ lục còn; luyện lại là bắt đầu từ 1.
    expect(computeRhythm([wk(20), wk(19), wk(18)], CUR, 4)).toMatchObject({ currentWeeks: 0, bestWeeks: 3 });
    expect(computeRhythm([wk(20), wk(19), wk(18), wk(0)], CUR, 4)).toMatchObject({ currentWeeks: 1, bestWeeks: 3, thisWeekDone: true });
  });

  it("rest_every_weeks đọc từ cấu hình: 0 = không tha, 1 = tha mọi tuần trống đơn lẻ", () => {
    expect(computeRhythm([wk(3), wk(1)], CUR, 0)).toMatchObject({ currentWeeks: 1, bestWeeks: 1, restWeekUsed: false });
    expect(computeRhythm([wk(6), wk(4), wk(2), wk(0)], CUR, 1)).toMatchObject({ currentWeeks: 4, bestWeeks: 4 });
  });
});

describe("weekly_activity: ranh giới tuần giờ Việt Nam + upsert idempotent", () => {
  it("Chủ nhật 23:59 và thứ Hai 00:00 (giờ VN) rơi vào hai tuần khác nhau", async () => {
    const u = await fx.user(db);
    const sundayLate = new Date("2026-12-06T16:59:59Z"); // CN 23:59:59 VN
    const mondayStart = new Date("2026-12-06T17:00:00Z"); // T2 00:00:00 VN
    expect(await recordWeeklyAction(db, { userId: u.id, now: sundayLate })).toEqual({ weekStart: "2026-11-30", firstThisWeek: true });
    expect(await getRhythm(db, { userId: u.id, now: sundayLate })).toMatchObject({ currentWeeks: 1, thisWeekDone: true });
    // Vừa sang thứ Hai: tuần mới chưa luyện, nhịp vẫn còn.
    const monday = await getRhythm(db, { userId: u.id, now: mondayStart });
    expect(monday).toMatchObject({ currentWeeks: 1, thisWeekDone: false });
    expect(monday.weeks.slice(-2)).toEqual([
      { weekStart: "2026-11-30", state: "done" },
      { weekStart: "2026-12-07", state: "current" },
    ]);
    expect(await recordWeeklyAction(db, { userId: u.id, now: mondayStart })).toEqual({ weekStart: "2026-12-07", firstThisWeek: true });
    const rows = await weeksOf(u.id);
    expect(rows.map((r) => r.isoWeekStart.toISOString().slice(0, 10))).toEqual(["2026-11-30", "2026-12-07"]);
    expect(await getRhythm(db, { userId: u.id, now: mondayStart })).toMatchObject({ currentWeeks: 2, bestWeeks: 2, thisWeekDone: true });
  });

  it("nhiều hành động trong tuần: một dòng, actions tăng, first_action_at giữ nguyên, rhythm_week_done chỉ một lần", async () => {
    const u = await fx.user(db);
    const t1 = new Date("2026-12-08T03:00:00Z");
    await Promise.all([1, 2, 3, 4].map((i) => recordWeeklyAction(db, { userId: u.id, now: new Date(t1.getTime() + i * 1000) })));
    await recordWeeklyAction(db, { userId: u.id, now: new Date(t1.getTime() + DAY) });
    const rows = await weeksOf(u.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.actions).toBe(5);
    expect(rows[0]!.firstActionAt.getTime()).toBeLessThanOrEqual(t1.getTime() + 4000);
    expect(await db.event.count({ where: { userId: u.id, name: "rhythm_week_done" } })).toBe(1);
  });

  it("các hành động thật đều ghi tuần trong cùng transaction: tự đánh dấu mốc, đăng mẹo, nộp bằng chứng, được xác thực", async () => {
    const u = await fx.user(db);
    const now = new Date("2026-12-09T05:00:00Z");
    const l1 = skill.levels.get(1)!.levelId;
    await checkMilestone(db, { userId: u.id, skillLevelId: l1, now });
    await checkMilestone(db, { userId: u.id, skillLevelId: l1, now }); // lặp lại: không tính thêm
    expect((await weeksOf(u.id))[0]).toMatchObject({ actions: 1 });
    await createTip(db, { userId: u.id, skillId: skill.id, title: "Mẹo tung hai bóng", body: "Ném chéo, mắt nhìn đỉnh.", now });
    expect((await weeksOf(u.id))[0]).toMatchObject({ actions: 2 });
    // Bỏ đánh dấu không xóa tuần đã có luyện.
    await uncheckMilestone(db, { userId: u.id, skillLevelId: l1 });
    expect(await weeksOf(u.id)).toHaveLength(1);
    // Hành động bị từ chối (sai thứ tự mốc) không ghi gì.
    const v = await fx.user(db);
    await expectDomain(checkMilestone(db, { userId: v.id, skillLevelId: skill.levels.get(3)!.levelId, now }), "PRECONDITION_FAILED");
    expect(await weeksOf(v.id)).toHaveLength(0);

    // Nộp (1) + được xác thực (1) trong tuần của LOOP_NOW; người duyệt không được tính.
    const loop = await proofThroughLoop(db, { categoryId: cat.id });
    const rows = await weeksOf(loop.submitter.id);
    expect(rows.map((r) => [r.isoWeekStart.toISOString().slice(0, 10), r.actions])).toEqual([["2026-11-09", 2]]);
    expect(await db.weeklyActivity.count({ where: { userId: { in: loop.reviewers.map((r) => r.id) } } })).toBe(0);
    expect(LOOP_NOW.toISOString()).toBe("2026-11-11T08:00:00.000Z");
    // Bằng chứng trượt: chỉ lượt nộp được tính.
    const failed = await proofThroughLoop(db, { categoryId: cat.id, verdicts: ["fail", "fail", "fail"] });
    expect((await weeksOf(failed.submitter.id)).map((r) => r.actions)).toEqual([1]);
    // Không XP / uy tín nào sinh ra từ nhịp tuần.
    expect(await db.xpLedger.count({ where: { userId: u.id } })).toBe(0);
    expect(await db.reputationEvent.count({ where: { userId: u.id } })).toBe(0);
  });
});

describe("practice.checkIn", () => {
  it("mỗi ngày chỉ buổi đầu được tính; cùng kỹ năng trong ngày idempotent; ghi chú riêng tư; không XP, không level", async () => {
    const u = await fx.user(db, { ageBand: "u16" }); // riêng tư nên không cần cổng tuổi
    const day1 = new Date("2026-12-08T02:00:00Z");
    const a = await practiceCheckIn(db, { userId: u.id, skillId: skill.id, note: "  Tung   3 bóng\nđược 10 lần ", now: day1 });
    expect(a).toMatchObject({ counted: true, alreadyToday: false, rhythm: { currentWeeks: 1, thisWeekDone: true } });
    // Kỹ năng khác cùng ngày: có dòng mới nhưng không tính thêm.
    const b = await practiceCheckIn(db, { userId: u.id, skillId: skill2.id, now: new Date(day1.getTime() + 3_600_000) });
    expect(b).toMatchObject({ counted: false, alreadyToday: false });
    // Cùng kỹ năng cùng ngày (kể cả 23:30 giờ VN): không tạo dòng, ghi chú mới thay ghi chú cũ.
    const again = await practiceCheckIn(db, { userId: u.id, skillId: skill.id, note: "Được 12 lần", now: new Date("2026-12-08T16:30:00Z") });
    expect(again).toMatchObject({ logId: a.logId, counted: false, alreadyToday: true });
    expect((await weeksOf(u.id))[0]).toMatchObject({ actions: 1 });
    // 00:10 hôm sau giờ VN: ngày mới → được tính.
    const next = await practiceCheckIn(db, { userId: u.id, skillId: skill.id, now: new Date("2026-12-08T17:10:00Z") });
    expect(next).toMatchObject({ counted: true, alreadyToday: false });
    expect((await weeksOf(u.id))[0]).toMatchObject({ actions: 2 });

    const logs = await listPracticeLogs(db, { userId: u.id });
    expect(logs.items.map((l) => [l.skill.slug, l.note])).toEqual([
      ["tung-hung", null],
      ["that-nut", null],
      ["tung-hung", "Được 12 lần"],
    ]);
    expect((await listPracticeLogs(db, { userId: (await fx.user(db)).id })).items).toEqual([]);
    expect(await db.event.count({ where: { userId: u.id, name: "practice_checkin" } })).toBe(3);
    // Bắt đầu theo kỹ năng ở level 0; không XP, không uy tín.
    expect((await db.userSkill.findMany({ where: { userId: u.id } })).map((s) => s.level)).toEqual([0, 0]);
    expect(await db.xpLedger.count({ where: { userId: u.id } })).toBe(0);
    expect(await db.reputationEvent.count({ where: { userId: u.id } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).totalXp).toBe(0);
  });

  it("bấm hai lần song song chỉ tạo một dòng và tính một lần", async () => {
    const u = await fx.user(db);
    const now = new Date("2026-12-09T02:00:00Z");
    const rs = await Promise.all([1, 2, 3].map(() => practiceCheckIn(db, { userId: u.id, skillId: skill.id, now })));
    expect(rs.filter((r) => r.counted)).toHaveLength(1);
    expect(await db.practiceLog.count({ where: { userId: u.id } })).toBe(1);
    expect((await weeksOf(u.id))[0]).toMatchObject({ actions: 1 });
  });

  it("từ chối: ghi chú quá 140 ký tự, tài khoản bị khóa, kỹ năng đã ngừng", async () => {
    const u = await fx.user(db);
    await expectDomain(practiceCheckIn(db, { userId: u.id, skillId: skill.id, note: "x".repeat(141) }), "BAD_REQUEST");
    const banned = await fx.user(db, { status: "banned" });
    await expectDomain(practiceCheckIn(db, { userId: banned.id, skillId: skill.id }), "FORBIDDEN");
    const archived = await fx.skill(db, { categoryId: cat.id, status: "archived" });
    await expectDomain(practiceCheckIn(db, { userId: u.id, skillId: archived.id }), "NOT_FOUND");
    expect(await db.practiceLog.count({ where: { userId: { in: [u.id, banned.id] } } })).toBe(0);
  });
});

describe("lời nhắc giữ nhịp (rhythm_nudge)", () => {
  const SAT_18 = new Date("2026-12-05T11:00:00Z"); // thứ Bảy 18:00 VN, tuần bắt đầu 11-30
  beforeEach(async () => {
    await db.rhythmNudge.deleteMany();
    await db.notification.deleteMany();
    await db.weeklyActivity.deleteMany();
    await setConfig(db, "weekly_rhythm", CFG);
  });

  it("khung giờ nhắc theo giờ Việt Nam", () => {
    expect(inRhythmReminderWindow(CFG, SAT_18)).toBe(true);
    expect(inRhythmReminderWindow(CFG, new Date("2026-12-05T10:59:00Z"))).toBe(false); // 17:59
    expect(inRhythmReminderWindow(CFG, new Date("2026-12-05T14:59:00Z"))).toBe(true); // 21:59
    expect(inRhythmReminderWindow(CFG, new Date("2026-12-05T15:00:00Z"))).toBe(false); // 22:00
    expect(inRhythmReminderWindow(CFG, new Date("2026-12-04T11:00:00Z"))).toBe(false); // thứ Sáu
    // Thứ Bảy 01:00 UTC+0 của hôm sau vẫn là Chủ nhật 08:00 VN; reminder_dow 7 và 0 đều là Chủ nhật.
    expect(inRhythmReminderWindow({ ...CFG, reminder_dow: 7, reminder_hour: 8 }, new Date("2026-12-06T01:00:00Z"))).toBe(true);
    expect(inRhythmReminderWindow({ ...CFG, reminder_dow: 0, reminder_hour: 8 }, new Date("2026-12-06T01:00:00Z"))).toBe(true);
  });

  it("chỉ nhắc người đang có nhịp mà tuần này chưa luyện — đúng một lần mỗi tuần, kể cả chạy lại / chạy song song", async () => {
    const [lastWeek, thisWeek, longAgo, banned, pendingRest, fresh] = await Promise.all([
      fx.user(db),
      fx.user(db),
      fx.user(db),
      fx.user(db, { status: "banned" }),
      fx.user(db),
      fx.user(db),
    ]);
    await weekRow(lastWeek.id, "2026-11-23");
    await weekRow(thisWeek.id, "2026-11-23");
    await weekRow(thisWeek.id, "2026-11-30");
    await weekRow(longAgo.id, "2026-11-09");
    await weekRow(banned.id, "2026-11-23");
    await weekRow(pendingRest.id, "2026-11-16"); // tuần trước trống nhưng còn quyền nghỉ → nhịp còn sống
    void fresh; // chưa từng luyện → không nhắc

    // Ngoài khung giờ: không làm gì, cron cũng không coi là đến hạn.
    const early = new Date("2026-12-05T09:00:00Z");
    expect(await sendRhythmNudges(db, { now: early })).toEqual({ nudged: 0, pushed: 0 });
    expect((await getCronDue(db, { now: early })).rhythmNudge).toBe(false);
    expect((await getCronDue(db, { now: SAT_18 })).rhythmNudge).toBe(true);

    const pushes: { userId: string; body: string; tag: string; url: string }[] = [];
    const push = async (userId: string, m: { title: string; body: string; url: string; tag: string }) => {
      pushes.push({ userId, body: m.body, tag: m.tag, url: m.url });
      if (userId === pendingRest.id) throw new Error("push hỏng"); // không được làm hỏng thông báo trong ứng dụng
    };
    const [r1, r2] = await Promise.all([sendRhythmNudges(db, { now: SAT_18, push }), sendRhythmNudges(db, { now: SAT_18, push })]);
    expect(r1.nudged + r2.nudged).toBe(2);
    const notes = await db.notification.findMany({ where: { kind: "rhythm_nudge" } });
    expect(notes.map((n) => n.userId).sort()).toEqual([lastWeek.id, pendingRest.id].sort());
    expect(pushes).toHaveLength(2);
    expect(pushes[0]).toMatchObject({ body: "Còn 2 ngày để giữ nhịp tuần này. Một buổi luyện ngắn cũng tính.", tag: "rhythm-2026-11-30", url: "/?src=push" });

    // Chạy lại trong cùng khung giờ và cả giờ sau: không ai bị nhắc lần hai.
    expect(await sendRhythmNudges(db, { now: SAT_18, push })).toEqual({ nudged: 0, pushed: 0 });
    expect(await sendRhythmNudges(db, { now: new Date(SAT_18.getTime() + 2 * 3_600_000), push })).toEqual({ nudged: 0, pushed: 0 });
    expect(await db.notification.count({ where: { kind: "rhythm_nudge" } })).toBe(2);
    expect((await getCronDue(db, { now: SAT_18 })).rhythmNudge).toBe(false);

    // Tuần sau: người vẫn chưa luyện mà hết quyền nghỉ thì nhịp đã về 0 → không nhắc nữa; người còn nhịp được nhắc lại.
    const nextSat = new Date(SAT_18.getTime() + 7 * DAY);
    await weekRow(thisWeek.id, "2026-12-07");
    const r3 = await sendRhythmNudges(db, { now: nextSat });
    expect(r3.nudged).toBe(1); // lastWeek: 11-23 có luyện, 11-30 nghỉ (được tha), 12-07 chưa luyện → còn nhịp
    const all = await db.rhythmNudge.findMany({ orderBy: { isoWeekStart: "asc" } });
    expect(all.filter((n) => n.userId === lastWeek.id)).toHaveLength(2);
    expect(all.filter((n) => n.userId === pendingRest.id)).toHaveLength(1);
  });

  it("min_weeks_for_reminder đọc từ cấu hình", async () => {
    const one = await fx.user(db);
    const two = await fx.user(db);
    await weekRow(one.id, "2026-11-23");
    await weekRow(two.id, "2026-11-16");
    await weekRow(two.id, "2026-11-23");
    await setConfig(db, "weekly_rhythm", { ...CFG, min_weeks_for_reminder: 2 });
    expect((await sendRhythmNudges(db, { now: SAT_18 })).nudged).toBe(1);
    expect((await db.notification.findMany({ where: { kind: "rhythm_nudge" } })).map((n) => n.userId)).toEqual([two.id]);
  });
});

describe("tổng kết tháng / năm (recap)", () => {
  const NOV = (d: number, h = 5) => new Date(Date.UTC(2026, 10, d, h));
  const DEC_2 = new Date("2026-12-02T03:00:00Z");
  let me: { id: string; handle: string; displayName: string };
  let fan: { id: string };
  let recapSkill: FxSkill;

  beforeAll(async () => {
    await db.notification.deleteMany();
    // Người nộp của vòng duyệt: nộp + được xác thực mốc 1 vào 2026-11-11.
    const loop = await proofThroughLoop(db, { categoryId: cat.id });
    me = loop.submitter;
    recapSkill = loop.skill;
    fan = await fx.user(db);
    const fan2 = await fx.user(db);
    // Tháng 11: tự đánh dấu mốc 2 và 3 (mốc 1 đã xác thực), 2 mẹo (1 bị xóa), 2 buổi luyện, theo dõi thêm kỹ năng.
    await checkMilestone(db, { userId: me.id, skillLevelId: recapSkill.levels.get(2)!.levelId, now: NOV(12) });
    await checkMilestone(db, { userId: me.id, skillLevelId: recapSkill.levels.get(3)!.levelId, now: NOV(20) });
    const tip = await createTip(db, { userId: me.id, skillId: recapSkill.id, title: "Mẹo tháng mười một", body: "Tập mỗi ngày năm phút.", now: NOV(13) });
    const gone = await createTip(db, { userId: me.id, skillId: recapSkill.id, title: "Mẹo sẽ xóa", body: "Nội dung tạm thời.", now: NOV(14) });
    await deleteTip(db, { tipId: gone.tipId, userId: me.id, now: NOV(15) });
    await practiceCheckIn(db, { userId: me.id, skillId: skill2.id, now: NOV(25) });
    await practiceCheckIn(db, { userId: me.id, skillId: recapSkill.id, now: NOV(26) });
    await db.skillFollow.updateMany({ where: { userId: me.id }, data: { createdAt: NOV(11) } });
    // Người khác lưu (2) và thả cảm xúc (3); tự lưu / tự thích không tính.
    await setSaved(db, { userId: fan.id, targetType: "post", targetId: tip.tipId, saved: true, now: NOV(16) });
    await setSaved(db, { userId: fan2.id, targetType: "post", targetId: tip.tipId, saved: true, now: NOV(17) });
    await setSaved(db, { userId: me.id, targetType: "post", targetId: tip.tipId, saved: true, now: NOV(17) });
    await reactToPost(db, { postId: tip.tipId, userId: fan.id, kind: "like", on: true, now: NOV(16) });
    await reactToPost(db, { postId: tip.tipId, userId: fan.id, kind: "cheer", on: true, now: NOV(16) });
    await reactToPost(db, { postId: tip.tipId, userId: fan2.id, kind: "like", on: true, now: NOV(18) });
    await reactToPost(db, { postId: tip.tipId, userId: me.id, kind: "like", on: true, now: NOV(18) });
    // Ngoài tháng 11 (ranh giới giờ VN): 31/10 23:30 VN và 1/12 00:30 VN.
    await practiceCheckIn(db, { userId: me.id, skillId: skill.id, now: new Date("2026-10-31T16:30:00Z") });
    await practiceCheckIn(db, { userId: me.id, skillId: skill.id, now: new Date("2026-11-30T17:30:00Z") });
    await db.skillFollow.updateMany({ where: { userId: me.id, skillId: skill.id }, data: { createdAt: new Date("2026-10-31T16:30:00Z") } });
  });

  it("recap.month: các con số của tháng 11 theo giờ Việt Nam; kỳ đã khép được lưu và không tính lại", async () => {
    const r = await getRecap(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 });
    expect(r).toEqual({
      year: 2026,
      month: 11,
      monthLabel: "Tháng 11, 2026",
      milestonesDone: 3,
      verified: 1,
      tipsPosted: 1,
      savesReceived: 2,
      likesReceived: 3,
      practicedWeeks: 3, // tuần 11-09, 11-16, 11-23 (tuần 11-30 bắt đầu bằng hành động ngày 1/12 giờ VN)
      practiceCheckins: 2,
      topSkill: { name: recapSkill.name, slug: recapSkill.slug },
      newSkillsStarted: 2,
      highlight: "verified",
      complete: true,
      shareToken: null,
    });
    expect(await db.recap.count({ where: { userId: me.id, year: 2026, month: 11 } })).toBe(1);
    expect(await db.event.count({ where: { userId: me.id, name: "recap_view" } })).toBe(1);
    // Ảnh chụp: thêm cảm xúc ghi lùi ngày cũng không đổi số đã lưu.
    const late = await fx.user(db);
    const tip = await db.post.findFirstOrThrow({ where: { authorId: me.id, kind: "tip", deletedAt: null } });
    await reactToPost(db, { postId: tip.id, userId: late.id, kind: "like", on: true, now: NOV(28) });
    expect((await getRecap(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 })).likesReceived).toBe(3);
    expect(await db.recap.count({ where: { userId: me.id } })).toBe(1);
  });

  it("kỳ đang chạy tính trực tiếp và không lưu; kỳ chưa bắt đầu / không hợp lệ → BAD_REQUEST; người khác chỉ thấy số của họ", async () => {
    const dec = await getRecap(db, { userId: me.id, year: 2026, month: 12, now: DEC_2 });
    expect(dec).toMatchObject({ complete: false, practiceCheckins: 1, practicedWeeks: 1, milestonesDone: 0, highlight: "showed_up", monthLabel: "Tháng 12, 2026" });
    expect(await db.recap.count({ where: { userId: me.id, month: 12 } })).toBe(0);
    await expectDomain(getRecap(db, { userId: me.id, year: 2027, month: 1, now: DEC_2 }), "BAD_REQUEST");
    await expectDomain(getRecap(db, { userId: me.id, year: 2026, month: 13, now: DEC_2 }), "BAD_REQUEST");
    await expectDomain(getRecap(db, { userId: me.id, year: 2019, month: 5, now: DEC_2 }), "BAD_REQUEST");
    const quiet = await getRecap(db, { userId: fan.id, year: 2026, month: 11, now: DEC_2 });
    expect(quiet).toMatchObject({ milestonesDone: 0, tipsPosted: 0, likesReceived: 0, practicedWeeks: 0, topSkill: null, highlight: "warmup" });
  });

  it("tổng kết năm = cùng hàm với month null (lưu ở month = 0 khi năm đã khép)", async () => {
    const live = await getRecap(db, { userId: me.id, year: 2026, now: DEC_2 });
    expect(live).toMatchObject({ month: null, monthLabel: "Năm 2026", complete: false, verified: 1, practiceCheckins: 4, practicedWeeks: 5 });
    expect(await db.recap.count({ where: { userId: me.id, month: 0 } })).toBe(0);
    const done = await getRecap(db, { userId: me.id, year: 2026, month: null, now: new Date("2027-01-02T03:00:00Z") });
    expect(done).toMatchObject({ complete: true, month: null, tipsPosted: 1, milestonesDone: 3 });
    expect(await db.recap.count({ where: { userId: me.id, year: 2026, month: 0 } })).toBe(1);
  });

  it("mã chia sẻ: chỉ kỳ đã khép, idempotent, thẻ công khai, thu hồi → NOT_FOUND, tạo lại ra mã mới; cổng tuổi", async () => {
    await expectDomain(createRecapShare(db, { userId: me.id, year: 2026, month: 12, now: DEC_2 }), "PRECONDITION_FAILED");
    const [a, b] = await Promise.all([
      createRecapShare(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 }),
      createRecapShare(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 }),
    ]);
    expect(a.token).toBe(b.token);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
    expect(await createRecapShare(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 })).toEqual({ token: a.token, created: false });
    expect(await db.event.count({ where: { userId: me.id, name: "recap_share" } })).toBe(1);
    expect((await getRecap(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 })).shareToken).toBe(a.token);

    const card = await getRecapShareCard(db, { token: a.token });
    expect(card).toMatchObject({ monthLabel: "Tháng 11, 2026", milestonesDone: 3, verified: 1, likesReceived: 3, highlight: "verified" });
    expect(card.user).toEqual({ handle: me.handle, displayName: me.displayName, avatarUrl: null, isFounding: false });
    expect(Object.keys(card)).not.toContain("totalActions");
    expect(Object.keys(card)).not.toContain("shareToken");
    expect(JSON.stringify(card)).not.toContain(me.id);
    await expectDomain(getRecapShareCard(db, { token: "khong-ton-tai-0123456789abcdef" }), "NOT_FOUND");

    // Thu hồi chỉ bởi chủ nhân; sau đó thẻ biến mất, thu hồi lần nữa không làm gì.
    expect(await revokeRecapShare(db, { userId: fan.id, year: 2026, month: 11 })).toEqual({ revoked: false });
    expect(await revokeRecapShare(db, { userId: me.id, year: 2026, month: 11 })).toEqual({ revoked: true });
    expect(await revokeRecapShare(db, { userId: me.id, year: 2026, month: 11 })).toEqual({ revoked: false });
    await expectDomain(getRecapShareCard(db, { token: a.token }), "NOT_FOUND");
    expect((await getRecap(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 })).shareToken).toBeNull();
    const again = await createRecapShare(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 });
    expect(again.created).toBe(true);
    expect(again.token).not.toBe(a.token);

    // Chủ nhân bị khóa → thẻ không còn công khai.
    await db.user.update({ where: { id: me.id }, data: { status: "banned" } });
    await expectDomain(getRecapShareCard(db, { token: again.token }), "NOT_FOUND");
    await expectDomain(createRecapShare(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 }), "FORBIDDEN");
    await db.user.update({ where: { id: me.id }, data: { status: "active" } });
    expect((await getRecapShareCard(db, { token: again.token })).user.handle).toBe(me.handle);

    // Cổng tuổi D78: chưa khai → AGE_REQUIRED, dưới 16 → AGE_RESTRICTED (vẫn xem tổng kết của mình được).
    const noAge = await fx.user(db, { ageBand: null });
    const kid = await fx.user(db, { ageBand: "u16" });
    await expectDomain(createRecapShare(db, { userId: noAge.id, year: 2026, month: 11, now: DEC_2 }), "FORBIDDEN", "AGE_REQUIRED");
    await expectDomain(createRecapShare(db, { userId: kid.id, year: 2026, month: 11, now: DEC_2 }), "FORBIDDEN", "AGE_RESTRICTED");
    expect((await getRecap(db, { userId: kid.id, year: 2026, month: 11, now: DEC_2 })).complete).toBe(true);
  });

  it("cron recap_ready: mấy ngày đầu tháng, chỉ người có hoạt động trong tháng vừa khép, mỗi người một thông báo", async () => {
    await db.recap.deleteMany();
    await db.notification.deleteMany();
    const DEC_1 = new Date("2026-12-01T01:00:00Z"); // 1/12 08:00 VN
    // Người chỉ luyện ngày 30/11 lúc 23:00 UTC = 1/12 giờ VN (tuần 11-30 chạm tháng 11 nhưng tháng 11 trống).
    const edge = await fx.user(db);
    await practiceCheckIn(db, { userId: edge.id, skillId: skill.id, now: new Date("2026-11-30T23:00:00Z") });
    const idle = await fx.user(db);

    expect((await getCronDue(db, { now: DEC_1 })).recapReady).toBe(true);
    const first = await notifyRecapReady(db, { now: DEC_1 });
    const ready = await db.notification.findMany({ where: { kind: "recap_ready" } });
    const readyIds = ready.map((n) => n.userId);
    expect(readyIds).toContain(me.id);
    expect(readyIds).not.toContain(edge.id);
    expect(readyIds).not.toContain(idle.id);
    expect(new Set(readyIds).size).toBe(readyIds.length);
    expect(first.notified).toBe(ready.length);
    expect(ready[0]).toMatchObject({ refType: "recap", refId: null });
    // Chạy lại (kể cả song song): không thêm thông báo, cron hết việc.
    const again = await Promise.all([notifyRecapReady(db, { now: DEC_1 }), notifyRecapReady(db, { now: DEC_1 })]);
    expect(again.map((r) => r.notified)).toEqual([0, 0]);
    expect(await db.notification.count({ where: { kind: "recap_ready" } })).toBe(ready.length);
    expect((await getCronDue(db, { now: DEC_1 })).recapReady).toBe(false);
    // Ảnh chụp do cron lưu dùng lại được cho recap.month.
    expect((await getRecap(db, { userId: me.id, year: 2026, month: 11, now: DEC_2 })).milestonesDone).toBe(3);

    // Người đã tự xem tổng kết trước khi cron chạy vẫn được báo đúng một lần.
    await db.recap.deleteMany();
    await db.notification.deleteMany();
    await getRecap(db, { userId: me.id, year: 2026, month: 11, now: DEC_1 });
    await notifyRecapReady(db, { now: DEC_1 });
    expect(await db.notification.count({ where: { kind: "recap_ready", userId: me.id } })).toBe(1);

    // Sau notify_days ngày: không gửi bù nữa.
    await db.recap.deleteMany();
    await db.notification.deleteMany();
    const DEC_5 = new Date("2026-12-05T01:00:00Z");
    expect((await getCronDue(db, { now: DEC_5 })).recapReady).toBe(false);
    expect(await notifyRecapReady(db, { now: DEC_5 })).toEqual({ notified: 0, checked: 0 });
    expect(await db.notification.count()).toBe(0);
  });
});

describe("hồ sơ + admin.metrics", () => {
  it("profile: chỉ lộ currentWeeks của nhịp", async () => {
    const u = await fx.user(db);
    await db.weeklyActivity.deleteMany({ where: { userId: u.id } });
    await weekRow(u.id, "2026-11-23");
    await weekRow(u.id, "2026-11-30");
    const p = await getProfile(db, { handle: u.handle, viewerId: null, now: new Date("2026-12-09T05:00:00Z") });
    expect(p.rhythm).toEqual({ currentWeeks: 2 });
    const kid = await fx.user(db, { ageBand: "u16" });
    await expectDomain(getProfile(db, { handle: kid.handle, viewerId: null }), "NOT_FOUND");
  });

  it("currentUserRetention: người hoạt động tuần trước quay lại tuần này", async () => {
    await db.event.deleteMany();
    await db.milestoneCheck.updateMany({ data: { createdAt: new Date("2020-01-02T00:00:00Z") } });
    await db.proof.updateMany({ data: { createdAt: new Date("2020-01-02T00:00:00Z") } });
    await db.review.updateMany({ data: { createdAt: new Date("2020-01-02T00:00:00Z") } });
    const now = new Date("2026-12-09T05:00:00Z"); // tuần 12-07
    const [a, b, c, d] = await Promise.all([fx.user(db), fx.user(db), fx.user(db), fx.user(db)]);
    const ev = (userId: string, at: string) => recordEvent(db, { name: "skill_view", userId, now: new Date(at) });
    // Tuần 11-23: a, b, c hoạt động. Tuần 11-30: a, b quay lại (+ d mới). Tuần 12-07: a quay lại.
    for (const u of [a, b, c]) await ev(u.id, "2026-11-24T05:00:00Z");
    for (const u of [a, b, d]) await ev(u.id, "2026-12-01T05:00:00Z");
    await ev(a.id, "2026-12-08T05:00:00Z");
    await ev(a.id, "2026-12-08T06:00:00Z");
    const m = await getMetrics(db, { weeks: 2, now });
    expect(m.weeks.map((w) => [w.weekStart, w.currentUserRetention])).toEqual([
      ["2026-11-30", { activeLastWeek: 3, returned: 2, rate: 2 / 3 }],
      ["2026-12-07", { activeLastWeek: 3, returned: 1, rate: 1 / 3 }],
    ]);
    const older = await getMetrics(db, { weeks: 3, now });
    expect(older.weeks[0]!.currentUserRetention).toEqual({ activeLastWeek: 0, returned: 0, rate: null });
  });
});

describe("việc nối tiếp giai đoạn 2", () => {
  it("tác giả mẹo mang isFounding (USER_SUMMARY_SELECT) và vẫn có accountLevel", async () => {
    const founder = await fx.user(db, { handle: "sanglap", displayName: "Sáng Lập" });
    await db.user.update({ where: { id: founder.id }, data: { isFounding: true, accountLevel: 4 } });
    const t = await createTip(db, { userId: founder.id, skillId: skill.id, title: "Mẹo của người sáng lập", body: "Cứ thử đi rồi biết." });
    expect((await getTip(db, { tipId: t.tipId })).author).toEqual({
      handle: "sanglap",
      displayName: "Sáng Lập",
      avatarUrl: null,
      isFounding: true,
      accountLevel: 4,
    });
    const plain = await fx.user(db);
    const t2 = await createTip(db, { userId: plain.id, skillId: skill.id, title: "Mẹo thường", body: "Nội dung bình thường." });
    expect((await getTip(db, { tipId: t2.tipId })).author.isFounding).toBe(false);
  });

  it("home.feed không hiện mẹo của kỹ năng đã ngừng / lưu trữ (bài thường của kỹ năng đó vẫn hiện)", async () => {
    const viewer = await fx.user(db);
    const author = await fx.user(db);
    const s = await fx.skill(db, { categoryId: cat.id });
    await fx.follow(db, viewer.id, author.id);
    const tip = await createTip(db, { userId: author.id, skillId: s.id, title: "Mẹo sắp ẩn", body: "Kỹ năng này sắp bị lưu trữ." });
    const post = await fx.post(db, { authorId: author.id, skillId: s.id });
    const ids = async (userId: string) => (await getHomeFeed(db, { userId, limit: 50 })).items.map((i) => i.id);
    expect(await ids(viewer.id)).toEqual(expect.arrayContaining([tip.tipId, post.id]));
    await db.skill.update({ where: { id: s.id }, data: { status: "archived" } });
    expect(await ids(viewer.id)).not.toContain(tip.tipId);
    expect(await ids(viewer.id)).toContain(post.id);
    // Cả nhánh "phổ biến" (người không theo dõi ai) cũng không thấy.
    const stranger = await fx.user(db);
    expect(await ids(stranger.id)).not.toContain(tip.tipId);
    await db.skill.update({ where: { id: s.id }, data: { status: "active" } });
    expect(await ids(stranger.id)).toContain(tip.tipId);
  });

  it("dọn media của mẹo đã ẩn quá retain_days: chỉ mẹo ẩn đủ lâu, đánh dấu idempotent, mẹo đang hiện không bao giờ bị dọn", async () => {
    await setConfig(db, "media_cleanup", { retain_days: 30, batch: 100 });
    const now = new Date("2026-12-10T05:00:00Z");
    const u = await fx.user(db);
    const mk = async (o: { deletedDaysAgo?: number; kind?: "image" | "clip"; poster?: boolean }) => {
      const id = Math.random().toString(36).slice(2, 10);
      const kind = o.kind ?? "image";
      const key = kind === "image" ? `tips/img/${id}.webp` : `tips/clip/${id}.mp4`;
      const posterKey = o.poster ? `tips/poster/${id}.webp` : null;
      const t = await createTip(db, { userId: u.id, skillId: skill.id, title: "Mẹo có media", body: "Có ảnh hoặc clip.", media: { kind, key, posterKey }, now: new Date(now.getTime() - 90 * DAY) });
      if (o.deletedDaysAgo !== undefined) await deleteTip(db, { tipId: t.tipId, userId: u.id, now: new Date(now.getTime() - o.deletedDaysAgo * DAY) });
      return { id: t.tipId, key, posterKey };
    };
    const oldImage = await mk({ deletedDaysAgo: 31 });
    const oldClip = await mk({ deletedDaysAgo: 45, kind: "clip", poster: true });
    const recent = await mk({ deletedDaysAgo: 5 });
    const live = await mk({});
    const noMedia = await createTip(db, { userId: u.id, skillId: skill.id, title: "Mẹo không media", body: "Chỉ có chữ.", now: new Date(now.getTime() - 90 * DAY) });
    await deleteTip(db, { tipId: noMedia.tipId, userId: u.id, now: new Date(now.getTime() - 60 * DAY) });

    expect((await getCronDue(db, { now })).cleanupTipMedia).toBe(true);
    const list = await listTipMediaToClean(db, { now });
    expect(list).toEqual([
      { postId: oldClip.id, keys: [oldClip.key, oldClip.posterKey] },
      { postId: oldImage.id, keys: [oldImage.key] },
    ]);
    // Đánh dấu cả mẹo đang hiện / mới ẩn cũng không sao: chỉ hàng đang ẩn mới được ghi, và chỉ một lần.
    expect(await markTipMediaDeleted(db, { postIds: [oldClip.id, oldImage.id, live.id], now })).toEqual({ marked: 2 });
    expect(await markTipMediaDeleted(db, { postIds: [oldClip.id, oldImage.id, live.id], now })).toEqual({ marked: 0 });
    expect(await listTipMediaToClean(db, { now })).toEqual([]);
    expect((await getCronDue(db, { now })).cleanupTipMedia).toBe(false);
    const rows = await db.post.findMany({ where: { id: { in: [oldImage.id, oldClip.id, recent.id, live.id] } } });
    const by = new Map(rows.map((r) => [r.id, r]));
    expect(by.get(oldImage.id)).toMatchObject({ mediaKey: oldImage.key, mediaDeletedAt: now });
    expect(by.get(oldClip.id)!.mediaDeletedAt).toEqual(now);
    expect(by.get(recent.id)!.mediaDeletedAt).toBeNull();
    expect(by.get(live.id)!.mediaDeletedAt).toBeNull();
    // 26 ngày sau, mẹo mới ẩn cũng tới hạn.
    expect((await listTipMediaToClean(db, { now: new Date(now.getTime() + 26 * DAY) })).map((x) => x.postId)).toEqual([recent.id]);
  });
});
