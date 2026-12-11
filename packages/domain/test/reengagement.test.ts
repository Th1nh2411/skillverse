/**
 * D89–D94 — vòng quay lại: tùy chọn thông báo, email hoạt động gộp + trần 24 giờ, bản tin tuần (idempotent, quy tắc bỏ
 * qua), thử lại hộp thư đi, vòng đời đăng ký web push với sender giả, giờ yên lặng, cảm xúc → thông báo cho tác giả.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  collectActivityEmails,
  collectPushFromNotifications,
  collectWeeklyDigests,
  commentOnPost,
  createTip,
  DomainError,
  drainEmailOutbox,
  enqueuePush,
  flushPushOutbox,
  getMetrics,
  getNotificationPrefs,
  getReengagementDue,
  inQuietHours,
  markNotificationsRead,
  nextAllowedTime,
  reactToPost,
  recordEvent,
  sendTestPush,
  setEmailSubscription,
  setSaved,
  subscribePush,
  unsubscribePush,
  updateNotificationPrefs,
  type EmailContext,
  type EmailRules,
  type OutgoingEmail,
  type PushRules,
  type PushSender,
  type PushTarget,
} from "../src";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "../src/testing";
import { proofThroughLoop } from "./helpers";

const db = getTestDb();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** Thứ Tư 10:00 giờ Việt Nam — ngoài giờ yên lặng, ngoài cửa sổ bản tin. */
const NOW = new Date("2026-12-02T03:00:00Z");
/** Chủ nhật 19:30 giờ Việt Nam (tuần ISO 2026-W49). */
const SUNDAY = new Date("2026-12-06T12:30:00Z");

const EMAIL: EmailRules = {
  activity_kinds: ["proof_passed", "proof_failed", "proof_expired", "tip_saved", "tip_liked", "post_reaction", "post_comment", "proposal_comment"],
  activity_min_hours: 24,
  activity_delay_minutes: 15,
  activity_lookback_hours: 72,
  activity_max_items: 6,
  skip_domains: ["demo.skillverse.local"],
  send_batch: 30,
  daily_cap: 90,
  max_attempts: 3,
  retry_minutes: 60,
  retain_days: 90,
  digest: { enabled: true, dow: 0, hour: 19, window_hours: 4, batch: 200, lookback_days: 7, active_skip_hours: 48, max_skills: 3, tips_per_skill: 2, expire_hours: 36 },
};
const PUSH: PushRules = {
  kinds: ["proof_passed", "proof_failed", "proof_expired", "tip_saved", "tip_liked", "post_reaction", "post_comment", "proposal_comment", "message"],
  quiet_hours: { start_hour: 22, end_hour: 7 },
  max_per_day: 6,
  max_devices: 2,
  send_batch: 50,
  max_attempts: 2,
  retry_minutes: 10,
  scan_minutes: 180,
  expire_hours: 24,
  ttl_seconds: 86400,
  test_per_hour: 2,
  endpoint_hosts: ["fcm.googleapis.com", ".push.apple.com"],
};

const ctx: EmailContext = { baseUrl: "https://app.test", unsubscribeUrl: (userId, kind) => `https://app.test/api/email/unsubscribe?t=tok-${kind}-${userId.slice(0, 4)}` };

function outbox() {
  const sent: OutgoingEmail[] = [];
  let failNext = 0;
  return {
    sent,
    failTimes: (n: number) => (failNext = n),
    send: async (m: OutgoingEmail) => {
      if (failNext > 0) {
        failNext -= 1;
        throw new Error("SMTP 451 thử lại sau");
      }
      sent.push(m);
    },
  };
}

function pusher() {
  const calls: { target: PushTarget; payload: { title: string; body: string; url: string; tag: string } }[] = [];
  const status = new Map<string, number>();
  const send: PushSender = async (target, payload) => {
    const code = status.get(target.endpoint) ?? 201;
    if (code >= 400) return { ok: false, gone: code === 404 || code === 410, error: `HTTP ${code}` };
    calls.push({ target, payload: JSON.parse(payload) });
    return { ok: true };
  };
  return { calls, status, send };
}

const ep = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;
const sub = (userId: string, name: string, now = NOW) => subscribePush(db, { userId, endpoint: ep(name), p256dh: "p".repeat(87), auth: "a".repeat(22), ua: "Test", now });

let skill: FxSkill;
let author: { id: string; email: string };
let fan1: { id: string };
let fan2: { id: string };

async function tipBy(userId: string, title: string, now = NOW, skillId = skill.id) {
  return (await createTip(db, { userId, skillId, title, body: "Nội dung mẹo đủ dài để hợp lệ.", now })).tipId;
}

beforeAll(async () => {
  await setConfig(db, "email_rules", EMAIL);
  await setConfig(db, "push_rules", PUSH);
});

beforeEach(async () => {
  await resetDb(db);
  await setConfig(db, "email_rules", EMAIL);
  await setConfig(db, "push_rules", PUSH);
  const cat = await fx.category(db);
  skill = await fx.skill(db, { categoryId: cat.id, slug: "gap-giay", name: "Gấp giấy" });
  author = await fx.user(db, { handle: "tacgia" });
  fan1 = await fx.user(db);
  fan2 = await fx.user(db);
});

afterAll(async () => {
  await closeTestDb();
});

