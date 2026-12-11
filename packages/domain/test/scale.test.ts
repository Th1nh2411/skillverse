/**
 * Giai đoạn 4 (D108–D115) — cờ tính năng, tổ đội 2–5 người, xác thực số điện thoại.
 * Điều quan trọng nhất: CỜ TẮT = không đổi hành vi nào.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  archiveSquad,
  assertCanPost,
  checkMilestone,
  cleanupTransient,
  collectActivityEmails,
  collectWeeklyDigests,
  completeSquadWeeks,
  createTextPost,
  createSquad,
  createTip,
  decryptPhone,
  derivePhoneKeys,
  DomainError,
  drainEmailOutbox,
  encryptPhone,
  getCronDue,
  getPhoneStatus,
  getSquad,
  getSquadInvitePreview,
  getStoredFeatures,
  hashPhone,
  hashPhoneCode,
  joinSquad,
  leaveSquad,
  listMySquads,
  listNotifications,
  recordWeeklyAction,
  renameSquad,
  rotateSquadInvite,
  sendSquadCheer,
  setFeature,
  squadWeeklyGoal,
  startPhoneVerification,
  submitProof,
  verifyPhoneCode,
  type EmailRules,
  type PhoneRules,
  type SmsProvider,
  type SquadRules,
} from "../src";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "../src/testing";
import { hash } from "./helpers";

const db = getTestDb();
/** Thứ Tư 11/11/2026, 15:00 giờ Việt Nam. */
const NOW = new Date("2026-11-11T08:00:00Z");
const WEEK = "2026-11-09";
const KEYS = derivePhoneKeys("test-only-phone-secret-0123456789");

const SQUAD: SquadRules = {
  max_members: 5,
  min_members: 2,
  max_squads_per_user: 3,
  nudge_per_member_per_day: 1,
  cheer_per_member_per_day: 3,
  activity_days: 14,
  activity_limit: 30,
};
const PHONE: PhoneRules = {
  code_ttl_minutes: 5,
  max_attempts: 5,
  resend_seconds: 60,
  start_per_user_per_hour: 3,
  start_per_user_per_day: 6,
  start_per_phone_per_day: 4,
  start_per_ip_per_hour: 10,
  verify_per_user_per_10min: 15,
};

let editor: { id: string };
let skill: FxSkill;
let other: FxSkill;
let categoryId: string;

const flags = (v: { groups?: boolean; phone_verification?: boolean }) =>
  setConfig(db, "features", { groups: false, phone_verification: false, ...v });

async function expectReason(p: Promise<unknown>, code: DomainError["code"], reason: DomainError["reason"] = null) {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code && e.reason === reason);
}

function fakeSms() {
  const sent: { to: string; text: string; code?: string }[] = [];
  const sms: SmsProvider = {
    name: "fake",
    async send(to, text, meta) {
      sent.push({ to, text, code: meta?.code });
    },
  };
  return { sms, sent };
}

beforeAll(async () => {
  await setConfig(db, "squad_rules", SQUAD);
  await setConfig(db, "phone_rules", PHONE);
});

beforeEach(async () => {
  await resetDb(db);
  await flags({});
  const cat = await fx.category(db);
  categoryId = cat.id;
  skill = await fx.skill(db, { categoryId, slug: "that-nut-day", name: "Thắt nút dây" });
  other = await fx.skill(db, { categoryId, slug: "gap-giay", name: "Gấp giấy" });
  editor = await fx.user(db, { handle: "bientap", isEditor: true });
});

afterAll(async () => {
  await flags({});
  await closeTestDb();
});

