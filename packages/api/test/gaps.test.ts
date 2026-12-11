/**
 * D119 — lấp các khoảng trống backend mà giao diện báo: bình luận công khai, hasEmail, xem trước thành viên tổ,
 * attemptsLeft trong lỗi, recorder trong tip.limits, đếm thông báo chưa đọc, isFounding của tác giả đề xuất,
 * recap.available, admin.foundingMembers, tip.sitemap.
 */
import { TRPCError } from "@trpc/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { commentOnPost, createTip, DomainError, practiceCheckIn, recordWeeklyAction, type SmsProvider } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "@skillverse/domain/testing";
import { appRouter, createCallerFactory, createContext, createSessionFor, getSessionUser, publicReadLimiter, type SessionUser } from "../src";
import { MemoryStorage } from "./helpers";

const db = getTestDb();
const storage = new MemoryStorage();
const createCaller = createCallerFactory(appRouter);
const sent: { code?: string }[] = [];
const sms: SmsProvider = {
  name: "fake",
  async send(_to, _text, meta) {
    sent.push({ code: meta?.code });
  },
};
const caller = async (user: SessionUser | null, ip: string | null = null) =>
  createCaller(await createContext({ db, user, storage, ip, push: null, sms, phoneSecret: "test-only-phone-secret-0123456789" }));

let skill: FxSkill;
let editor: SessionUser;
let alice: SessionUser;
let bob: SessionUser;

async function viewer(userId: string): Promise<SessionUser> {
  return (await getSessionUser(db, (await createSessionFor(db, userId)).sessionToken))!;
}

async function expectCode(p: Promise<unknown>, code: TRPCError["code"]) {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof TRPCError && e.code === code);
}

const flags = (v: { groups?: boolean; phone_verification?: boolean }) =>
  setConfig(db, "features", { groups: false, phone_verification: false, ...v });

const TIP = { title: "Giữ dây căng", body: "Giữ dây căng khi siết nút để nút không bị lỏng." };

beforeEach(async () => {
  await resetDb(db);
  await flags({});
  publicReadLimiter.reset();
  sent.length = 0;
  const cat = await fx.category(db);
  skill = await fx.skill(db, { categoryId: cat.id, slug: "that-nut-day", name: "Thắt nút dây" });
  editor = await viewer((await fx.user(db, { handle: "bientap", isEditor: true })).id);
  alice = await viewer((await fx.user(db, { handle: "alice" })).id);
  bob = await viewer((await fx.user(db, { handle: "bob_b" })).id);
});

afterAll(async () => {
  await flags({});
  await closeTestDb();
});