describe("tùy chọn thông báo (D89)", () => {
  it("mặc định bật hết; đổi từng trường; quietHours null quay về mặc định; tắt email ghi email_unsubscribe", async () => {
    expect(await getNotificationPrefs(db, { userId: author.id })).toEqual({
      emailActivity: true,
      emailDigest: true,
      pushEnabled: true,
      quietHours: null,
      defaultQuietHours: { startHour: 22, endHour: 7 },
      timezone: "Asia/Ho_Chi_Minh",
      hasEmail: true,
    });
    const a = await updateNotificationPrefs(db, { userId: author.id, emailDigest: false, quietHours: { startHour: 21, endHour: 8 }, now: NOW });
    expect(a).toMatchObject({ emailActivity: true, emailDigest: false, pushEnabled: true, quietHours: { startHour: 21, endHour: 8 } });
    const b = await updateNotificationPrefs(db, { userId: author.id, quietHours: null, pushEnabled: false, now: NOW });
    expect(b).toMatchObject({ emailDigest: false, pushEnabled: false, quietHours: null });
    // Tắt lần nữa không ghi thêm sự kiện.
    await updateNotificationPrefs(db, { userId: author.id, emailDigest: false, now: NOW });
    const ev = await db.event.findMany({ where: { name: "email_unsubscribe" } });
    expect(ev.map((e) => e.props)).toEqual([{ kind: "digest", method: "settings" }]);
  });

  it("setEmailSubscription (link trong email) idempotent, nhận lại được, bỏ qua người không tồn tại", async () => {
    expect(await setEmailSubscription(db, { userId: author.id, kind: "activity", subscribed: false, method: "one_click", now: NOW })).toEqual({ changed: true });
    expect(await setEmailSubscription(db, { userId: author.id, kind: "activity", subscribed: false, method: "one_click", now: NOW })).toEqual({ changed: false });
    expect((await getNotificationPrefs(db, { userId: author.id })).emailActivity).toBe(false);
    expect((await getNotificationPrefs(db, { userId: author.id })).emailDigest).toBe(true);
    expect(await setEmailSubscription(db, { userId: author.id, kind: "activity", subscribed: true, method: "page", now: NOW })).toEqual({ changed: true });
    expect(await db.event.count({ where: { name: "email_unsubscribe", userId: author.id } })).toBe(1);
    expect(await setEmailSubscription(db, { userId: "00000000-0000-4000-8000-000000000000", kind: "digest", subscribed: false, method: "page" })).toEqual({ changed: false });
  });

  it("giờ yên lặng: vắt qua nửa đêm, dời tới lúc hết giờ, bằng nhau = không có", () => {
    const q = { start_hour: 22, end_hour: 7 };
    const at = (iso: string) => new Date(iso);
    expect(inQuietHours(at("2026-12-02T16:30:00Z"), q)).toBe(true); // 23:30 VN
    expect(inQuietHours(at("2026-12-02T23:59:00Z"), q)).toBe(true); // 06:59 VN
    expect(inQuietHours(at("2026-12-03T00:00:00Z"), q)).toBe(false); // 07:00 VN
    expect(inQuietHours(at("2026-12-02T14:59:00Z"), q)).toBe(false); // 21:59 VN
    expect(nextAllowedTime(at("2026-12-02T16:30:00Z"), q).toISOString()).toBe("2026-12-03T00:00:00.000Z");
    expect(nextAllowedTime(at("2026-12-02T20:00:00Z"), q).toISOString()).toBe("2026-12-03T00:00:00.000Z"); // 03:00 VN
    expect(nextAllowedTime(NOW, q)).toBe(NOW);
    expect(inQuietHours(at("2026-12-02T16:30:00Z"), { start_hour: 5, end_hour: 5 })).toBe(false);
    expect(inQuietHours(at("2026-12-02T06:30:00Z"), { start_hour: 13, end_hour: 14 })).toBe(true); // 13:30 VN
  });
});

describe("cảm xúc → thông báo cho tác giả (D93)", () => {
  it("nhiều người cổ vũ bài lên mốc → MỘT thông báo chưa đọc, mỗi lượt một reaction_received cho tác giả", async () => {
    const post = await fx.post(db, { authorId: author.id, skillId: skill.id, kind: "level_up" });
    await reactToPost(db, { postId: post.id, userId: fan1.id, kind: "like", on: true, now: NOW });
    await reactToPost(db, { postId: post.id, userId: fan2.id, kind: "like", on: true, now: new Date(NOW.getTime() + MIN) });
    // Thả lại cùng cảm xúc và tự thả cho mình không tính.
    await reactToPost(db, { postId: post.id, userId: fan1.id, kind: "like", on: true, now: NOW });
    await reactToPost(db, { postId: post.id, userId: author.id, kind: "like", on: true, now: NOW });
    const notes = await db.notification.findMany({ where: { userId: author.id, kind: "post_reaction" } });
    expect(notes).toHaveLength(1);
    const ev = await db.event.findMany({ where: { name: "reaction_received" } });
    expect(ev).toHaveLength(2);
    expect(ev.every((e) => e.userId === author.id)).toBe(true);
    expect(ev[0]!.props).toEqual({ postKind: "level_up", reaction: "like" });
    // Đã đọc rồi mới có cảm xúc mới → thông báo mới.
    await markNotificationsRead(db, { userId: author.id });
    const fan3 = await fx.user(db);
    await reactToPost(db, { postId: post.id, userId: fan3.id, kind: "like", on: true, now: new Date(NOW.getTime() + HOUR) });
    expect(await db.notification.count({ where: { userId: author.id, kind: "post_reaction" } })).toBe(2);
  });

  it("admin.metrics: người mới nhận cảm xúc trong tuần đầu; sự kiện của người NHẬN không tính là hoạt động", async () => {
    const newbie = await db.user.create({ data: { handle: "nguoimoi1", displayName: "Mới", email: "moi1@test.skillverse.local", createdAt: new Date(NOW.getTime() - 9 * DAY) } });
    const quiet = await db.user.create({ data: { handle: "nguoimoi2", displayName: "Mới 2", email: "moi2@test.skillverse.local", createdAt: new Date(NOW.getTime() - 9 * DAY) } });
    const post = await fx.post(db, { authorId: newbie.id, skillId: skill.id, kind: "level_up" });
    await reactToPost(db, { postId: post.id, userId: fan1.id, kind: "like", on: true, now: new Date(NOW.getTime() - 8 * DAY) });
    // Tuần sau: chỉ nhận email / push — không phải "quay lại".
    await recordEvent(db, { name: "email_sent", userId: quiet.id, props: { kind: "activity" }, now: NOW });
    await recordEvent(db, { name: "email_sent", userId: newbie.id, props: { kind: "digest" }, now: NOW });
    await recordEvent(db, { name: "push_sent", userId: newbie.id, props: { kind: "tip_liked" }, now: NOW });
    await recordEvent(db, { name: "email_unsubscribe", userId: newbie.id, props: { kind: "digest", method: "one_click" }, now: NOW });
    const m = await getMetrics(db, { weeks: 2, now: NOW });
    const [prev, cur] = m.weeks;
    expect(prev!.firstWeekReaction).toEqual({ count: 1, rate: 0.5 });
    expect(prev!.retention.w1).toBe(0);
    expect(cur!.delivery).toEqual({
      emailSent: { activity: 1, digest: 1, total: 2 },
      emailUnsubscribes: { activity: 0, digest: 1, total: 1 },
      pushSent: 1,
    });
    expect(cur!.events.email_sent).toBe(2);
    expect(prev!.events.reaction_received).toBe(1);
  });
});

