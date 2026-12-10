/** Giai đoạn tăng trưởng: nhóm tuổi (D78), khách xem (D79), analytics tự lưu (D80), giới hạn tần suất, cron "có gì đến hạn". */
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyticsTrackInput, sanitizeEventProps, setBirthYearInput } from "@skillverse/validation";
import {
  checkMilestone,
  commentOnPost,
  completeOnboarding,
  computeAgeBand,
  createTextPost,
  getCronDue,
  getLevelUpSummary,
  getMetrics,
  getOrCreateThread,
  getProfile,
  getPublicFeed,
  getShareCard,
  getSkillDetail,
  getSkillTree,
  hitRateLimit,
  isoWeekLabel,
  isoWeekStartVn,
  listSkills,
  listUserSkills,
  nearbyPeople,
  proposeNewSkill,
  proposeSwap,
  rateLimitKey,
  reactToPost,
  recordEvent,
  sendMessage,
  setBirthYear,
  setSaved,
  submitProof,
  syncGuestMilestones,
  toggleSave,
  trackClientEvent,
  cleanupTransient,
} from "../src";
import { closeTestDb, fx, getTestDb, resetDb, type FxSkill } from "../src/testing";

const db = getTestDb();
const NOW = new Date("2026-11-11T08:00:00Z"); // thứ Tư, tuần ISO 2026-W46 (thứ Hai 2026-11-09)
const DAY = 86_400_000;
const hash = () => createHash("sha256").update(randomBytes(16)).digest("hex");
const anon = () => randomBytes(12).toString("hex");

let cat: { id: string; slug: string };
let skill: FxSkill;

beforeAll(async () => {
  await resetDb(db);
  cat = await fx.category(db);
  skill = await fx.skill(db, { categoryId: cat.id, holderCount: 1000 });
});

afterAll(async () => {
  await closeTestDb();
});

const proofInput = (userId: string, s: FxSkill = skill) => ({
  userId,
  skillId: s.id,
  targetLevel: 1,
  mediaUrl: `proofs/${randomBytes(4).toString("hex")}.mp4`,
  mediaHash: hash(),
  now: NOW,
});