describe("1. post.comments công khai", () => {
  it("khách đọc được bình luận của mẹo / bài công khai; viết vẫn cần đăng nhập; bài hoặc bình luận đã ẩn không lộ", async () => {
    const guest = await caller(null);
    const { tipId } = await createTip(db, { userId: alice.id, skillId: skill.id, ...TIP });
    const text = await fx.post(db, { authorId: alice.id, skillId: skill.id });
    const c1 = await commentOnPost(db, { postId: tipId, userId: bob.id, body: "Mẹo hay quá" });
    const c2 = await commentOnPost(db, { postId: tipId, userId: alice.id, body: "Cảm ơn bạn" });
    await commentOnPost(db, { postId: text.id, userId: bob.id, body: "Bài viết thường" });

    const page = await guest.post.comments({ postId: tipId });
    expect(page.items.map((c) => [c.body, c.author.handle])).toEqual([
      ["Mẹo hay quá", "bob_b"],
      ["Cảm ơn bạn", "alice"],
    ]);
    expect(page.nextCursor).toBeNull();
    expect(Object.keys(page.items[0]!.author).sort()).toEqual(["avatarUrl", "displayName", "handle", "isFounding"]);
    expect(JSON.stringify(page)).not.toMatch(/email|test\.skillverse\.local/);
    expect((await guest.post.comments({ postId: text.id })).items).toHaveLength(1);
    // Người đã đăng nhập thấy đúng như khách.
    expect((await (await caller(bob)).post.comments({ postId: tipId })).items).toHaveLength(2);
    await expectCode(guest.post.comment({ postId: tipId, body: "Khách viết" }), "UNAUTHORIZED");
    await expectCode(guest.post.comments({ postId: "khong-phai-uuid" }), "BAD_REQUEST");
    await expectCode(guest.post.comments({ postId: skill.id }), "NOT_FOUND");

    // Bình luận đã xóa, bình luận của người bị khóa / dưới 16 tuổi không hiện.
    await db.comment.update({ where: { id: c2.commentId }, data: { deletedAt: new Date() } });
    const kid = await fx.user(db, { ageBand: "u16" });
    await db.comment.create({ data: { postId: tipId, userId: kid.id, body: "Bình luận cũ của người dưới 16" } });
    const banned = await fx.user(db, { status: "banned" });
    await db.comment.create({ data: { postId: tipId, userId: banned.id, body: "Của người bị khóa" } });
    expect((await guest.post.comments({ postId: tipId })).items.map((c) => c.id)).toEqual([c1.commentId]);

    // Bài của tác giả dưới 16 tuổi, mẹo của kỹ năng đã ngừng, mẹo đã ẩn → NOT_FOUND với mọi người.
    const kidPost = await fx.post(db, { authorId: kid.id, skillId: skill.id });
    await db.comment.create({ data: { postId: kidPost.id, userId: bob.id, body: "x" } });
    await expectCode(guest.post.comments({ postId: kidPost.id }), "NOT_FOUND");
    await db.skill.update({ where: { id: skill.id }, data: { status: "archived" } });
    await expectCode(guest.post.comments({ postId: tipId }), "NOT_FOUND");
    expect((await guest.post.comments({ postId: text.id })).items).toHaveLength(1);
    await db.skill.update({ where: { id: skill.id }, data: { status: "active" } });
    await db.post.update({ where: { id: tipId }, data: { deletedAt: new Date() } });
    await expectCode(guest.post.comments({ postId: tipId }), "NOT_FOUND");
    await expectCode((await caller(alice)).post.comments({ postId: tipId }), "NOT_FOUND");
  });

  it("giới hạn tần suất theo IP như mọi truy vấn đọc công khai", async () => {
    const { tipId } = await createTip(db, { userId: alice.id, skillId: skill.id, ...TIP });
    const saved = (await db.appConfig.findUniqueOrThrow({ where: { key: "rate_limits" } })).value as Record<string, number>;
    await setConfig(db, "rate_limits", { ...saved, public_read_per_minute: 3, public_read_block_strikes: 3, public_read_block_minutes: 10 });
    publicReadLimiter.reset();
    try {
      const hot = await caller(null, "198.51.100.77");
      for (let i = 0; i < 3; i++) await hot.post.comments({ postId: tipId });
      await expectCode(hot.post.comments({ postId: tipId }), "TOO_MANY_REQUESTS");
      // IP khác không bị ảnh hưởng.
      await expect((await caller(null, "198.51.100.78")).post.comments({ postId: tipId })).resolves.toBeTruthy();
    } finally {
      await setConfig(db, "rate_limits", saved);
      publicReadLimiter.reset();
    }
  });
});

describe("2. hasEmail", () => {
  it("user.notificationPrefs và profile.me cho biết có email hay không, không bao giờ trả địa chỉ", async () => {
    const zalo = await viewer((await db.user.create({ data: { handle: "zalo_mot", displayName: "Zalo Một", email: null, ageBand: "18p", onboardedAt: new Date() } })).id);
    const a = await caller(alice);
    const z = await caller(zalo);
    expect((await a.user.notificationPrefs()).hasEmail).toBe(true);
    expect((await z.user.notificationPrefs()).hasEmail).toBe(false);
    expect((await z.user.updateNotificationPrefs({ pushEnabled: false })).hasEmail).toBe(false);
    expect((await a.profile.me()).hasEmail).toBe(true);
    expect((await z.profile.me()).hasEmail).toBe(false);
    // Hồ sơ người khác: không lộ.
    expect((await z.profile.byHandle({ handle: "alice" })).hasEmail).toBeNull();
    expect((await (await caller(null)).profile.byHandle({ handle: "zalo_mot" })).hasEmail).toBeNull();
    for (const out of [await a.user.notificationPrefs(), await a.profile.me()]) {
      expect(JSON.stringify(out)).not.toContain("test.skillverse.local");
    }
  });
});