describe("email hoạt động (D90)", () => {
  it("gộp mọi việc của một người thành MỘT email; tối đa một email mỗi 24 giờ; không gửi lại việc cũ", async () => {
    const tipId = await tipBy(author.id, "Miết nếp bằng móng tay");
    const post = await fx.post(db, { authorId: author.id, skillId: skill.id, kind: "level_up" });
    const t0 = new Date(NOW.getTime() - HOUR);
    await setSaved(db, { userId: fan1.id, targetType: "post", targetId: tipId, saved: true, now: t0 });
    await reactToPost(db, { postId: tipId, userId: fan1.id, kind: "like", on: true, now: t0 });
    await reactToPost(db, { postId: tipId, userId: fan2.id, kind: "like", on: true, now: t0 });
    await commentOnPost(db, { postId: post.id, userId: fan1.id, body: "Tuyệt quá", now: t0 });
    await commentOnPost(db, { postId: post.id, userId: fan2.id, body: "Chúc mừng nhé", now: t0 });
    // Việc mới 5 phút trước: chưa đủ `activity_delay_minutes`, để dành cho email sau.
    const tip2 = await tipBy(author.id, "Chọn giấy mỏng");
    await setSaved(db, { userId: fan2.id, targetType: "post", targetId: tip2, saved: true, now: new Date(NOW.getTime() - 5 * MIN) });

    expect((await getReengagementDue(db, { now: NOW })).email).toBe(true);
    expect(await collectActivityEmails(db, { now: NOW })).toEqual({ queued: 1 });
    expect(await collectActivityEmails(db, { now: NOW })).toEqual({ queued: 0 });
    const o = outbox();
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: NOW })).toMatchObject({ sent: 1, skipped: 0 });
    expect(o.sent).toHaveLength(1);
    const mail = o.sent[0]!;
    expect(mail.to).toBe(author.email);
    expect(mail.subject).toBe("Bạn có 3 điều mới trên SkillVerse");
    expect(mail.text).toContain('Có người lưu mẹo "Miết nếp bằng móng tay" của bạn.');
    expect(mail.text).toContain('Có người thích mẹo "Miết nếp bằng móng tay" của bạn.');
    expect(mail.text).toContain("Có 2 bình luận mới trên bài của bạn.");
    expect(mail.text).not.toContain("Chọn giấy mỏng");
    expect(mail.text).toContain("https://app.test/skills/gap-giay?src=email_activity");
    expect(mail.html).toContain("src=email_activity");
    // Không ảnh theo dõi, không lộ tên người thả cảm xúc / nội dung bình luận.
    expect(mail.html).not.toMatch(/<img/i);
    expect(mail.text).not.toContain("Tuyệt quá");
    expect(mail.headers).toEqual({
      "List-Unsubscribe": `<${ctx.unsubscribeUrl(author.id, "activity")}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(await db.event.count({ where: { name: "email_sent", userId: author.id } })).toBe(1);
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: NOW })).toMatchObject({ sent: 0 });

    // 2 giờ sau: việc mới đã đủ chín nhưng còn trong 24 giờ kể từ email trước → chưa gửi.
    const later = new Date(NOW.getTime() + 2 * HOUR);
    expect(await collectActivityEmails(db, { now: later })).toEqual({ queued: 0 });
    // Sau 24 giờ: chỉ việc CHƯA nằm trong email trước.
    const next = new Date(NOW.getTime() + 24 * HOUR + MIN);
    expect(await collectActivityEmails(db, { now: next })).toEqual({ queued: 1 });
    await drainEmailOutbox(db, { send: o.send, ctx, now: next });
    expect(o.sent).toHaveLength(2);
    expect(o.sent[1]!.subject).toBe('Có người lưu mẹo "Chọn giấy mỏng" của bạn');
    expect(o.sent[1]!.text).not.toContain("Miết nếp");
    expect((await getReengagementDue(db, { now: next })).email).toBe(false);
  });

  it("video chưa đạt: email kèm mẹo của người duyệt; video được duyệt: link tới màn thành tích", async () => {
    const cat = await fx.category(db);
    const failed = await proofThroughLoop(db, { categoryId: cat.id, verdicts: ["fail", "fail"] });
    const passed = await proofThroughLoop(db, { categoryId: cat.id, verdicts: ["pass", "pass"] });
    const at = new Date("2026-11-11T09:00:00Z"); // helpers.NOW + 1 giờ
    expect(await collectActivityEmails(db, { now: at })).toEqual({ queued: 2 });
    const o = outbox();
    await drainEmailOutbox(db, { send: o.send, ctx, now: at });
    const toFailed = o.sent.find((m) => m.to.startsWith(failed.submitter.handle))!;
    expect(toFailed.text).toContain("chưa qua lần này");
    expect(toFailed.text).toContain('Mẹo từ người duyệt: "Quay gần hơn một chút"');
    expect(toFailed.text).toContain(`https://app.test/proofs/${failed.proofId}?src=email_activity`);
    const toPassed = o.sent.find((m) => m.to.startsWith(passed.submitter.handle))!;
    expect(toPassed.subject).toContain("đã được duyệt");
    expect(toPassed.text).toContain(`https://app.test/level-up/${passed.proofId}?src=email_activity`);
  });

  it("tôn trọng tùy chọn, bỏ địa chỉ seed, bỏ thông báo đã đọc; người dưới 16 tuổi vẫn nhận email hoạt động", async () => {
    const off = await fx.user(db);
    const demo = await db.user.create({ data: { handle: "demo1", displayName: "Demo", email: "demo1@demo.skillverse.local", ageBand: "18p" } });
    const reader = await fx.user(db);
    const kid = await fx.user(db, { ageBand: "u16" });
    const late = await fx.user(db);
    const t0 = new Date(NOW.getTime() - HOUR);
    for (const u of [off, demo, reader, kid, late]) {
      await db.notification.create({ data: { userId: u.id, kind: "proof_expired", refType: "proof", refId: null, createdAt: t0 } });
    }
    await updateNotificationPrefs(db, { userId: off.id, emailActivity: false, now: t0 });
    await markNotificationsRead(db, { userId: reader.id, now: t0 });
    expect(await collectActivityEmails(db, { now: NOW })).toEqual({ queued: 2 });
    // Hủy nhận SAU khi đã xếp hàng vẫn có hiệu lực lúc gửi.
    await setEmailSubscription(db, { userId: late.id, kind: "activity", subscribed: false, method: "one_click", now: NOW });
    const o = outbox();
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: NOW })).toMatchObject({ sent: 1, skipped: 1 });
    expect(o.sent.map((m) => m.to)).toEqual([kid.email]);
    expect((await db.emailOutbox.findFirstOrThrow({ where: { userId: late.id } })).error).toBe("unsubscribed");
  });

  it("thử lại khi SMTP lỗi (lùi dần), quá max_attempts → failed; trần email mỗi ngày", async () => {
    await db.notification.create({ data: { userId: author.id, kind: "proof_expired", createdAt: new Date(NOW.getTime() - HOUR) } });
    await collectActivityEmails(db, { now: NOW });
    const o = outbox();
    o.failTimes(1);
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: NOW })).toMatchObject({ sent: 0, retried: 1 });
    let row = await db.emailOutbox.findFirstOrThrow({ where: { userId: author.id } });
    expect(row).toMatchObject({ status: "pending", attempts: 1, error: "SMTP 451 thử lại sau" });
    expect(row.sendAfter.getTime()).toBe(NOW.getTime() + 60 * MIN);
    // Chưa tới hạn thử lại → không đụng tới.
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: new Date(NOW.getTime() + 30 * MIN) })).toMatchObject({ sent: 0, retried: 0 });
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: new Date(NOW.getTime() + 61 * MIN) })).toMatchObject({ sent: 1 });
    row = await db.emailOutbox.findFirstOrThrow({ where: { userId: author.id } });
    expect(row).toMatchObject({ status: "sent", attempts: 2, error: null });

    // Lỗi liên tục → failed sau max_attempts (3) lần.
    await db.notification.create({ data: { userId: fan1.id, kind: "proof_expired", createdAt: new Date(NOW.getTime() - HOUR) } });
    await collectActivityEmails(db, { now: NOW });
    o.failTimes(99);
    let at = NOW;
    const results = [];
    for (let i = 0; i < 3; i++) {
      results.push(await drainEmailOutbox(db, { send: o.send, ctx, now: at }));
      at = new Date(at.getTime() + 10 * HOUR);
    }
    expect(results.map((r) => [r.retried, r.failed])).toEqual([
      [1, 0],
      [1, 0],
      [0, 1],
    ]);
    expect((await db.emailOutbox.findFirstOrThrow({ where: { userId: fan1.id } })).status).toBe("failed");

    // Trần ngày: đã gửi đủ daily_cap trong 24 giờ → không gửi thêm.
    o.failTimes(0);
    await setConfig(db, "email_rules", { ...EMAIL, daily_cap: 1 });
    await db.notification.create({ data: { userId: fan2.id, kind: "proof_expired", createdAt: new Date(NOW.getTime() - HOUR) } });
    await collectActivityEmails(db, { now: NOW });
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: new Date(NOW.getTime() + 2 * HOUR) })).toMatchObject({ sent: 0, capped: true });
    expect((await db.emailOutbox.findFirstOrThrow({ where: { userId: fan2.id } })).status).toBe("pending");
  });
});