describe("nhóm tuổi (D78)", () => {
  it("computeAgeBand theo tuổi tròn trong năm; schema chặn năm vô lý", () => {
    expect(computeAgeBand(2008, 2026)).toBe("18p");
    expect(computeAgeBand(1970, 2026)).toBe("18p");
    expect(computeAgeBand(2009, 2026)).toBe("16_17");
    expect(computeAgeBand(2010, 2026)).toBe("16_17");
    expect(computeAgeBand(2011, 2026)).toBe("u16");
    expect(computeAgeBand(2020, 2026)).toBe("u16");
    expect(setBirthYearInput.safeParse({ year: 1899 }).success).toBe(false);
    expect(setBirthYearInput.safeParse({ year: 2004.5 }).success).toBe(false);
    expect(setBirthYearInput.safeParse({ year: "2004" }).success).toBe(false);
  });

  it("setBirthYear chỉ lưu NHÓM tuổi (không lưu năm), một lần duy nhất", async () => {
    const u = await fx.user(db, { ageBand: null });
    await expect(setBirthYear(db, { userId: u.id, year: 2027, now: NOW })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(setBirthYear(db, { userId: u.id, year: 1900, now: NOW })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await setBirthYear(db, { userId: u.id, year: 2012, now: NOW })).toEqual({ ageBand: "u16", canPostPublic: false });
    const row = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.ageBand).toBe("u16");
    expect(row.ageConfirmedAt?.getTime()).toBe(NOW.getTime());
    expect(JSON.stringify(row)).not.toContain("2012");
    // Không khai lại để lách giới hạn.
    await expect(setBirthYear(db, { userId: u.id, year: 1990, now: NOW })).rejects.toMatchObject({ code: "CONFLICT", reason: "AGE_ALREADY_SET" });
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).ageBand).toBe("u16");
    const adult = await fx.user(db, { ageBand: null });
    expect(await setBirthYear(db, { userId: adult.id, year: 2000, now: NOW })).toEqual({ ageBand: "18p", canPostPublic: true });
  });

  it("chưa khai tuổi → AGE_REQUIRED, dưới 16 → AGE_RESTRICTED cho mọi nội dung công khai; 16–17 đăng được", async () => {
    const author = await fx.user(db);
    const post = await createTextPost(db, { userId: author.id, body: "Xin chào", now: NOW });
    const peer = await fx.user(db);
    await fx.setUserSkillLevel(db, peer.id, skill.id, 1);
    const thread = async (userId: string) => (await getOrCreateThread(db, { userId, otherUserId: peer.id, now: NOW })).threadId;

    for (const [ageBand, reason] of [
      [null, "AGE_REQUIRED"],
      ["u16", "AGE_RESTRICTED"],
    ] as const) {
      const u = await fx.user(db, { ageBand });
      await fx.setUserSkillLevel(db, u.id, skill.id, 1);
      const denied = { code: "FORBIDDEN", reason };
      await expect(submitProof(db, { ...proofInput(u.id), targetLevel: 2 })).rejects.toMatchObject(denied);
      await expect(createTextPost(db, { userId: u.id, body: "Bài", now: NOW })).rejects.toMatchObject(denied);
      await expect(commentOnPost(db, { postId: post.postId, userId: u.id, body: "Hay", now: NOW })).rejects.toMatchObject(denied);
      await expect(sendMessage(db, { threadId: await thread(u.id), senderId: u.id, body: "Chào", now: NOW })).rejects.toMatchObject(denied);
      await expect(
        proposeNewSkill(db, {
          authorId: u.id,
          name: `Kỹ năng ${randomBytes(3).toString("hex")}`,
          categorySlug: cat.slug,
          riskLevel: "none",
          levels: ["Một", "Hai", "Ba"].map((t) => ({ title: `Mốc ${t}`, criteria: [{ text: t }] })),
          now: NOW,
        }),
      ).rejects.toMatchObject(denied);
      await expect(
        proposeSwap(db, { proposerId: u.id, receiverId: peer.id, teachSkillId: skill.id, learnSkillId: skill.id, mode: "video", now: NOW }),
      ).rejects.toMatchObject(denied);
      expect(await db.proof.count({ where: { userId: u.id } })).toBe(0);
      expect(await db.post.count({ where: { authorId: u.id } })).toBe(0);
      expect(await db.message.count({ where: { senderId: u.id } })).toBe(0);

      // Vẫn được: xem, tự đánh dấu mốc, lưu, thả cảm xúc.
      expect(await checkMilestone(db, { userId: u.id, skillLevelId: skill.levels.get(2)!.levelId, now: NOW })).toMatchObject({ selfLevel: 2 });
      expect(await toggleSave(db, { userId: u.id, targetType: "skill", targetId: skill.id, now: NOW })).toEqual({ saved: true });
      expect(await toggleSave(db, { userId: u.id, targetType: "post", targetId: post.postId, now: NOW })).toMatchObject({ saved: true });
      expect((await reactToPost(db, { postId: post.postId, userId: u.id, kind: "like", on: true, now: NOW })).myReactions).toEqual(["like"]);
      expect((await getSkillDetail(db, { slug: skill.slug, userId: u.id })).selfLevel).toBe(2);
    }

    const teen = await fx.user(db, { ageBand: "16_17" });
    await expect(createTextPost(db, { userId: teen.id, body: "Bài của tuổi 16", now: NOW })).resolves.toMatchObject({ postId: expect.any(String) });
    await expect(submitProof(db, proofInput(teen.id))).resolves.toMatchObject({ duplicate: false });
  });

  it("người dưới 16 tuổi: không nhận tin nhắn / đề nghị, không có trong danh sách người, hồ sơ không công khai", async () => {
    const cell = `cell-${randomBytes(3).toString("hex")}`;
    const me = await fx.user(db, { homeCell: cell, shareLocation: true });
    const adult = await fx.user(db, { homeCell: cell, shareLocation: true });
    const unknown = await fx.user(db, { homeCell: cell, shareLocation: true, ageBand: null });
    const kid = await fx.user(db, { homeCell: cell, shareLocation: true, ageBand: "u16" });
    for (const u of [me, adult, kid]) await fx.setUserSkillLevel(db, u.id, skill.id, 1);

    const near = await nearbyPeople(db, { userId: me.id });
    expect(near.people.map((p) => p.id).sort()).toEqual([adult.id, unknown.id].sort());
    expect(near.total).toBe(2);
    expect(await nearbyPeople(db, { userId: kid.id })).toEqual({ enabled: false, total: 0, people: [] });
    expect(await nearbyPeople(db, { userId: null })).toEqual({ enabled: false, total: 0, people: [] });

    const noContact = { code: "FORBIDDEN", reason: "RECIPIENT_UNAVAILABLE" };
    await expect(getOrCreateThread(db, { userId: me.id, otherUserId: kid.id, now: NOW })).rejects.toMatchObject(noContact);
    await expect(
      proposeSwap(db, { proposerId: me.id, receiverId: kid.id, teachSkillId: skill.id, learnSkillId: skill.id, mode: "video", now: NOW }),
    ).rejects.toMatchObject(noContact);
    // Cuộc trò chuyện có từ trước khi người kia khai dưới 16 tuổi → cũng không gửi thêm được.
    const [a, b] = [me.id, kid.id].sort() as [string, string];
    const old = await db.messageThread.create({ data: { userA: a, userB: b } });
    await expect(sendMessage(db, { threadId: old.id, senderId: me.id, body: "Chào em", now: NOW })).rejects.toMatchObject(noContact);

    for (const viewerId of [null, me.id]) {
      await expect(getProfile(db, { handle: kid.handle, viewerId })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(listUserSkills(db, { handle: kid.handle, viewerId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(await getProfile(db, { handle: kid.handle, viewerId: kid.id })).toMatchObject({ isMe: true, ageBand: "u16" });
    const editor = await fx.user(db, { isEditor: true });
    expect((await getProfile(db, { handle: kid.handle, viewerId: editor.id })).handle).toBe(kid.handle);
    // Người chưa khai tuổi vẫn có hồ sơ công khai.
    expect((await getProfile(db, { handle: unknown.handle, viewerId: null })).handle).toBe(unknown.handle);
  });
});

describe("khách xem (D79)", () => {
  it("chi tiết kỹ năng / cây / danh sách cho khách: trường theo người xem rỗng, không có dữ liệu cá nhân", async () => {
    const owner = await fx.user(db);
    await submitProof(db, proofInput(owner.id));
    const d = await getSkillDetail(db, { slug: skill.slug, userId: null });
    expect(d).toMatchObject({
      myLevel: null,
      selfLevel: 0,
      saved: false,
      isFollowing: false,
      myPendingProof: null,
      myPrerequisitesMet: null,
      nextMilestone: { level: 1 },
    });
    expect(d.levels.every((l) => !l.checked && !l.verified)).toBe(true);
    const tree = await getSkillTree(db, { userId: null, categorySlug: cat.slug });
    expect(tree.nodes.every((n) => n.level === 0 && n.selfLevel === 0 && n.pendingProof === null)).toBe(true);
    for (const payload of [JSON.stringify(d), JSON.stringify(tree)]) {
      expect(payload).not.toContain(owner.id);
      expect(payload).not.toContain(owner.handle);
      expect(payload).not.toContain("@test.skillverse.local");
    }

    const cat2 = await fx.category(db);
    const popular = await fx.skill(db, { categoryId: cat2.id, holderCount: 50, name: "B nhiều người" });
    const quiet = await fx.skill(db, { categoryId: cat2.id, holderCount: 2, name: "A ít người" });
    await fx.skill(db, { categoryId: cat2.id, status: "proposed" });
    const page1 = await listSkills(db, { categorySlug: cat2.slug, limit: 1 });
    expect(page1.items.map((s) => s.id)).toEqual([popular.id]);
    expect(page1.nextCursor).toEqual(expect.any(String));
    const page2 = await listSkills(db, { categorySlug: cat2.slug, limit: 1, cursor: page1.nextCursor });
    expect(page2).toMatchObject({ items: [{ id: quiet.id, rarity: "legendary" }], nextCursor: null });
    await expect(listSkills(db, { cursor: "%%%" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("feed công khai: bài viết + bài lên mốc mới nhất, ẩn bài đã gỡ / tác giả bị khóa / dưới 16; phân trang; không lộ email hay id", async () => {
    await db.post.updateMany({ data: { deletedAt: new Date() } });
    const author = await fx.user(db, { displayName: "Tác Giả" });
    const banned = await fx.user(db, { status: "banned" });
    const kid = await fx.user(db, { ageBand: "u16" });
    const at = (m: number) => new Date(NOW.getTime() + m * 60_000);
    const mk = (authorId: string, m: number, extra: object = {}) =>
      db.post.create({ data: { authorId, kind: "text", body: `bài ${m}`, skillId: skill.id, createdAt: at(m), ...extra } });
    const p1 = await mk(author.id, 1);
    const p2 = await mk(author.id, 2);
    const passed = await fx.proof(db, { userId: author.id, skill, targetLevel: 1, status: "passed" });
    const lvl = await mk(author.id, 3, { kind: "level_up", proofId: passed.id });
    const removed = await fx.proof(db, { userId: author.id, skill, targetLevel: 2, status: "removed" });
    await mk(author.id, 4, { kind: "level_up", proofId: removed.id });
    await mk(author.id, 5, { kind: "proof", mediaUrl: "proofs/secret.mp4" });
    await mk(author.id, 6, { deletedAt: NOW });
    await mk(banned.id, 7);
    await mk(kid.id, 8);

    const first = await getPublicFeed(db, { limit: 2 });
    expect(first.items.map((i) => i.id)).toEqual([lvl.id, p2.id]);
    expect(first.items[0]).toMatchObject({
      kind: "level_up",
      levelUp: { proofId: passed.id, level: 1 },
      author: { handle: author.handle, displayName: "Tác Giả" },
      myReactions: [],
      saved: false,
      followed: false,
      mediaUrl: null,
    });
    const second = await getPublicFeed(db, { limit: 2, cursor: first.nextCursor });
    expect(second.items.map((i) => i.id)).toEqual([p1.id]);
    expect(second.nextCursor).toBeNull();
    const json = JSON.stringify([first, second]);
    expect(json).not.toContain(author.id);
    expect(json).not.toContain("@test.skillverse.local");
    expect(json).not.toContain("secret.mp4");

    // Có người xem → kèm cảm xúc / đã lưu của chính họ.
    const viewer = await fx.user(db);
    await reactToPost(db, { postId: p2.id, userId: viewer.id, kind: "cheer", on: true, now: NOW });
    await setSaved(db, { userId: viewer.id, targetType: "post", targetId: p2.id, saved: true, now: NOW });
    const mine = await getPublicFeed(db, { viewerId: viewer.id, limit: 5 });
    expect(mine.items.find((i) => i.id === p2.id)).toMatchObject({ myReactions: ["cheer"], saved: true });
    await expect(getPublicFeed(db, { cursor: "rác" })).rejects.toMatchObject({ code: "BAD_REQUEST" });

    // Thành tích của người dưới 16 tuổi (đạt trước khi khai tuổi) không công khai.
    const kidProof = await fx.proof(db, { userId: kid.id, skill, targetLevel: 1, status: "passed" });
    await expect(getShareCard(db, { proofId: kidProof.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getLevelUpSummary(db, { proofId: kidProof.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await getLevelUpSummary(db, { proofId: kidProof.id, userId: kid.id })).isOwner).toBe(true);
    // Bằng chứng chưa đạt của người khác: khách không biết nó tồn tại.
    const open = await fx.proof(db, { userId: author.id, skill, targetLevel: 3, status: "in_review" });
    await expect(getLevelUpSummary(db, { proofId: open.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getLevelUpSummary(db, { proofId: open.id, userId: author.id })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("syncGuestMilestones: áp dụng theo thứ tự mốc, bỏ qua mốc sai thứ tự / không tồn tại / kỹ năng ngừng; idempotent", async () => {
    const a = await fx.skill(db, { categoryId: cat.id });
    const b = await fx.skill(db, { categoryId: cat.id });
    const archived = await fx.skill(db, { categoryId: cat.id, status: "archived" });
    const u = await fx.user(db, { ageBand: null, onboarded: false });
    const id = (s: FxSkill, l: number) => s.levels.get(l)!.levelId;
    const ids = [
      id(a, 3), // gửi lộn xộn: 3 trước 1, 2
      id(a, 1),
      id(a, 2),
      id(b, 2), // thiếu mốc 1 của b → bỏ qua
      id(archived, 1), // kỹ năng đã ngừng → bỏ qua
      "00000000-0000-4000-8000-000000000000", // không tồn tại → bỏ qua
      id(a, 1), // trùng
    ];
    expect(await syncGuestMilestones(db, { userId: u.id, skillLevelIds: ids, now: NOW })).toEqual({ applied: 3 });
    expect((await getSkillDetail(db, { slug: a.slug, userId: u.id })).selfLevel).toBe(3);
    expect((await getSkillDetail(db, { slug: b.slug, userId: u.id })).selfLevel).toBe(0);
    expect(await db.milestoneCheck.count({ where: { userId: u.id } })).toBe(3);
    // Không XP, không đổi level đã xác thực; tự theo dõi kỹ năng.
    expect(await db.xpLedger.count({ where: { userId: u.id } })).toBe(0);
    expect(await db.userSkill.findMany({ where: { userId: u.id }, select: { skillId: true, level: true } })).toEqual([{ skillId: a.id, level: 0 }]);
    expect(await syncGuestMilestones(db, { userId: u.id, skillLevelIds: ids, now: NOW })).toEqual({ applied: 0 });
    expect(await syncGuestMilestones(db, { userId: u.id, skillLevelIds: [], now: NOW })).toEqual({ applied: 0 });
    expect(await syncGuestMilestones(db, { userId: u.id, skillLevelIds: [id(b, 1), id(b, 2)], now: NOW })).toEqual({ applied: 2 });
    expect(await db.event.count({ where: { userId: u.id, name: "milestone_check" } })).toBe(5);
  });
});

describe("analytics tự lưu (D80)", () => {
  it("schema: chỉ tên trong danh sách, anonId đúng mẫu, props ≤ 1 KB và bị lọc dữ liệu cá nhân", () => {
    const ok = analyticsTrackInput.parse({
      name: "skill_view",
      anonId: "a1b2c3d4e5f6a7b8c9d0",
      props: {
        slug: "nhom-lua",
        step: 2,
        fromShare: true,
        ref: null,
        email: "ai-do@example.com",
        handle: "minhhoang",
        note: "liên hệ ai-do@example.com nhé",
        mention: "@minhhoang",
        phone2: "0912 345 678",
        nested: { a: 1 },
        list: [1, 2],
        "bad key": "x",
      },
    });
    expect(ok.props).toEqual({ slug: "nhom-lua", step: 2, fromShare: true, ref: null });
    expect(analyticsTrackInput.safeParse({ name: "page_view", anonId: "a1b2c3d4e5f6a7b8c9d0" }).success).toBe(false);
    expect(analyticsTrackInput.safeParse({ name: "share", anonId: "ngắn" }).success).toBe(false);
    expect(analyticsTrackInput.safeParse({ name: "share", anonId: "a1b2c3d4e5f6a7b8 c9d0" }).success).toBe(false);
    expect(analyticsTrackInput.safeParse({ name: "share", anonId: "a1b2c3d4e5f6a7b8c9d0", props: { big: "x".repeat(1100) } }).success).toBe(false);
    expect(sanitizeEventProps({ userId: "u", Name: "n", ok: "x".repeat(201), fine: "ok", n: Number.NaN })).toEqual({ fine: "ok" });
  });

  it("trackClientEvent ghi sự kiện (gắn user khi đã đăng nhập) và giới hạn theo anonId từ app_config", async () => {
    const u = await fx.user(db);
    const a = anon();
    expect(await trackClientEvent(db, { name: "guest_landing", anonId: a, props: { path: "home" }, now: NOW })).toEqual({ ok: true });
    await trackClientEvent(db, { name: "share", anonId: a, userId: u.id, now: NOW });
    const rows = await db.event.findMany({ where: { anonId: a }, orderBy: { name: "asc" } });
    expect(rows.map((r) => [r.name, r.userId, r.props])).toEqual([
      ["guest_landing", null, { path: "home" }],
      ["share", u.id, {}],
    ]);

    const limits = (await db.appConfig.findUniqueOrThrow({ where: { key: "rate_limits" } })).value as { analytics_per_minute: number };
    const spam = anon();
    const at = new Date(NOW.getTime() + 5 * 60_000);
    for (let i = 0; i < limits.analytics_per_minute; i++) await trackClientEvent(db, { name: "skill_view", anonId: spam, now: at });
    await expect(trackClientEvent(db, { name: "skill_view", anonId: spam, now: at })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      reason: "RATE_LIMITED",
    });
    expect(await db.event.count({ where: { anonId: spam } })).toBe(limits.analytics_per_minute);
    // anonId khác không bị ảnh hưởng; cửa sổ sau được ghi tiếp.
    await expect(trackClientEvent(db, { name: "skill_view", anonId: anon(), now: at })).resolves.toEqual({ ok: true });
    await expect(trackClientEvent(db, { name: "skill_view", anonId: spam, now: new Date(at.getTime() + 61_000) })).resolves.toEqual({ ok: true });
  });

  it("hitRateLimit: cửa sổ cố định, khóa đã băm; cleanupTransient dọn bộ đếm / mã cũ", async () => {
    const key = rateLimitKey("test", "Ai-Do@Example.com", "203.0.113.9");
    expect(key).toMatch(/^test:[0-9a-f]{32}$/);
    expect(key).not.toContain("Example");
    const t0 = new Date("2026-11-11T08:00:10Z");
    expect(await hitRateLimit(db, { key, limit: 2, windowSeconds: 600, now: t0 })).toMatchObject({ allowed: true, count: 1 });
    expect(await hitRateLimit(db, { key, limit: 2, windowSeconds: 600, now: t0 })).toMatchObject({ allowed: true, count: 2 });
    const third = await hitRateLimit(db, { key, limit: 2, windowSeconds: 600, now: t0 });
    expect(third).toMatchObject({ allowed: false, count: 3 });
    expect(third.resetAt.toISOString()).toBe("2026-11-11T08:10:00.000Z");
    expect(await hitRateLimit(db, { key, limit: 2, windowSeconds: 600, now: third.resetAt })).toMatchObject({ allowed: true, count: 1 });

    await db.authEmailCode.create({ data: { email: "cu@example.com", codeHash: "x", expires: new Date(t0.getTime() - 1000) } });
    await db.authEmailCode.create({ data: { email: "moi@example.com", codeHash: "x", expires: new Date(t0.getTime() + 10 * DAY) } });
    const later = new Date(t0.getTime() + 2 * DAY);
    expect((await getCronDue(db, { now: later })).cleanupTransient).toBe(true);
    const res = await cleanupTransient(db, { now: later });
    expect(res.emailCodes).toBe(1);
    expect(res.rateLimits).toBeGreaterThanOrEqual(2);
    expect(await db.rateLimit.count({ where: { key } })).toBe(0);
    expect(await db.authEmailCode.count()).toBe(1);
    expect((await getCronDue(db, { now: later })).cleanupTransient).toBe(false);
  });

  it("sự kiện phía server: milestone_check, proof_submit, save, onboarding_complete — không trùng khi thao tác lặp", async () => {
    const s = await fx.skill(db, { categoryId: cat.id });
    const others = [await fx.skill(db, { categoryId: cat.id }), await fx.skill(db, { categoryId: cat.id })];
    const u = await fx.user(db, { onboarded: false });
    const count = (name: string) => db.event.count({ where: { userId: u.id, name } });
    await completeOnboarding(db, { userId: u.id, skillIds: [s.id, ...others.map((o) => o.id)] });
    await completeOnboarding(db, { userId: u.id, skillIds: [s.id, ...others.map((o) => o.id)] });
    expect(await count("onboarding_complete")).toBe(1);
    await checkMilestone(db, { userId: u.id, skillLevelId: s.levels.get(1)!.levelId, now: NOW });
    await checkMilestone(db, { userId: u.id, skillLevelId: s.levels.get(1)!.levelId, now: NOW });
    expect(await count("milestone_check")).toBe(1);
    await setSaved(db, { userId: u.id, targetType: "skill", targetId: s.id, saved: true, now: NOW });
    await setSaved(db, { userId: u.id, targetType: "skill", targetId: s.id, saved: true, now: NOW });
    await setSaved(db, { userId: u.id, targetType: "skill", targetId: s.id, saved: false, now: NOW });
    expect(await count("save")).toBe(1);
    await submitProof(db, proofInput(u.id, s));
    expect(await count("proof_submit")).toBe(1);
    const ev = await db.event.findFirstOrThrow({ where: { userId: u.id, name: "proof_submit" } });
    expect(ev).toMatchObject({ anonId: "server", props: { targetLevel: 1, duplicate: false } });
  });

  it("tuần ISO theo giờ Việt Nam", () => {
    expect(isoWeekStartVn(NOW).toISOString().slice(0, 10)).toBe("2026-11-09");
    // 18:00 UTC Chủ nhật = 01:00 thứ Hai giờ Việt Nam → đã sang tuần mới
    expect(isoWeekStartVn(new Date("2026-11-15T18:00:00Z")).toISOString().slice(0, 10)).toBe("2026-11-16");
    expect(isoWeekStartVn(new Date("2026-11-15T16:00:00Z")).toISOString().slice(0, 10)).toBe("2026-11-09");
    expect(isoWeekLabel(new Date("2026-11-09T00:00:00Z"))).toBe("2026-W46");
    expect(isoWeekLabel(new Date("2025-12-29T00:00:00Z"))).toBe("2026-W01");
    expect(isoWeekLabel(new Date("2020-12-28T00:00:00Z"))).toBe("2020-W53");
  });

  it("getMetrics: phễu theo tuần, đăng ký, kích hoạt trong 24h, quay lại tuần +1 / +4, đăng nhập theo phương thức", async () => {
    await db.event.deleteMany();
    // Người dùng của các test trước nằm ngoài cửa sổ.
    await db.user.updateMany({ data: { createdAt: new Date("2020-01-01T00:00:00Z") } });
    await db.milestoneCheck.updateMany({ data: { createdAt: new Date("2020-01-02T00:00:00Z") } });
    await db.proof.updateMany({ data: { createdAt: new Date("2020-01-02T00:00:00Z") } });
    await db.review.updateMany({ data: { createdAt: new Date("2020-01-02T00:00:00Z") } });

    const now = new Date("2026-12-09T05:00:00Z"); // thứ Tư, tuần 2026-W50 (thứ Hai 12-07)
    const w46 = new Date("2026-11-10T03:00:00Z"); // thứ Ba của tuần bắt đầu 11-09
    const mkUser = async (createdAt: Date) => {
      const u = await fx.user(db, { ageBand: null });
      await db.user.update({ where: { id: u.id }, data: { createdAt } });
      return u;
    };
    const s = await fx.skill(db, { categoryId: cat.id });
    const lv = (l: number) => s.levels.get(l)!.levelId;

    // Tuần 46: 4 người đăng ký. A tick trong 24h + quay lại tuần +1 và +4; B nộp bằng chứng trong 24h;
    // C tick sau 30h (không tính kích hoạt) + quay lại tuần +1; D không làm gì.
    const [A, B, C, D] = [await mkUser(w46), await mkUser(w46), await mkUser(w46), await mkUser(w46)];
    await db.milestoneCheck.create({ data: { userId: A!.id, skillLevelId: lv(1), createdAt: new Date(w46.getTime() + 2 * 3_600_000) } });
    await fx.proof(db, { userId: B!.id, skill: s, targetLevel: 1, createdAt: new Date(w46.getTime() + 23 * 3_600_000) });
    await db.milestoneCheck.create({ data: { userId: C!.id, skillLevelId: lv(1), createdAt: new Date(w46.getTime() + 30 * 3_600_000) } });
    await recordEvent(db, { name: "skill_view", userId: A!.id, anonId: "anonA-0123456789ab", now: new Date("2026-11-17T04:00:00Z") });
    await db.milestoneCheck.create({ data: { userId: A!.id, skillLevelId: lv(2), createdAt: new Date("2026-12-08T04:00:00Z") } });
    await recordEvent(db, { name: "save", userId: C!.id, now: new Date("2026-11-20T04:00:00Z") });
    // Tuần 50 (hiện tại): 1 người đăng ký, chưa kích hoạt.
    await mkUser(new Date("2026-12-08T02:00:00Z"));

    // Phễu tuần 46: 3 khách ghé, 2 xem kỹ năng (1 người xem 2 lần), 1 gặp tường đăng ký.
    const g = ["guest-000000000001", "guest-000000000002", "guest-000000000003"];
    for (const id of g) await recordEvent(db, { name: "guest_landing", anonId: id, now: w46 });
    for (const id of [g[0]!, g[0]!, g[1]!]) await recordEvent(db, { name: "skill_view", anonId: id, now: w46 });
    await recordEvent(db, { name: "signup_wall_shown", anonId: g[0]!, now: w46 });
    // Đăng nhập: 3 bắt đầu bằng email (2 xong), 1 bắt đầu Google One Tap (xong).
    for (const id of g) await recordEvent(db, { name: "login_start", anonId: id, props: { method: "email_code" }, now: w46 });
    for (const u of [A!, B!]) await recordEvent(db, { name: "login_complete", userId: u.id, props: { method: "email_code" }, now: w46 });
    await recordEvent(db, { name: "login_start", anonId: g[0]!, props: { method: "one_tap" }, now: w46 });
    await recordEvent(db, { name: "login_complete", userId: C!.id, props: { method: "one_tap" }, now: w46 });
    void D;

    const m = await getMetrics(db, { weeks: 5, now });
    expect(m).toMatchObject({ timezone: "Asia/Ho_Chi_Minh", activationHours: 24 });
    expect(m.weeks.map((w) => [w.weekStart, w.isoWeek])).toEqual([
      ["2026-11-09", "2026-W46"],
      ["2026-11-16", "2026-W47"],
      ["2026-11-23", "2026-W48"],
      ["2026-11-30", "2026-W49"],
      ["2026-12-07", "2026-W50"],
    ]);
    const [w0, w1, , , w4] = m.weeks;
    expect(w0).toMatchObject({ signups: 4, activated: 2, activationRate: 0.5 });
    expect(w0!.retention).toEqual({ cohortSize: 4, w1: 2, w4: 1, w1Rate: 0.5, w4Rate: 0.25 });
    expect(w0!.events).toMatchObject({ guest_landing: 3, skill_view: 2, signup_wall_shown: 1, login_start: 3, login_complete: 3, share: 0 });
    expect(w0!.logins).toEqual([
      { method: "email_code", starts: 3, completes: 2 },
      { method: "one_tap", starts: 1, completes: 1 },
    ]);
    expect(w1).toMatchObject({ signups: 0, activated: 0, activationRate: null, events: { skill_view: 1, save: 1 } });
    expect(w1!.retention).toEqual({ cohortSize: 0, w1: 0, w4: null, w1Rate: null, w4Rate: null });
    // Tuần hiện tại: tuần +1 / +4 chưa tới → null.
    expect(w4).toMatchObject({ signups: 1, activated: 0, retention: { cohortSize: 1, w1: null, w4: null, w1Rate: null, w4Rate: null } });
    // Chỉ có số đếm — không có id / handle / email nào.
    const json = JSON.stringify(m);
    for (const u of [A!, B!, C!]) {
      expect(json).not.toContain(u.id);
      expect(json).not.toContain(u.handle);
    }
    expect(json).not.toContain("guest-0000");
  });
});