describe("cờ tính năng (D108)", () => {
  it("mặc định tắt hết; chỉ biên tập viên bật / tắt; đổi một cờ không đụng cờ kia", async () => {
    await db.appConfig.deleteMany({ where: { key: "features" } });
    // DB chưa có dòng cấu hình cũng coi như tắt (không ném lỗi).
    expect(await getStoredFeatures(db)).toEqual({ groups: false, phone_verification: false });
    const user = await fx.user(db);
    await expectReason(setFeature(db, { editorId: user.id, key: "groups", value: true }), "FORBIDDEN");
    expect(await setFeature(db, { editorId: editor.id, key: "groups", value: true })).toEqual({ groups: true, phone_verification: false });
    expect(await setFeature(db, { editorId: editor.id, key: "phone_verification", value: true })).toEqual({ groups: true, phone_verification: true });
    expect(await setFeature(db, { editorId: editor.id, key: "groups", value: false })).toEqual({ groups: false, phone_verification: true });
  });

  it("cờ tắt: tổ đội + xác thực số báo FEATURE_DISABLED, đăng bài vẫn như cũ, cron không có việc", async () => {
    const u = await fx.user(db);
    const { sms, sent } = fakeSms();
    await expectReason(createSquad(db, { userId: u.id, skillId: skill.id, name: "Tổ nút dây" }), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    await expectReason(listMySquads(db, { userId: u.id }), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    await expectReason(joinSquad(db, { userId: u.id, inviteCode: "x".repeat(24) }), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    await expectReason(
      startPhoneVerification(db, { userId: u.id, phone: "0912345678", keys: KEYS, sms }),
      "PRECONDITION_FAILED",
      "FEATURE_DISABLED",
    );
    await expectReason(verifyPhoneCode(db, { userId: u.id, code: "123456", keys: KEYS }), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    expect(sent).toHaveLength(0);
    expect(await getPhoneStatus(db, { userId: u.id, keys: KEYS })).toEqual({
      required: false,
      verified: false,
      verifiedAt: null,
      maskedPhone: null,
      pending: null,
    });
    // Người chưa xác thực số vẫn đăng bài, đăng mẹo, nộp bằng chứng bình thường.
    await expect(assertCanPost(db, u.id, NOW)).resolves.toBeUndefined();
    await expect(createTextPost(db, { userId: u.id, body: "Hôm nay tập nút thòng lọng", now: NOW })).resolves.toBeTruthy();
    await expect(
      createTip(db, { userId: u.id, skillId: skill.id, title: "Giữ dây căng", body: "Giữ dây căng khi siết nút để nút không bị lỏng.", now: NOW }),
    ).resolves.toBeTruthy();
    await expect(
      submitProof(db, { userId: u.id, skillId: skill.id, targetLevel: 1, mediaUrl: "proofs/a.mp4", mediaHash: hash(), safetyAck: true, now: NOW, rng: () => 0.4 }),
    ).resolves.toBeTruthy();
    expect((await getCronDue(db, { now: NOW })).squadWeekDone).toBe(false);
    expect(await completeSquadWeeks(db, { now: NOW })).toEqual({ enabled: false, squads: 0, notified: 0 });
  });
});

describe("tổ đội (D109)", () => {
  beforeEach(async () => {
    await flags({ groups: true });
  });

  it("squadWeeklyGoal: cần đủ min_members mới có mục tiêu chung", () => {
    expect(squadWeeklyGoal({ weekStart: WEEK, practicedFlags: [true], minMembers: 2 })).toEqual({
      weekStart: WEEK,
      practiced: 1,
      total: 1,
      active: false,
      complete: false,
    });
    expect(squadWeeklyGoal({ weekStart: WEEK, practicedFlags: [true, false, true], minMembers: 2 })).toMatchObject({ practiced: 2, total: 3, active: true, complete: false });
    expect(squadWeeklyGoal({ weekStart: WEEK, practicedFlags: [true, true], minMembers: 2 })).toMatchObject({ active: true, complete: true });
  });

  it("tạo, xem trước lời mời, vào, đọc; người ngoài không thấy; tên xấu bị chặn", async () => {
    const a = await fx.user(db, { handle: "an_a", displayName: "An" });
    const b = await fx.user(db, { handle: "binh_b", displayName: "Bình" });
    const outsider = await fx.user(db);
    await expectReason(createSquad(db, { userId: a.id, skillId: skill.id, name: "xem http://x.vn" }), "BAD_REQUEST");
    await expectReason(createSquad(db, { userId: a.id, skillId: skill.id, name: "a".repeat(31) }), "BAD_REQUEST");
    const { id, inviteCode } = await createSquad(db, { userId: a.id, skillId: skill.id, name: "  Tổ   nút dây ", now: NOW });
    expect(inviteCode).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(await db.event.count({ where: { name: "squad_create", userId: a.id } })).toBe(1);

    const preview = await getSquadInvitePreview(db, { userId: b.id, inviteCode });
    expect(preview).toMatchObject({ id, name: "Tổ nút dây", memberCount: 1, maxMembers: 5, full: false, alreadyMember: false });
    expect(preview.members).toEqual([{ handle: "an_a", displayName: "An", avatarUrl: null, isFounding: false }]);
    await expectReason(getSquadInvitePreview(db, { userId: b.id, inviteCode: "khong-co-ma-nay-dau-nhe" }), "NOT_FOUND", "SQUAD_INVITE_INVALID");

    expect(await joinSquad(db, { userId: b.id, inviteCode, now: new Date(NOW.getTime() + 1000) })).toEqual({ squadId: id, alreadyMember: false });
    expect(await joinSquad(db, { userId: b.id, inviteCode, now: NOW })).toEqual({ squadId: id, alreadyMember: true });
    expect(await db.event.count({ where: { name: "squad_join" } })).toBe(1);

    await expectReason(getSquad(db, { userId: outsider.id, squadId: id, now: NOW }), "NOT_FOUND");
    const mine = await listMySquads(db, { userId: b.id, now: NOW });
    expect(mine).toMatchObject({ maxSquads: 3, canJoinMore: true });
    expect(mine.items).toEqual([
      {
        id,
        name: "Tổ nút dây",
        skill: { id: skill.id, slug: "that-nut-day", name: "Thắt nút dây" },
        role: "member",
        memberCount: 2,
        maxMembers: 5,
        weeklyGoal: { weekStart: WEEK, practiced: 0, total: 2, active: true, complete: false },
        members: [
          { handle: "an_a", displayName: "An", avatarUrl: null, isFounding: false, role: "owner", isMe: false, companion: null, practicedThisWeek: false },
          { handle: "binh_b", displayName: "Bình", avatarUrl: null, isFounding: false, role: "member", isMe: true, companion: null, practicedThisWeek: false },
        ],
      },
    ]);
  });

  it("giới hạn: một tổ mỗi kỹ năng, tối đa 3 tổ, tổ đủ 5 người", async () => {
    const a = await fx.user(db);
    const first = await createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ một" });
    await expectReason(createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ hai" }), "CONFLICT", "SQUAD_SKILL_TAKEN");
    // Người khác lập tổ cùng kỹ năng → a không vào được tổ thứ hai của cùng kỹ năng.
    const rival = await fx.user(db);
    const rivalSquad = await createSquad(db, { userId: rival.id, skillId: skill.id, name: "Tổ bạn" });
    await expectReason(joinSquad(db, { userId: a.id, inviteCode: rivalSquad.inviteCode }), "CONFLICT", "SQUAD_SKILL_TAKEN");

    await createSquad(db, { userId: a.id, skillId: other.id, name: "Tổ giấy" });
    const third = await fx.skill(db, { categoryId });
    const fourth = await fx.skill(db, { categoryId });
    await createSquad(db, { userId: a.id, skillId: third.id, name: "Tổ ba" });
    await expectReason(createSquad(db, { userId: a.id, skillId: fourth.id, name: "Tổ bốn" }), "CONFLICT", "SQUAD_LIMIT");
    expect((await listMySquads(db, { userId: a.id })).canJoinMore).toBe(false);

    // Hai lần tạo song song cho cùng một kỹ năng: chỉ một lần thành công.
    const racer = await fx.user(db);
    const race = await Promise.allSettled([
      createSquad(db, { userId: racer.id, skillId: fourth.id, name: "Đua một" }),
      createSquad(db, { userId: racer.id, skillId: fourth.id, name: "Đua hai" }),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);

    for (let i = 0; i < 4; i++) await joinSquad(db, { userId: (await fx.user(db)).id, inviteCode: first.inviteCode });
    await expectReason(joinSquad(db, { userId: (await fx.user(db)).id, inviteCode: first.inviteCode }), "CONFLICT", "SQUAD_FULL");
    expect((await getSquadInvitePreview(db, { userId: rival.id, inviteCode: first.inviteCode })).full).toBe(true);
  });

  it("tuổi và xử phạt: dưới 16 / chưa khai tuổi / bị cấm đăng không tạo, không vào được", async () => {
    const owner = await fx.user(db);
    const { inviteCode } = await createSquad(db, { userId: owner.id, skillId: skill.id, name: "Tổ nút dây" });
    const kid = await fx.user(db, { ageBand: "u16" });
    const unknown = await fx.user(db, { ageBand: null });
    const muted = await fx.user(db);
    await db.sanction.create({ data: { userId: muted.id, kind: "post_ban", reason: "spam", createdBy: editor.id, startsAt: new Date(NOW.getTime() - 1000) } });
    await expectReason(createSquad(db, { userId: kid.id, skillId: other.id, name: "Tổ nhí" }), "FORBIDDEN", "AGE_RESTRICTED");
    await expectReason(joinSquad(db, { userId: kid.id, inviteCode }), "FORBIDDEN", "AGE_RESTRICTED");
    await expectReason(createSquad(db, { userId: unknown.id, skillId: other.id, name: "Tổ ẩn" }), "FORBIDDEN", "AGE_REQUIRED");
    await expectReason(joinSquad(db, { userId: unknown.id, inviteCode }), "FORBIDDEN", "AGE_REQUIRED");
    await expectReason(joinSquad(db, { userId: muted.id, inviteCode, now: NOW }), "FORBIDDEN");
    await expectReason(createSquad(db, { userId: muted.id, skillId: other.id, name: "Tổ im", now: NOW }), "FORBIDDEN");
  });

  it("mã mời: đổi mã thì mã cũ hết hiệu lực; chỉ chủ tổ đổi mã / đổi tên / lưu trữ", async () => {
    const a = await fx.user(db);
    const b = await fx.user(db);
    const c = await fx.user(db);
    const { id, inviteCode } = await createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ nút dây" });
    await joinSquad(db, { userId: b.id, inviteCode });
    await expectReason(rotateSquadInvite(db, { userId: b.id, squadId: id }), "FORBIDDEN");
    await expectReason(renameSquad(db, { userId: b.id, squadId: id, name: "Tên mới" }), "FORBIDDEN");
    await expectReason(archiveSquad(db, { userId: b.id, squadId: id }), "FORBIDDEN");
    await expectReason(rotateSquadInvite(db, { userId: c.id, squadId: id }), "NOT_FOUND");

    const rotated = await rotateSquadInvite(db, { userId: a.id, squadId: id });
    expect(rotated.inviteCode).not.toBe(inviteCode);
    await expectReason(joinSquad(db, { userId: c.id, inviteCode }), "NOT_FOUND", "SQUAD_INVITE_INVALID");
    expect((await joinSquad(db, { userId: c.id, inviteCode: rotated.inviteCode })).alreadyMember).toBe(false);
    expect(await renameSquad(db, { userId: a.id, squadId: id, name: "Tổ dây thừng" })).toEqual({ id, name: "Tổ dây thừng" });

    expect(await archiveSquad(db, { userId: a.id, squadId: id, now: NOW })).toEqual({ archived: true });
    await expectReason(getSquad(db, { userId: a.id, squadId: id }), "NOT_FOUND");
    await expectReason(joinSquad(db, { userId: (await fx.user(db)).id, inviteCode: rotated.inviteCode }), "NOT_FOUND", "SQUAD_INVITE_INVALID");
    // Tổ đã lưu trữ trả lại chỗ: a lập tổ mới cho cùng kỹ năng được.
    expect((await listMySquads(db, { userId: a.id })).items).toEqual([]);
    await expect(createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ mới" })).resolves.toBeTruthy();
  });

  it("rời tổ: chủ tổ rời → người vào sớm nhất lên làm chủ; người cuối rời → tổ tự lưu trữ; vào lại được", async () => {
    const a = await fx.user(db);
    const b = await fx.user(db);
    const c = await fx.user(db);
    const { id, inviteCode } = await createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ nút dây", now: NOW });
    await joinSquad(db, { userId: b.id, inviteCode, now: new Date(NOW.getTime() + 1000) });
    await joinSquad(db, { userId: c.id, inviteCode, now: new Date(NOW.getTime() + 2000) });

    expect(await leaveSquad(db, { userId: c.id, squadId: id, now: NOW })).toEqual({ left: true, ownerTransferred: false, archived: false });
    await expectReason(leaveSquad(db, { userId: c.id, squadId: id }), "NOT_FOUND");
    await joinSquad(db, { userId: c.id, inviteCode, now: new Date(NOW.getTime() + 3000) });

    expect(await leaveSquad(db, { userId: a.id, squadId: id, now: NOW })).toEqual({ left: true, ownerTransferred: true, archived: false });
    const afterOwnerLeft = await getSquad(db, { userId: b.id, squadId: id, now: NOW });
    expect(afterOwnerLeft.role).toBe("owner");
    expect(afterOwnerLeft.members.map((m) => [m.userId, m.role])).toEqual([
      [b.id, "owner"],
      [c.id, "member"],
    ]);
    await expectReason(getSquad(db, { userId: a.id, squadId: id }), "NOT_FOUND");
    // Chủ cũ vào lại chỉ là thành viên thường.
    await joinSquad(db, { userId: a.id, inviteCode });
    expect((await getSquad(db, { userId: a.id, squadId: id })).role).toBe("member");

    await leaveSquad(db, { userId: a.id, squadId: id });
    await leaveSquad(db, { userId: b.id, squadId: id });
    expect(await leaveSquad(db, { userId: c.id, squadId: id, now: NOW })).toEqual({ left: true, ownerTransferred: false, archived: true });
    expect((await db.squad.findUniqueOrThrow({ where: { id } })).archivedAt).not.toBeNull();
  });

  it("squad.get: thành viên + bạn đồng hành + nhịp tuần + mốc hiện tại, mục tiêu tuần, hoạt động 14 ngày", async () => {
    const a = await fx.user(db, { handle: "an_a", displayName: "An" });
    const b = await fx.user(db, { handle: "binh_b", displayName: "Bình" });
    const { id, inviteCode } = await createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ nút dây", now: NOW });
    await joinSquad(db, { userId: b.id, inviteCode, now: new Date(NOW.getTime() + 1000) });
    await db.companion.create({ data: { userId: a.id, species: "tac_ke" } });
    await fx.setUserSkillLevel(db, b.id, skill.id, 1);
    // a tự đánh dấu mốc 1 (cũng tính là "có luyện" tuần này), đăng một mẹo; hoạt động ở kỹ năng khác không lọt vào.
    await checkMilestone(db, { userId: a.id, skillLevelId: skill.levels.get(1)!.levelId, now: NOW });
    await checkMilestone(db, { userId: a.id, skillLevelId: other.levels.get(1)!.levelId, now: NOW });
    const { tipId } = await createTip(db, {
      userId: a.id,
      skillId: skill.id,
      title: "Giữ dây căng",
      body: "Giữ dây căng khi siết nút để nút không bị lỏng.",
      now: new Date(NOW.getTime() + 60_000),
    });
    // Mốc cũ hơn 14 ngày không hiện.
    await db.milestoneCheck.create({
      data: { userId: b.id, skillLevelId: skill.levels.get(2)!.levelId, createdAt: new Date(NOW.getTime() - 20 * 86_400_000) },
    });

    const at = new Date(NOW.getTime() + 120_000);
    const view = await getSquad(db, { userId: b.id, squadId: id, now: at });
    expect(view).toMatchObject({ id, name: "Tổ nút dây", role: "member", inviteCode, maxMembers: 5 });
    expect(view.skill).toMatchObject({ slug: "that-nut-day", maxLevel: 5 });
    expect(view.weeklyGoal).toEqual({ weekStart: WEEK, practiced: 1, total: 2, active: true, complete: false });
    const [ma, mb] = view.members;
    expect(ma).toMatchObject({
      userId: a.id,
      handle: "an_a",
      role: "owner",
      isMe: false,
      companion: { species: "tac_ke", stage: 1 },
      practicedThisWeek: true,
      canCheer: true,
      canNudge: false, // đã luyện tuần này → không cần nhắc
    });
    expect(ma!.milestone).toMatchObject({ level: 1, verifiedLevel: 0 });
    expect(ma!.milestone.title).toBeTruthy();
    expect(mb).toMatchObject({ userId: b.id, isMe: true, companion: null, practicedThisWeek: false, canCheer: false, canNudge: false });
    // b: đã xác thực mốc 1; mốc 2 tự đánh dấu → đang ở mốc 2.
    expect(mb!.milestone).toMatchObject({ level: 2, verifiedLevel: 1 });
    expect(view.activity.map((x) => [x.type, x.user.handle, x.level, x.tipId])).toEqual([
      ["tip", "an_a", null, tipId],
      ["tick", "an_a", 1, null],
    ]);
    // Không có email, số điện thoại hay trường nội bộ nào lọt ra.
    expect(JSON.stringify(view)).not.toMatch(/email|phone|test\.skillverse\.local/);

    // Góc nhìn của a: nhắc được b (chưa luyện).
    const fromA = await getSquad(db, { userId: a.id, squadId: id, now: at });
    expect(fromA.members[1]).toMatchObject({ userId: b.id, canCheer: true, canNudge: true });
  });

  it("cổ vũ / nhắc: 1 lần nhắc mỗi người mỗi ngày, thông báo gộp, không tự cổ vũ, không nhắc người đã luyện", async () => {
    const a = await fx.user(db);
    const b = await fx.user(db);
    const outsider = await fx.user(db);
    const { id, inviteCode } = await createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ nút dây", now: NOW });
    await joinSquad(db, { userId: b.id, inviteCode, now: NOW });
    await db.pushSubscription.create({ data: { userId: b.id, endpoint: "https://fcm.googleapis.com/x", p256dh: "k", auth: "a" } });

    await expectReason(sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: a.id, kind: "cheer", now: NOW }), "BAD_REQUEST");
    await expectReason(sendSquadCheer(db, { userId: outsider.id, squadId: id, toUserId: b.id, kind: "cheer", now: NOW }), "NOT_FOUND");
    await expectReason(sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: outsider.id, kind: "cheer", now: NOW }), "NOT_FOUND");

    expect(await sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: b.id, kind: "nudge", now: NOW })).toEqual({ ok: true, kind: "nudge", remainingToday: 0 });
    await expectReason(
      sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: b.id, kind: "nudge", now: new Date(NOW.getTime() + 3_600_000) }),
      "TOO_MANY_REQUESTS",
      "SQUAD_CHEER_LIMIT",
    );
    expect((await getSquad(db, { userId: a.id, squadId: id, now: NOW })).members.find((m) => m.userId === b.id)).toMatchObject({ canNudge: false, canCheer: true });
    // Cổ vũ có trần riêng (3 lần / ngày), gộp thành MỘT thông báo chưa đọc.
    for (let i = 0; i < 3; i++) await sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: b.id, kind: "cheer", now: NOW });
    await expectReason(sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: b.id, kind: "cheer", now: NOW }), "TOO_MANY_REQUESTS", "SQUAD_CHEER_LIMIT");
    const notes = await listNotifications(db, { userId: b.id });
    expect(notes.items.map((n) => [n.kind, n.refType, n.refId]).sort()).toEqual([
      ["squad_cheer", "squad", id],
      ["squad_nudge", "squad", id],
    ]);
    expect(await db.event.count({ where: { name: "squad_cheer", userId: a.id } })).toBe(4);
    // Mỗi loại một lần đẩy trong ngày.
    const pushes = await db.pushOutbox.findMany({ where: { userId: b.id }, select: { kind: true, payload: true } });
    expect(pushes.map((x) => x.kind).sort()).toEqual(["squad_cheer", "squad_nudge"]);
    expect(JSON.stringify(pushes)).toContain(`/squads/${id}?src=push`);

    // Sang ngày hôm sau (giờ Việt Nam) nhắc lại được; b luyện rồi thì thôi không nhắc nữa.
    const tomorrow = new Date("2026-11-11T17:30:00Z"); // 00:30 ngày 12/11 giờ Việt Nam
    expect((await sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: b.id, kind: "nudge", now: tomorrow })).ok).toBe(true);
    await recordWeeklyAction(db, { userId: b.id, now: tomorrow });
    const dayAfter = new Date("2026-11-12T18:00:00Z");
    await expectReason(
      sendSquadCheer(db, { userId: a.id, squadId: id, toUserId: b.id, kind: "nudge", now: dayAfter }),
      "PRECONDITION_FAILED",
      "SQUAD_ALREADY_PRACTICED",
    );
  });

  it("cron squadWeekDone: cả tổ luyện xong → mỗi người MỘT thông báo, chạy lại không báo trùng", async () => {
    const a = await fx.user(db);
    const b = await fx.user(db);
    const solo = await fx.user(db);
    const { id, inviteCode } = await createSquad(db, { userId: a.id, skillId: skill.id, name: "Tổ nút dây", now: NOW });
    await joinSquad(db, { userId: b.id, inviteCode, now: NOW });
    // Tổ một người không tính là "cả tổ".
    await createSquad(db, { userId: solo.id, skillId: other.id, name: "Tổ một mình", now: NOW });
    await recordWeeklyAction(db, { userId: solo.id, now: NOW });
    await recordWeeklyAction(db, { userId: a.id, now: NOW });
    expect((await getCronDue(db, { now: NOW })).squadWeekDone).toBe(false);
    expect(await completeSquadWeeks(db, { now: NOW })).toEqual({ enabled: true, squads: 0, notified: 0 });

    await recordWeeklyAction(db, { userId: b.id, now: NOW });
    expect((await getSquad(db, { userId: a.id, squadId: id, now: NOW })).weeklyGoal).toMatchObject({ practiced: 2, total: 2, complete: true });
    expect((await getCronDue(db, { now: NOW })).squadWeekDone).toBe(true);
    expect(await completeSquadWeeks(db, { now: NOW })).toEqual({ enabled: true, squads: 1, notified: 2 });
    expect((await getCronDue(db, { now: NOW })).squadWeekDone).toBe(false);
    expect(await completeSquadWeeks(db, { now: NOW })).toEqual({ enabled: true, squads: 0, notified: 0 });
    for (const u of [a, b]) {
      const n = await db.notification.findMany({ where: { userId: u.id, kind: "squad_week_done" } });
      expect(n.map((x) => [x.refType, x.refId])).toEqual([["squad", id]]);
    }
    expect(await db.event.count({ where: { name: "squad_week_done" } })).toBe(2);

    // Người vào sau khi tổ đã xong tuần không làm tổ bị báo lại; tuần sau tính lại từ đầu.
    await joinSquad(db, { userId: (await fx.user(db)).id, inviteCode, now: NOW });
    expect(await completeSquadWeeks(db, { now: NOW })).toMatchObject({ squads: 0 });
    const nextWeek = new Date(NOW.getTime() + 7 * 86_400_000);
    expect((await getSquad(db, { userId: a.id, squadId: id, now: nextWeek })).weeklyGoal).toMatchObject({ weekStart: "2026-11-16", practiced: 0, complete: false });
    expect((await getCronDue(db, { now: nextWeek })).squadWeekDone).toBe(false);
  });
});