describe("bản tin tuần (D91)", () => {
  async function follow(userId: string, s: FxSkill = skill, at = new Date(SUNDAY.getTime() - 30 * DAY)) {
    await db.skillFollow.create({ data: { userId, skillId: s.id, createdAt: at } });
  }

  it("ngoài cửa sổ tối Chủ nhật thì không làm gì", async () => {
    await follow(author.id);
    await tipBy(fan1.id, "Mẹo mới", new Date(NOW.getTime() - DAY));
    expect(await collectWeeklyDigests(db, { now: NOW })).toMatchObject({ inWindow: false, queued: 0, skipped: 0 });
    expect(await collectWeeklyDigests(db, { now: new Date("2026-12-06T11:59:00Z") })).toMatchObject({ inWindow: false }); // CN 18:59
    expect(await collectWeeklyDigests(db, { now: new Date("2026-12-06T16:00:00Z") })).toMatchObject({ inWindow: false }); // CN 23:00
    expect(await db.emailOutbox.count()).toBe(0);
    expect((await getReengagementDue(db, { now: NOW })).email).toBe(false);
    expect((await getReengagementDue(db, { now: SUNDAY })).email).toBe(true);
  });

  it("nội dung theo kỹ năng đã chọn; idempotent theo tuần ISO; quy tắc bỏ qua", async () => {
    const reader = await fx.user(db, { handle: "docgia" });
    const lonely = await fx.user(db); // theo kỹ năng không có gì mới
    const active = await fx.user(db); // vừa hoạt động, không có mẹo mới hơn
    const activeFresh = await fx.user(db); // vừa hoạt động nhưng có mẹo mới sau đó
    const kid = await fx.user(db, { ageBand: "u16" });
    const off = await fx.user(db);
    const noSkill = await fx.user(db);
    const cat = await fx.category(db);
    const quietSkill = await fx.skill(db, { categoryId: cat.id, name: "Thư pháp" });
    for (const u of [reader, active, activeFresh, kid, off]) await follow(u.id);
    await follow(lonely.id, quietSkill);
    await fx.setUserSkillLevel(db, reader.id, skill.id, 1);
    await db.milestoneCheck.create({ data: { userId: reader.id, skillLevelId: skill.levels.get(2)!.levelId } });
    await updateNotificationPrefs(db, { userId: off.id, emailDigest: false });

    const tipA = await tipBy(fan1.id, "Miết nếp bằng móng tay", new Date(SUNDAY.getTime() - 3 * DAY));
    await tipBy(fan2.id, "Gấp trên mặt phẳng cứng", new Date(SUNDAY.getTime() - 2 * DAY));
    await tipBy(fan2.id, "Mẹo ít người lưu", new Date(SUNDAY.getTime() - 4 * DAY));
    await tipBy(fan1.id, "Mẹo tháng trước", new Date(SUNDAY.getTime() - 20 * DAY));
    await tipBy(reader.id, "Mẹo của chính tôi", new Date(SUNDAY.getTime() - DAY));
    await setSaved(db, { userId: fan2.id, targetType: "post", targetId: tipA, saved: true, now: new Date(SUNDAY.getTime() - 2 * DAY) });
    // Hai người mới bắt đầu trong tuần: một theo dõi, một tick mốc đầu.
    await follow(fan1.id, skill, new Date(SUNDAY.getTime() - DAY));
    await db.milestoneCheck.create({ data: { userId: fan2.id, skillLevelId: skill.levels.get(1)!.levelId, createdAt: new Date(SUNDAY.getTime() - DAY) } });
    // Hoạt động gần đây: `active` sau mọi mẹo; `activeFresh` trước mẹo mới nhất. Email đã nhận không tính là hoạt động.
    await recordEvent(db, { name: "skill_view", userId: active.id, now: new Date(SUNDAY.getTime() - 3 * HOUR) });
    await recordEvent(db, { name: "skill_view", userId: activeFresh.id, now: new Date(SUNDAY.getTime() - 47 * HOUR) });
    await tipBy(fan1.id, "Mẹo vừa đăng", new Date(SUNDAY.getTime() - 5 * HOUR));
    await recordEvent(db, { name: "email_sent", userId: reader.id, props: { kind: "activity" }, now: new Date(SUNDAY.getTime() - HOUR) });

    const r = await collectWeeklyDigests(db, { now: SUNDAY });
    expect(r).toMatchObject({ inWindow: true, week: "2026-W49", remaining: false });
    const rows = await db.emailOutbox.findMany({ where: { kind: "digest" } });
    const of = (id: string) => rows.find((x) => x.userId === id);
    expect(of(reader.id)).toMatchObject({ status: "pending", dedupeKey: `digest:${reader.id}:2026-W49` });
    expect(of(activeFresh.id)).toMatchObject({ status: "pending" });
    expect(of(lonely.id)).toMatchObject({ status: "skipped", error: "no_content" });
    expect(of(active.id)).toMatchObject({ status: "skipped", error: "active_nothing_new" });
    // Không bao giờ có hàng cho: dưới 16 tuổi, đã tắt bản tin, chưa chọn kỹ năng.
    expect(of(kid.id)).toBeUndefined();
    expect(of(off.id)).toBeUndefined();
    expect(of(noSkill.id)).toBeUndefined();
    // fan1 vừa theo kỹ năng nhưng chính bạn ấy vừa đăng mẹo (đang hoạt động, không có gì mới hơn) → bỏ qua.
    expect(of(fan1.id)).toMatchObject({ status: "skipped", error: "active_nothing_new" });
    expect(r.queued).toBe(2);
    expect(r.skipped).toBe(3);

    // Chạy lại trong cùng tuần (lượt cron kế tiếp, kể cả sau khi có thêm nội dung) → không thêm gì.
    await tipBy(fan2.id, "Mẹo đăng muộn", new Date(SUNDAY.getTime() + 10 * MIN));
    expect(await collectWeeklyDigests(db, { now: new Date(SUNDAY.getTime() + HOUR) })).toMatchObject({ queued: 0, skipped: 0 });
    expect(await db.emailOutbox.count({ where: { kind: "digest" } })).toBe(rows.length);

    const o = outbox();
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: SUNDAY })).toMatchObject({ sent: 2 });
    const mail = o.sent.find((m) => m.to === reader.email)!;
    expect(mail.subject).toBe("Tuần này ở Gấp giấy: 2 mẹo mới đáng thử");
    // Mẹo nhiều lượt lưu đứng trước; không có mẹo của chính mình, mẹo cũ hơn 7 ngày.
    expect(mail.text).toContain("- Mẹo: Miết nếp bằng móng tay (1 lượt lưu)");
    expect(mail.text).not.toContain("Mẹo của chính tôi");
    expect(mail.text).not.toContain("Mẹo tháng trước");
    expect(mail.text).toContain("- 2 người mới bắt đầu tuần này");
    expect(mail.text).toContain("- Mốc tiếp theo của bạn: Cấp 3");
    expect(mail.text).toContain("https://app.test/skills/gap-giay?src=email_digest");
    expect(mail.headers["List-Unsubscribe"]).toBe(`<${ctx.unsubscribeUrl(reader.id, "digest")}>`);
    expect(mail.html).not.toMatch(/<img/i);

    // Tuần sau: lại được xét.
    const nextSunday = new Date(SUNDAY.getTime() + 7 * DAY);
    expect(await collectWeeklyDigests(db, { now: nextSunday })).toMatchObject({ week: "2026-W50" });
    expect(await db.emailOutbox.count({ where: { dedupeKey: `digest:${reader.id}:2026-W50` } })).toBe(1);
  });

  it("chia lô theo digest.batch; bản tin để quá hạn thì bỏ, không gửi muộn", async () => {
    await setConfig(db, "email_rules", { ...EMAIL, digest: { ...EMAIL.digest, batch: 1 } });
    const a = await fx.user(db);
    const b = await fx.user(db);
    await follow(a.id);
    await follow(b.id);
    await tipBy(fan1.id, "Mẹo trong tuần", new Date(SUNDAY.getTime() - DAY));
    expect(await collectWeeklyDigests(db, { now: SUNDAY })).toMatchObject({ queued: 1, remaining: true });
    expect(await collectWeeklyDigests(db, { now: SUNDAY })).toMatchObject({ queued: 1, remaining: false });
    expect(await collectWeeklyDigests(db, { now: SUNDAY })).toMatchObject({ queued: 0 });
    const o = outbox();
    const tuesday = new Date(SUNDAY.getTime() + 37 * HOUR);
    expect(await drainEmailOutbox(db, { send: o.send, ctx, now: tuesday })).toMatchObject({ sent: 0, skipped: 2 });
    expect(o.sent).toHaveLength(0);
  });
});