describe("3. squad.mine có xem trước thành viên", () => {
  it("tối đa 5 người, tóm tắt hồ sơ + role / isMe / companion / practicedThisWeek, không có userId", async () => {
    await flags({ groups: true });
    await setConfig(db, "squad_rules", {
      max_members: 6,
      min_members: 2,
      max_squads_per_user: 3,
      nudge_per_member_per_day: 1,
      cheer_per_member_per_day: 3,
      activity_days: 14,
      activity_limit: 30,
    });
    try {
      const a = await caller(alice);
      const { inviteCode } = await a.squad.create({ skillId: skill.id, name: "Tổ nút dây" });
      await (await caller(bob)).squad.join({ inviteCode });
      await db.companion.create({ data: { userId: bob.id, species: "cu_meo" } });
      await recordWeeklyAction(db, { userId: bob.id });
      let mine = await a.squad.mine();
      expect(mine.items[0]!.members).toEqual([
        { handle: "alice", displayName: alice.displayName, avatarUrl: null, isFounding: false, role: "owner", isMe: true, companion: null, practicedThisWeek: false },
        { handle: "bob_b", displayName: bob.displayName, avatarUrl: null, isFounding: false, role: "member", isMe: false, companion: { species: "cu_meo", stage: 1 }, practicedThisWeek: true },
      ]);
      expect(mine.items[0]!.weeklyGoal).toMatchObject({ practiced: 1, total: 2 });
      for (let i = 0; i < 4; i++) await (await caller(await viewer((await fx.user(db)).id))).squad.join({ inviteCode });
      mine = await a.squad.mine();
      expect(mine.items[0]!.memberCount).toBe(6);
      expect(mine.items[0]!.members).toHaveLength(5);
      expect(mine.items[0]!.members[0]).toMatchObject({ handle: "alice", role: "owner" });
    } finally {
      await setConfig(db, "squad_rules", {
        max_members: 5,
        min_members: 2,
        max_squads_per_user: 3,
        nudge_per_member_per_day: 1,
        cheer_per_member_per_day: 3,
        activity_days: 14,
        activity_limit: 30,
      });
    }
  });
});

describe("4. phone.verify sai mã có attemptsLeft", () => {
  it("lỗi PHONE_CODE_INVALID mang details.attemptsLeft giảm dần, giữ nguyên message", async () => {
    await flags({ phone_verification: true });
    const a = await caller(alice);
    await a.phone.start({ phone: "0912345678" });
    const wrong = sent[0]!.code === "000000" ? "000001" : "000000";
    for (const left of [4, 3]) {
      const err = (await a.phone.verify({ code: wrong }).catch((e: unknown) => e)) as TRPCError;
      expect(err.code).toBe("BAD_REQUEST");
      expect(err.message).toBe(`Mã chưa đúng. Bạn còn ${left} lần thử.`);
      const cause = err.cause as DomainError;
      expect(cause.reason).toBe("PHONE_CODE_INVALID");
      expect(cause.details).toEqual({ attemptsLeft: left });
    }
    expect((await a.phone.status()).pending?.attemptsLeft).toBe(3);
    // Lỗi khác không có details.
    const other = (await a.phone.start({ phone: "0912345678" }).catch((e: unknown) => e)) as TRPCError;
    expect((other.cause as DomainError).details).toBeNull();
  });
});

describe("5. tip.limits.clip.recorder", () => {
  it("cùng gợi ý máy quay với proof.limits", async () => {
    const tip = await (await caller(null)).tip.limits();
    const proof = await (await caller(alice)).proof.limits();
    expect(tip.clip.recorder).toEqual(proof.recorder);
    expect(tip.clip.recorder.height).toBeGreaterThan(0);
    expect(tip.clip.recorder.videoBitsPerSecond).toBeGreaterThan(0);
    expect(tip.clip).toMatchObject({ maxSeconds: proof.maxSeconds, maxBytes: proof.maxBytes });
  });
});