describe("xác thực số điện thoại (D111)", () => {
  beforeEach(async () => {
    await flags({ phone_verification: true });
  });

  it("khóa, băm, mã hóa: ổn định, tách theo bí mật, không lộ số", () => {
    const other = derivePhoneKeys("mot-bi-mat-khac-hoan-toan-0000");
    expect(hashPhone(KEYS, "+84912345678")).toBe(hashPhone(KEYS, "+84912345678"));
    expect(hashPhone(KEYS, "+84912345678")).not.toBe(hashPhone(KEYS, "+84912345679"));
    expect(hashPhone(KEYS, "+84912345678")).not.toBe(hashPhone(other, "+84912345678"));
    expect(hashPhone(KEYS, "+84912345678")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashPhoneCode(KEYS, "u1", "123456")).not.toBe(hashPhoneCode(KEYS, "u2", "123456"));
    const enc = encryptPhone(KEYS, "+84912345678");
    expect(enc).not.toContain("912345678");
    expect(enc).not.toBe(encryptPhone(KEYS, "+84912345678")); // IV ngẫu nhiên
    expect(decryptPhone(KEYS, enc)).toBe("+84912345678");
    expect(decryptPhone(other, enc)).toBeNull();
    expect(decryptPhone(KEYS, "rac")).toBeNull();
    expect(() => derivePhoneKeys("ngan")).toThrow();
  });

  it("luồng đầy đủ: gửi mã → sai mã → đúng mã; chỉ lưu bản mã hóa + băm; trạng thái chỉ trả số đã che", async () => {
    const u = await fx.user(db);
    const { sms, sent } = fakeSms();
    expect(await getPhoneStatus(db, { userId: u.id, keys: KEYS, now: NOW })).toMatchObject({ required: true, verified: false, pending: null });
    await expectReason(startPhoneVerification(db, { userId: u.id, phone: "+1 202 555 0100", keys: KEYS, sms, now: NOW }), "BAD_REQUEST", "PHONE_INVALID");

    const started = await startPhoneVerification(db, { userId: u.id, phone: "0912 345 678", keys: KEYS, sms, now: NOW, ip: "203.0.113.9" });
    expect(started).toEqual({
      maskedPhone: "•••• ••• 678",
      expiresAt: new Date(NOW.getTime() + 5 * 60_000),
      resendAt: new Date(NOW.getTime() + 60_000),
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("+84912345678");
    const code = sent[0]!.code!;
    expect(code).toMatch(/^\d{6}$/);
    expect(sent[0]!.text).toContain(code);
    const pendingRow = await db.phoneVerification.findUniqueOrThrow({ where: { userId: u.id } });
    expect(JSON.stringify(pendingRow)).not.toContain(code);
    expect(JSON.stringify(pendingRow)).not.toContain("912345678");
    expect((await getPhoneStatus(db, { userId: u.id, keys: KEYS, now: NOW })).pending).toEqual({
      maskedPhone: "•••• ••• 678",
      expiresAt: started.expiresAt,
      resendAt: started.resendAt,
      attemptsLeft: 5,
    });

    const wrong = code === "000000" ? "000001" : "000000";
    await expectReason(verifyPhoneCode(db, { userId: u.id, code: wrong, keys: KEYS, now: NOW }), "BAD_REQUEST", "PHONE_CODE_INVALID");
    expect((await getPhoneStatus(db, { userId: u.id, keys: KEYS, now: NOW })).pending?.attemptsLeft).toBe(4);
    // Mã của người này vô dụng với người khác.
    const stranger = await fx.user(db);
    await expectReason(verifyPhoneCode(db, { userId: stranger.id, code, keys: KEYS, now: NOW }), "BAD_REQUEST", "PHONE_CODE_EXPIRED");

    const at = new Date(NOW.getTime() + 30_000);
    expect(await verifyPhoneCode(db, { userId: u.id, code, keys: KEYS, now: at })).toEqual({ verified: true, maskedPhone: "•••• ••• 678", verifiedAt: at });
    const row = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.phoneVerifiedAt).toEqual(at);
    expect(row.phoneHash).toBe(hashPhone(KEYS, "+84912345678"));
    expect(row.phoneE164Enc).not.toContain("912345678");
    expect(await db.phoneVerification.count()).toBe(0);
    expect(await getPhoneStatus(db, { userId: u.id, keys: KEYS, now: at })).toEqual({
      required: true,
      verified: true,
      verifiedAt: at,
      maskedPhone: "•••• ••• 678",
      pending: null,
    });
    await expectReason(startPhoneVerification(db, { userId: u.id, phone: "0987654321", keys: KEYS, sms, now: at }), "CONFLICT", "PHONE_ALREADY_VERIFIED");
  });

  it("hết hạn sau 5 phút; sai 5 lần phải xin mã mới; cron dọn lượt hết hạn", async () => {
    const u = await fx.user(db);
    const { sms } = fakeSms();
    await startPhoneVerification(db, { userId: u.id, phone: "0912345678", keys: KEYS, sms, now: NOW, code: "111111" });
    const late = new Date(NOW.getTime() + 5 * 60_000 + 1);
    await expectReason(verifyPhoneCode(db, { userId: u.id, code: "111111", keys: KEYS, now: late }), "BAD_REQUEST", "PHONE_CODE_EXPIRED");
    expect(await db.phoneVerification.count()).toBe(0);

    const t2 = new Date(NOW.getTime() + 10 * 60_000);
    await startPhoneVerification(db, { userId: u.id, phone: "0912345678", keys: KEYS, sms, now: t2, code: "222222" });
    for (let i = 0; i < 5; i++) {
      await expectReason(verifyPhoneCode(db, { userId: u.id, code: "999999", keys: KEYS, now: t2 }), "BAD_REQUEST", "PHONE_CODE_INVALID");
    }
    // Lần thứ sáu: kể cả mã ĐÚNG cũng không qua.
    await expectReason(verifyPhoneCode(db, { userId: u.id, code: "222222", keys: KEYS, now: t2 }), "TOO_MANY_REQUESTS", "PHONE_TOO_MANY_ATTEMPTS");
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).phoneVerifiedAt).toBeNull();

    const v = await fx.user(db);
    await startPhoneVerification(db, { userId: v.id, phone: "0987654321", keys: KEYS, sms, now: t2, code: "333333" });
    const muchLater = new Date(t2.getTime() + 3_600_000);
    expect((await getCronDue(db, { now: muchLater })).cleanupTransient).toBe(true);
    expect((await cleanupTransient(db, { now: muchLater })).phoneCodes).toBe(1);
    expect(await db.phoneVerification.count()).toBe(0);
  });

  it("giới hạn tần suất: chờ gửi lại, theo người, theo số, theo IP; SMS lỗi → SMS_FAILED và không để lại lượt chờ", async () => {
    const u = await fx.user(db);
    const { sms, sent } = fakeSms();
    await startPhoneVerification(db, { userId: u.id, phone: "0912345678", keys: KEYS, sms, now: NOW });
    await expectReason(
      startPhoneVerification(db, { userId: u.id, phone: "0912345678", keys: KEYS, sms, now: new Date(NOW.getTime() + 30_000) }),
      "TOO_MANY_REQUESTS",
      "RATE_LIMITED",
    );
    // Theo người: 3 lần mỗi giờ (cùng một cửa sổ giờ).
    const base = new Date("2026-11-11T09:00:00Z");
    const v = await fx.user(db);
    for (let i = 0; i < 3; i++) {
      await startPhoneVerification(db, { userId: v.id, phone: `09${i}1112233`, keys: KEYS, sms, now: new Date(base.getTime() + i * 61_000) });
    }
    await expectReason(
      startPhoneVerification(db, { userId: v.id, phone: "0931112233", keys: KEYS, sms, now: new Date(base.getTime() + 4 * 61_000) }),
      "TOO_MANY_REQUESTS",
      "RATE_LIMITED",
    );
    // Theo số: 4 lần mỗi ngày dù là bốn tài khoản khác nhau (chống bắn SMS vào một số).
    const day = new Date("2026-11-12T03:00:00Z");
    for (let i = 0; i < 4; i++) {
      await startPhoneVerification(db, { userId: (await fx.user(db)).id, phone: "0355667788", keys: KEYS, sms, now: day });
    }
    const before = sent.length;
    await expectReason(
      startPhoneVerification(db, { userId: (await fx.user(db)).id, phone: "0355667788", keys: KEYS, sms, now: day }),
      "TOO_MANY_REQUESTS",
      "RATE_LIMITED",
    );
    expect(sent).toHaveLength(before);
    // Theo IP: 10 lần mỗi giờ.
    const ipAt = new Date("2026-11-13T03:00:00Z");
    for (let i = 0; i < 10; i++) {
      await startPhoneVerification(db, { userId: (await fx.user(db)).id, phone: `070000000${i}`, keys: KEYS, sms, now: ipAt, ip: "198.51.100.7" });
    }
    await expectReason(
      startPhoneVerification(db, { userId: (await fx.user(db)).id, phone: "0700000099", keys: KEYS, sms, now: ipAt, ip: "198.51.100.7" }),
      "TOO_MANY_REQUESTS",
      "RATE_LIMITED",
    );

    const w = await fx.user(db);
    const broken: SmsProvider = {
      name: "broken",
      async send() {
        throw new Error("HTTP 500");
      },
    };
    await expectReason(startPhoneVerification(db, { userId: w.id, phone: "0399888777", keys: KEYS, sms: broken, now: day }), "PRECONDITION_FAILED", "SMS_FAILED");
    expect(await db.phoneVerification.count({ where: { userId: w.id } })).toBe(0);
  });

  it("một số chỉ gắn với một tài khoản: PHONE_TAKEN chỉ lộ sau khi nhập ĐÚNG mã; xóa tài khoản thì số dùng lại được", async () => {
    const a = await fx.user(db);
    const b = await fx.user(db);
    const { sms, sent } = fakeSms();
    await startPhoneVerification(db, { userId: a.id, phone: "0912345678", keys: KEYS, sms, now: NOW, code: "111111" });
    await verifyPhoneCode(db, { userId: a.id, code: "111111", keys: KEYS, now: NOW });

    // b xin mã cho cùng số: KHÔNG bị từ chối ở bước gửi (không cho dò số đã đăng ký).
    await expect(startPhoneVerification(db, { userId: b.id, phone: "84912345678", keys: KEYS, sms, now: NOW, code: "222222" })).resolves.toBeTruthy();
    expect(sent).toHaveLength(2);
    await expectReason(verifyPhoneCode(db, { userId: b.id, code: "333333", keys: KEYS, now: NOW }), "BAD_REQUEST", "PHONE_CODE_INVALID");
    await expectReason(verifyPhoneCode(db, { userId: b.id, code: "222222", keys: KEYS, now: NOW }), "CONFLICT", "PHONE_TAKEN");
    expect((await db.user.findUniqueOrThrow({ where: { id: b.id } })).phoneVerifiedAt).toBeNull();
    expect(await db.phoneVerification.count({ where: { userId: b.id } })).toBe(0);

    // Hai tài khoản cùng xác thực một số mới trong cùng tích tắc: đúng một bên thắng.
    const c = await fx.user(db);
    const d = await fx.user(db);
    const t = new Date(NOW.getTime() + 3_600_000);
    await startPhoneVerification(db, { userId: c.id, phone: "0977000111", keys: KEYS, sms, now: t, code: "444444" });
    await startPhoneVerification(db, { userId: d.id, phone: "0977000111", keys: KEYS, sms, now: t, code: "555555" });
    const race = await Promise.allSettled([
      verifyPhoneCode(db, { userId: c.id, code: "444444", keys: KEYS, now: t }),
      verifyPhoneCode(db, { userId: d.id, code: "555555", keys: KEYS, now: t }),
    ]);
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = race.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toMatchObject({ reason: "PHONE_TAKEN" });
    expect(await db.user.count({ where: { phoneHash: hashPhone(KEYS, "+84977000111") } })).toBe(1);
  });

  it("PHONE_REQUIRED: chặn đăng công khai khi chưa xác thực; tuổi được xét TRƯỚC; việc riêng tư không bị chặn", async () => {
    const u = await fx.user(db);
    const kid = await fx.user(db, { ageBand: "u16" });
    const unknown = await fx.user(db, { ageBand: null });
    const { sms } = fakeSms();

    await expectReason(assertCanPost(db, u.id, NOW), "FORBIDDEN", "PHONE_REQUIRED");
    await expectReason(createTextPost(db, { userId: u.id, body: "Xin chào cả nhà", now: NOW }), "FORBIDDEN", "PHONE_REQUIRED");
    await expectReason(
      createTip(db, { userId: u.id, skillId: skill.id, title: "Giữ dây căng", body: "Giữ dây căng khi siết nút để nút không bị lỏng.", now: NOW }),
      "FORBIDDEN",
      "PHONE_REQUIRED",
    );
    const proof = { skillId: skill.id, targetLevel: 1, mediaUrl: "proofs/p.mp4", safetyAck: true, now: NOW, rng: () => 0.4 };
    await expectReason(submitProof(db, { ...proof, userId: u.id, mediaHash: hash() }), "FORBIDDEN", "PHONE_REQUIRED");
    // Thứ tự: tuổi trước, số điện thoại sau.
    await expectReason(assertCanPost(db, kid.id, NOW), "FORBIDDEN", "AGE_RESTRICTED");
    await expectReason(assertCanPost(db, unknown.id, NOW), "FORBIDDEN", "AGE_REQUIRED");
    await expectReason(submitProof(db, { ...proof, userId: kid.id, mediaHash: hash() }), "FORBIDDEN", "AGE_RESTRICTED");
    await expectReason(submitProof(db, { ...proof, userId: unknown.id, mediaHash: hash() }), "FORBIDDEN", "AGE_REQUIRED");
    // Tự đánh dấu mốc là việc riêng tư → không cần số điện thoại.
    await expect(checkMilestone(db, { userId: u.id, skillLevelId: skill.levels.get(1)!.levelId, now: NOW })).resolves.toBeTruthy();

    // Tổ đội cũng là nội dung công khai.
    await flags({ phone_verification: true, groups: true });
    await expectReason(createSquad(db, { userId: u.id, skillId: skill.id, name: "Tổ nút dây" }), "FORBIDDEN", "PHONE_REQUIRED");

    await startPhoneVerification(db, { userId: u.id, phone: "0912345678", keys: KEYS, sms, now: NOW, code: "111111" });
    await verifyPhoneCode(db, { userId: u.id, code: "111111", keys: KEYS, now: NOW });
    await expect(assertCanPost(db, u.id, NOW)).resolves.toBeUndefined();
    await expect(createTextPost(db, { userId: u.id, body: "Xin chào cả nhà", now: NOW })).resolves.toBeTruthy();
    await expect(submitProof(db, { ...proof, userId: u.id, mediaHash: hash() })).resolves.toBeTruthy();
    await expect(createSquad(db, { userId: u.id, skillId: skill.id, name: "Tổ nút dây" })).resolves.toBeTruthy();

    // Tắt cờ: người chưa xác thực lại đăng được như trước.
    await flags({});
    const fresh = await fx.user(db);
    await expect(createTextPost(db, { userId: fresh.id, body: "Bài đầu tiên của mình", now: NOW })).resolves.toBeTruthy();
  });
});