describe("web push (D92)", () => {
  it("vòng đời đăng ký: chặn máy chủ lạ, cùng endpoint chuyển người dùng, giữ max_devices, hủy", async () => {
    for (const endpoint of ["https://evil.example/push", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.example/x", "khong-phai-url"]) {
      await expect(subscribePush(db, { userId: author.id, endpoint, p256dh: "p", auth: "a" })).rejects.toBeInstanceOf(DomainError);
    }
    expect(await sub(author.id, "may-1")).toEqual({ ok: true, devices: 1 });
    expect(await sub(author.id, "may-1")).toEqual({ ok: true, devices: 1 });
    expect(await subscribePush(db, { userId: author.id, endpoint: "https://web.push.apple.com/abc", p256dh: "p", auth: "a", now: new Date(NOW.getTime() + MIN) })).toEqual({ ok: true, devices: 2 });
    // Thiết bị thứ ba → bỏ thiết bị cũ nhất (max_devices = 2).
    expect(await sub(author.id, "may-3", new Date(NOW.getTime() + 2 * MIN))).toEqual({ ok: true, devices: 2 });
    expect((await db.pushSubscription.findMany({ where: { userId: author.id } })).map((s) => s.endpoint).sort()).toEqual([ep("may-3"), "https://web.push.apple.com/abc"].sort());
    // Người khác đăng nhập trên cùng trình duyệt → endpoint chuyển sang họ.
    await sub(fan1.id, "may-3");
    expect(await db.pushSubscription.count({ where: { userId: author.id } })).toBe(1);
    expect(await unsubscribePush(db, { userId: author.id, endpoint: ep("may-3") })).toEqual({ removed: 0 });
    expect(await unsubscribePush(db, { userId: fan1.id, endpoint: ep("may-3") })).toEqual({ removed: 1 });
  });

  it("thông báo mới → một lần đẩy tới mọi thiết bị; thông báo gộp không đẩy lại; ghi push_sent", async () => {
    await sub(author.id, "dt");
    await sub(author.id, "laptop");
    const tipId = await tipBy(author.id, "Mẹo hay");
    await reactToPost(db, { postId: tipId, userId: fan1.id, kind: "like", on: true, now: NOW });
    const p = pusher();
    expect((await getReengagementDue(db, { now: NOW })).push).toBe(true);
    expect(await collectPushFromNotifications(db, { now: NOW })).toEqual({ enqueued: 1 });
    expect(await collectPushFromNotifications(db, { now: NOW })).toEqual({ enqueued: 0 });
    expect(await flushPushOutbox(db, { send: p.send, now: NOW })).toMatchObject({ sent: 1, skipped: 0 });
    expect(p.calls).toHaveLength(2);
    expect(p.calls[0]!.payload).toEqual({
      title: "Mẹo của bạn được thích",
      body: "Có người vừa thích mẹo bạn chia sẻ.",
      url: "/notifications?src=push",
      tag: `tip_liked:${tipId}`,
    });
    // Người thứ hai thích cùng mẹo: thông báo gộp chỉ đổi thời điểm → KHÔNG đẩy thêm.
    await reactToPost(db, { postId: tipId, userId: fan2.id, kind: "like", on: true, now: new Date(NOW.getTime() + MIN) });
    expect(await collectPushFromNotifications(db, { now: new Date(NOW.getTime() + 2 * MIN) })).toEqual({ enqueued: 0 });
    expect((await getReengagementDue(db, { now: new Date(NOW.getTime() + 2 * MIN) })).push).toBe(false);
    const ev = await db.event.findMany({ where: { name: "push_sent" } });
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ userId: author.id, props: { kind: "tip_liked", devices: 2 } });
    expect((await db.pushSubscription.findMany({ where: { userId: author.id } })).every((s) => s.lastOkAt !== null)).toBe(true);
  });

  it("không đẩy cho: loại ngoài push_rules.kinds, người không có thiết bị, người tắt push, thông báo đã đọc", async () => {
    await sub(author.id, "dt");
    await sub(fan2.id, "dt-2");
    await updateNotificationPrefs(db, { userId: fan2.id, pushEnabled: false });
    await db.notification.createMany({
      data: [
        { userId: author.id, kind: "new_follower", createdAt: NOW },
        { userId: fan1.id, kind: "post_comment", createdAt: NOW },
        { userId: fan2.id, kind: "post_comment", createdAt: NOW },
        { userId: author.id, kind: "post_comment", createdAt: NOW },
        { userId: author.id, kind: "message", createdAt: new Date(NOW.getTime() - 4 * HOUR) }, // ngoài scan_minutes
      ],
    });
    expect(await collectPushFromNotifications(db, { now: NOW })).toEqual({ enqueued: 1 });
    // Mở ứng dụng đọc trước khi kịp đẩy → bỏ.
    await markNotificationsRead(db, { userId: author.id, now: NOW });
    const p = pusher();
    expect(await flushPushOutbox(db, { send: p.send, now: NOW })).toMatchObject({ sent: 0, skipped: 1 });
    expect(p.calls).toHaveLength(0);
    expect((await db.pushOutbox.findFirstOrThrow()).error).toBe("already_read");
  });

  it("404 / 410 → xóa đăng ký; lỗi tạm thời → thử lại rồi failed", async () => {
    await sub(author.id, "song");
    await sub(author.id, "chet");
    const p = pusher();
    p.status.set(ep("chet"), 410);
    await db.notification.create({ data: { userId: author.id, kind: "post_comment", createdAt: NOW } });
    await collectPushFromNotifications(db, { now: NOW });
    expect(await flushPushOutbox(db, { send: p.send, now: NOW })).toMatchObject({ sent: 1, removedDevices: 1 });
    expect((await db.pushSubscription.findMany({ where: { userId: author.id } })).map((s) => s.endpoint)).toEqual([ep("song")]);

    // Thiết bị duy nhất còn lại trả 500 hai lần (max_attempts = 2).
    p.status.set(ep("song"), 500);
    const t1 = new Date(NOW.getTime() + MIN);
    await db.notification.create({ data: { userId: author.id, kind: "message", createdAt: t1 } });
    await collectPushFromNotifications(db, { now: t1 });
    expect(await flushPushOutbox(db, { send: p.send, now: t1 })).toMatchObject({ sent: 0, retried: 1 });
    // Đang giữ chỗ tới hạn thử lại (retry_minutes = 10).
    expect(await flushPushOutbox(db, { send: p.send, now: new Date(t1.getTime() + 5 * MIN) })).toMatchObject({ retried: 0, failed: 0 });
    expect(await flushPushOutbox(db, { send: p.send, now: new Date(t1.getTime() + 11 * MIN) })).toMatchObject({ failed: 1 });
    expect(await db.pushOutbox.findFirstOrThrow({ where: { kind: "message" } })).toMatchObject({ status: "failed", error: "HTTP 500", attempts: 2 });
    expect(await db.pushSubscription.count({ where: { userId: author.id } })).toBe(1);

    // Mọi thiết bị đều đã chết → bỏ qua, không thử lại.
    p.status.set(ep("song"), 404);
    const t2 = new Date(t1.getTime() + HOUR);
    await db.notification.create({ data: { userId: author.id, kind: "proof_passed", createdAt: t2 } });
    await collectPushFromNotifications(db, { now: t2 });
    expect(await flushPushOutbox(db, { send: p.send, now: t2 })).toMatchObject({ skipped: 1, removedDevices: 1 });
    expect(await db.pushSubscription.count({ where: { userId: author.id } })).toBe(0);
  });

  it("giờ yên lặng: dời sang sáng (mặc định 22:00–07:00 giờ Việt Nam hoặc giờ riêng của người dùng)", async () => {
    await sub(author.id, "dt");
    await sub(fan1.id, "dt-fan");
    // fan1 tự đặt 20:00–09:00.
    await updateNotificationPrefs(db, { userId: fan1.id, quietHours: { startHour: 20, endHour: 9 } });
    const night = new Date("2026-12-02T16:30:00Z"); // 23:30 VN
    await db.notification.create({ data: { userId: author.id, kind: "post_comment", createdAt: night } });
    await db.notification.create({ data: { userId: fan1.id, kind: "post_comment", createdAt: night } });
    await collectPushFromNotifications(db, { now: night });
    const rows = await db.pushOutbox.findMany();
    expect(rows.find((r) => r.userId === author.id)!.sendAfter.toISOString()).toBe("2026-12-03T00:00:00.000Z"); // 07:00 VN
    expect(rows.find((r) => r.userId === fan1.id)!.sendAfter.toISOString()).toBe("2026-12-03T02:00:00.000Z"); // 09:00 VN
    const p = pusher();
    expect(await flushPushOutbox(db, { send: p.send, now: night })).toMatchObject({ sent: 0 });
    expect(await flushPushOutbox(db, { send: p.send, now: new Date("2026-12-02T23:30:00Z") })).toMatchObject({ sent: 0 });
    expect(await flushPushOutbox(db, { send: p.send, now: new Date("2026-12-03T00:01:00Z") })).toMatchObject({ sent: 1, deferred: 0 });
    expect(p.calls.map((c) => c.target.endpoint)).toEqual([ep("dt")]);
    expect(await flushPushOutbox(db, { send: p.send, now: new Date("2026-12-03T02:01:00Z") })).toMatchObject({ sent: 1 });

    // Người dùng nới giờ yên lặng SAU khi đã xếp hàng → lúc gửi vẫn tôn trọng giờ mới, không tính là một lần thử.
    const day = new Date("2026-12-03T05:00:00Z"); // 12:00 VN
    await db.notification.create({ data: { userId: author.id, kind: "message", createdAt: day } });
    await collectPushFromNotifications(db, { now: day });
    await updateNotificationPrefs(db, { userId: author.id, quietHours: { startHour: 11, endHour: 14 } });
    expect(await flushPushOutbox(db, { send: p.send, now: day })).toMatchObject({ sent: 0, deferred: 1 });
    const deferred = await db.pushOutbox.findFirstOrThrow({ where: { kind: "message" } });
    expect(deferred).toMatchObject({ status: "pending", attempts: 0 });
    expect(deferred.sendAfter.toISOString()).toBe("2026-12-03T07:00:00.000Z"); // 14:00 VN
  });

  it("trần max_per_day, gộp cùng tag, bỏ tin quá cũ", async () => {
    await setConfig(db, "push_rules", { ...PUSH, max_per_day: 2 });
    await sub(author.id, "dt");
    const p = pusher();
    // enqueuePush cho module khác (nhắc chuỗi tuần): cùng tag đang chờ → chỉ gửi bản mới nhất.
    expect(await enqueuePush(db, author.id, { title: "Cũ", body: "b", url: "/home", tag: "streak" }, { now: NOW })).toEqual({ enqueued: true });
    expect(await enqueuePush(db, author.id, { title: "Mới", body: "b", url: "https://evil.example/x", tag: "streak" }, { now: new Date(NOW.getTime() + MIN) })).toEqual({ enqueued: true });
    expect(await flushPushOutbox(db, { send: p.send, now: new Date(NOW.getTime() + 2 * MIN) })).toMatchObject({ sent: 1, skipped: 1 });
    // URL khác origin bị thay bằng "/".
    expect(p.calls.map((c) => [c.payload.title, c.payload.url])).toEqual([["Mới", "/"]]);
    // dedupeKey chặn xếp trùng; không có thiết bị / tắt push → không xếp.
    expect(await enqueuePush(db, author.id, { title: "A", body: "b", url: "/", tag: "t1" }, { dedupeKey: "streak:w49", now: NOW })).toEqual({ enqueued: true });
    expect(await enqueuePush(db, author.id, { title: "A", body: "b", url: "/", tag: "t1" }, { dedupeKey: "streak:w49", now: NOW })).toEqual({ enqueued: false });
    expect(await enqueuePush(db, fan1.id, { title: "A", body: "b", url: "/", tag: "t" }, { now: NOW })).toEqual({ enqueued: false });
    await enqueuePush(db, author.id, { title: "B", body: "b", url: "/", tag: "t2" }, { now: NOW });
    // Đã gửi 1, trần 2 → chỉ thêm một lần đẩy nữa trong 24 giờ.
    expect(await flushPushOutbox(db, { send: p.send, now: new Date(NOW.getTime() + 3 * MIN) })).toMatchObject({ sent: 1, skipped: 1 });
    expect(await db.pushOutbox.count({ where: { error: "capped" } })).toBe(1);
    // Sang ngày hôm sau: tin xếp từ hơn expire_hours trước bị bỏ.
    await db.pushOutbox.create({ data: { userId: author.id, dedupeKey: "old", kind: "custom", tag: "old", payload: { title: "x", body: "y", url: "/", tag: "old" }, sendAfter: NOW, createdAt: new Date(NOW.getTime() - 30 * HOUR) } });
    expect(await flushPushOutbox(db, { send: p.send, now: new Date(NOW.getTime() + 4 * MIN) })).toMatchObject({ sent: 0, skipped: 1 });
    expect((await db.pushOutbox.findUniqueOrThrow({ where: { dedupeKey: "old" } })).error).toBe("stale");
    await updateNotificationPrefs(db, { userId: author.id, pushEnabled: false });
    expect(await enqueuePush(db, author.id, { title: "A", body: "b", url: "/", tag: "t9" }, { now: NOW })).toEqual({ enqueued: false });
  });

  it("push.test: gửi ngay cả trong giờ yên lặng, có giới hạn tần suất", async () => {
    const p = pusher();
    const night = new Date("2026-12-02T16:30:00Z");
    expect(await sendTestPush(db, { userId: author.id, send: p.send, now: night })).toEqual({ devices: 0, sent: 0, removedDevices: 0 });
    await sub(author.id, "dt");
    expect(await sendTestPush(db, { userId: author.id, send: p.send, now: night })).toEqual({ devices: 1, sent: 1, removedDevices: 0 });
    expect(p.calls[0]!.payload.tag).toBe("test");
    await expect(sendTestPush(db, { userId: author.id, send: p.send, now: night })).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", reason: "RATE_LIMITED" });
  });
});