describe("6. notification.unreadCount", () => {
  it("chỉ đếm thông báo chưa đọc của chính mình", async () => {
    const a = await caller(alice);
    await expectCode((await caller(null)).notification.unreadCount(), "UNAUTHORIZED");
    expect(await a.notification.unreadCount()).toEqual({ count: 0 });
    await db.notification.createMany({
      data: [
        { userId: alice.id, kind: "tip_saved" },
        { userId: alice.id, kind: "post_comment" },
        { userId: alice.id, kind: "message", readAt: new Date() },
        { userId: bob.id, kind: "tip_saved" },
      ],
    });
    expect(await a.notification.unreadCount()).toEqual({ count: 2 });
    expect((await a.notification.list({})).unreadCount).toBe(2);
    await a.notification.markRead({});
    expect(await a.notification.unreadCount()).toEqual({ count: 0 });
    expect(await (await caller(bob)).notification.unreadCount()).toEqual({ count: 1 });
  });
});

describe("7. tác giả đề xuất có isFounding", () => {
  it("proposal.list / get trả tóm tắt tác giả đầy đủ", async () => {
    await db.user.update({ where: { id: alice.id }, data: { isFounding: true } });
    const p = await db.proposal.create({ data: { kind: "new_skill", authorId: alice.id, payload: { name: "Thổi sáo lá" } } });
    const b = await caller(bob);
    const list = await b.proposal.list({});
    expect(list.items.find((x) => x.id === p.id)!.author).toEqual({ handle: "alice", displayName: alice.displayName, avatarUrl: null, isFounding: true });
    const one = await b.proposal.get({ proposalId: p.id });
    expect(one.author).toMatchObject({ handle: "alice", isFounding: true });
  });
});

describe("8. recap.available", () => {
  it("cho biết kỳ có nội dung hay không mà KHÔNG ghi recap_view, không lưu ảnh chụp", async () => {
    const a = await caller(alice);
    const now = new Date(Date.now() + 7 * 3_600_000);
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1;
    await expectCode((await caller(null)).recap.available({ year, month }), "UNAUTHORIZED");
    await expectCode(a.recap.available({ year: 1999, month: 1 }), "BAD_REQUEST");
    expect(await a.recap.available({ year, month })).toEqual({ available: false, complete: false });
    expect(await a.recap.available({ year })).toEqual({ available: false, complete: false });
    // Kỳ chưa bắt đầu: không lỗi.
    expect(await a.recap.available({ year: year + 1, month: 1 })).toEqual({ available: false, complete: false });

    await practiceCheckIn(db, { userId: alice.id, skillId: skill.id });
    expect(await a.recap.available({ year, month })).toEqual({ available: true, complete: false });
    expect(await a.recap.available({ year })).toEqual({ available: true, complete: false });
    expect(await (await caller(bob)).recap.available({ year, month })).toEqual({ available: false, complete: false });

    // Kỳ đã khép: chưa có ảnh chụp → EXISTS; có ảnh chụp → đọc ảnh chụp.
    const past = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
    expect(await a.recap.available(past)).toEqual({ available: false, complete: true });
    await db.milestoneCheck.create({
      data: { userId: alice.id, skillLevelId: skill.levels.get(1)!.levelId, createdAt: new Date(Date.UTC(past.year, past.month - 1, 15)) },
    });
    expect(await a.recap.available(past)).toEqual({ available: true, complete: true });
    expect(await db.recap.count()).toBe(0);
    expect(await db.event.count({ where: { name: "recap_view" } })).toBe(0);

    // recap.month vẫn ghi recap_view và lưu ảnh chụp như cũ; available đọc lại đúng ảnh chụp đó.
    const full = await a.recap.month(past);
    expect(full.milestonesDone).toBe(1);
    expect(await db.event.count({ where: { name: "recap_view" } })).toBe(1);
    expect(await db.recap.count()).toBe(1);
    await db.milestoneCheck.deleteMany({ where: { userId: alice.id } });
    expect(await a.recap.available(past)).toEqual({ available: true, complete: true });
    expect(await db.event.count({ where: { name: "recap_view" } })).toBe(1);
  });
});