describe("tài khoản không có email (D114)", () => {
  const EMAIL: EmailRules = {
    activity_kinds: ["tip_saved"],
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
  let saved: unknown;

  beforeAll(async () => {
    saved = (await db.appConfig.findUnique({ where: { key: "email_rules" } }))?.value;
    await setConfig(db, "email_rules", EMAIL);
  });
  afterAll(async () => {
    if (saved !== undefined) await setConfig(db, "email_rules", saved);
  });

  it("nhiều tài khoản email = null cùng tồn tại; không bao giờ được xếp hàng hay gửi email; vẫn nhận thông báo trong ứng dụng", async () => {
    const mk = (handle: string) => db.user.create({ data: { handle, displayName: handle, email: null, ageBand: "18p", onboardedAt: NOW } });
    const z1 = await mk("zalo_mot");
    const z2 = await mk("zalo_hai");
    const withEmail = await fx.user(db);
    expect(z1.email).toBeNull();
    expect(z2.email).toBeNull();
    const old = new Date(NOW.getTime() - 3_600_000);
    const sunday = new Date("2026-11-15T12:30:00Z"); // Chủ nhật 19:30 giờ Việt Nam — khung gửi bản tin tuần
    for (const u of [z1, z2, withEmail]) {
      await db.notification.create({ data: { userId: u.id, kind: "tip_saved", refType: "post", refId: skill.id, createdAt: old } });
      await db.skillFollow.create({ data: { userId: u.id, skillId: skill.id } });
    }
    expect(await collectActivityEmails(db, { now: NOW })).toEqual({ queued: 1 });
    expect((await collectWeeklyDigests(db, { now: sunday })).queued).toBeLessThanOrEqual(1);
    expect(await db.emailOutbox.count({ where: { userId: { in: [z1.id, z2.id] } } })).toBe(0);

    // Hàng đã lỡ nằm trong hộp thư đi (vd. email bị gỡ sau khi xếp hàng) → bỏ qua lúc gửi, không ném lỗi.
    await db.emailOutbox.create({
      data: { userId: z1.id, kind: "activity", dedupeKey: `activity:${z1.id}:x`, payload: { items: [], until: NOW.toISOString() }, sendAfter: old, createdAt: old },
    });
    const sent: { to: string }[] = [];
    const res = await drainEmailOutbox(db, {
      send: async (m) => {
        sent.push({ to: m.to });
      },
      ctx: { baseUrl: "https://skillverse.test", unsubscribeUrl: () => "https://skillverse.test/u" },
      now: NOW,
    });
    expect(res.sent).toBe(1);
    expect(sent.map((m) => m.to)).toEqual([withEmail.email]);
    expect((await db.emailOutbox.findFirstOrThrow({ where: { userId: z1.id } })).error).toBe("no_email");
    expect((await listNotifications(db, { userId: z1.id })).unreadCount).toBe(1);
    // Vẫn đăng bài được như mọi tài khoản khác.
    await expect(createTextPost(db, { userId: z2.id, body: "Mình đăng nhập bằng Zalo", now: NOW })).resolves.toBeTruthy();
  });
});