describe("9. admin.foundingMembers", () => {
  it("chỉ biên tập viên; liệt kê người đang mang nhãn, bỏ tài khoản đã xóa", async () => {
    await expectCode((await caller(null)).admin.foundingMembers(), "UNAUTHORIZED");
    await expectCode((await caller(alice)).admin.foundingMembers(), "FORBIDDEN");
    const e = await caller(editor);
    expect(await e.admin.foundingMembers()).toEqual({ items: [], total: 0 });
    await e.admin.setFounding({ handle: "bob_b", value: true });
    await e.admin.setFounding({ handle: "alice", value: true });
    const gone = await fx.user(db, { handle: "da_xoa" });
    await db.user.update({ where: { id: gone.id }, data: { isFounding: true, deletedAt: new Date() } });
    const list = await e.admin.foundingMembers();
    expect(list.total).toBe(2);
    expect(list.items.map((m) => [m.handle, m.userId, m.isFounding])).toEqual([
      ["alice", alice.id, true],
      ["bob_b", bob.id, true],
    ]);
    expect(Object.keys(list.items[0]!).sort()).toEqual(["avatarUrl", "createdAt", "displayName", "handle", "isFounding", "userId"]);
    await e.admin.setFounding({ userId: alice.id, value: false });
    expect((await e.admin.foundingMembers()).items.map((m) => m.handle)).toEqual(["bob_b"]);
  });
});

describe("10. tip.sitemap", () => {
  it("mọi mẹo công khai của mọi kỹ năng trong một truy vấn, mới nhất trước, có trần; mẹo ẩn / tác giả dưới 16 / kỹ năng ngừng bị loại", async () => {
    const cat = await fx.category(db);
    const other = await fx.skill(db, { categoryId: cat.id, slug: "gap-giay", name: "Gấp giấy" });
    const dead = await fx.skill(db, { categoryId: cat.id, slug: "da-ngung", name: "Đã ngừng" });
    const t0 = new Date("2026-11-01T00:00:00Z");
    const mk = (userId: string, skillId: string, min: number) => createTip(db, { userId, skillId, ...TIP, now: new Date(t0.getTime() + min * 60_000) });
    const a1 = await mk(alice.id, skill.id, 1);
    const b1 = await mk(bob.id, other.id, 2);
    const a2 = await mk(alice.id, other.id, 3);
    const hidden = await mk(alice.id, skill.id, 4);
    const onDead = await mk(bob.id, dead.id, 5);
    const kid = await fx.user(db);
    const kidTip = await mk(kid.id, skill.id, 6);
    await db.user.update({ where: { id: kid.id }, data: { ageBand: "u16" } });
    await db.post.update({ where: { id: hidden.tipId }, data: { deletedAt: new Date() } });
    await db.skill.update({ where: { id: dead.id }, data: { status: "archived" } });
    const edited = new Date("2026-11-20T00:00:00Z");
    await db.post.update({ where: { id: a1.tipId }, data: { editedAt: edited } });

    const guest = await caller(null);
    const all = await guest.tip.sitemap();
    expect(all.items).toEqual([
      { id: a2.tipId, skillSlug: "gap-giay", updatedAt: new Date(t0.getTime() + 3 * 60_000) },
      { id: b1.tipId, skillSlug: "gap-giay", updatedAt: new Date(t0.getTime() + 2 * 60_000) },
      { id: a1.tipId, skillSlug: "that-nut-day", updatedAt: edited },
    ]);
    const ids = all.items.map((t) => t.id);
    for (const gone of [hidden.tipId, onDead.tipId, kidTip.tipId]) expect(ids).not.toContain(gone);
    expect((await guest.tip.sitemap({ limit: 2 })).items.map((t) => t.id)).toEqual([a2.tipId, b1.tipId]);
    await expectCode(guest.tip.sitemap({ limit: 2001 }), "BAD_REQUEST");
    await expectCode(guest.tip.sitemap({ limit: 0 }), "BAD_REQUEST");
  });
});
