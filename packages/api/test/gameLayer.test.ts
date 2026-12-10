/**
 * "Sổ tay thám hiểm" — router: bạn đồng hành (D101), thẻ nhân vật (D102), áo khoác huy hiệu (D104),
 * bản đồ đường mòn (D105), sự kiện analytics (D106).
 */
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkMilestone, clearLearnerStatsCache, clearSkillMapCache } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb, type FxSkill } from "@skillverse/domain/testing";
import { appRouter, createCallerFactory, createContext, createSessionFor, getSessionUser, publicReadLimiter, type SessionUser } from "../src";
import { MemoryStorage } from "./helpers";

const db = getTestDb();
const storage = new MemoryStorage();
const createCaller = createCallerFactory(appRouter);
const caller = async (user: SessionUser | null) => createCaller(await createContext({ db, user, storage, ip: null }));

let lua: FxSkill;
let trai: FxSkill;
let len: FxSkill;
let alice: SessionUser;
let bob: SessionUser;
let kid: SessionUser;
let editor: SessionUser;

async function viewer(userId: string): Promise<SessionUser> {
  return (await getSessionUser(db, (await createSessionFor(db, userId)).sessionToken))!;
}

async function expectCode(p: Promise<unknown>, code: TRPCError["code"]) {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof TRPCError && e.code === code);
}

beforeAll(async () => {
  await resetDb(db);
  clearLearnerStatsCache();
  clearSkillMapCache();
  publicReadLimiter.reset();
  const sinhTon = await fx.category(db, { slug: "sinh-ton", name: "Sinh tồn" });
  const thuCong = await fx.category(db, { slug: "thu-cong", name: "Thủ công" });
  lua = await fx.skill(db, { categoryId: sinhTon.id, slug: "nhom-lua", name: "Nhóm lửa" });
  trai = await fx.skill(db, { categoryId: sinhTon.id, slug: "dung-trai", name: "Dựng trại" });
  len = await fx.skill(db, { categoryId: thuCong.id, slug: "dan-len", name: "Đan len" });
  await fx.edge(db, lua.id, trai.id, 1);
  editor = await viewer((await fx.user(db, { handle: "bientap", isEditor: true })).id);
  alice = await viewer((await fx.user(db, { handle: "alice" })).id);
  bob = await viewer((await fx.user(db, { handle: "bob_b" })).id);
  kid = await viewer((await fx.user(db, { handle: "be_nho", ageBand: "u16" })).id);
  // alice: nhom-lua đã xác thực 2 + tự đánh dấu mốc 3; dan-len tự đánh dấu mốc 1.
  await fx.setUserSkillLevel(db, alice.id, lua.id, 2);
  await checkMilestone(db, { userId: alice.id, skillLevelId: lua.levels.get(3)!.levelId });
  await checkMilestone(db, { userId: alice.id, skillLevelId: len.levels.get(1)!.levelId });
  await checkMilestone(db, { userId: kid.id, skillLevelId: lua.levels.get(1)!.levelId });
});

afterAll(async () => {
  await closeTestDb();
});

describe("companion.*", () => {
  it("cần đăng nhập; chọn, đổi, đặt tên; Zod chặn loài / tên xấu", async () => {
    const guest = await caller(null);
    await expectCode(guest.companion.me(), "UNAUTHORIZED");
    await expectCode(guest.companion.choose({ species: "soc" }), "UNAUTHORIZED");
    await expectCode(guest.companion.rename({ name: "Bông" }), "UNAUTHORIZED");

    const a = await caller(alice);
    expect(await a.companion.me()).toBeNull();
    await expectCode(a.companion.rename({ name: "Bông" }), "PRECONDITION_FAILED");
    await expectCode(a.companion.choose({ species: "rong" as never }), "BAD_REQUEST");
    await expectCode(a.companion.choose({ species: "soc", name: "https://x.vn" }), "BAD_REQUEST");
    await expectCode(a.companion.choose({ species: "soc", name: "<b>x</b>" }), "BAD_REQUEST");

    const chosen = await a.companion.choose({ species: "tac_ke", name: "  Lửa  Nhỏ " });
    expect(chosen).toMatchObject({
      species: "tac_ke",
      speciesName: "Tắc kè",
      name: "Lửa Nhỏ",
      stage: 2, // 3 + 1 = 4 mốc
      mood: "celebrating", // vừa tự đánh dấu mốc
      accessories: ["la_ban"], // chỉ sinh-ton có mốc đã xác thực
      milestonesDone: 4,
      nextStageAt: 8,
    });
    expect((await a.companion.choose({ species: "cu_meo" })).name).toBe("Lửa Nhỏ");
    expect((await a.companion.rename({ name: "Mắt Tròn" })).name).toBe("Mắt Tròn");
    expect((await a.companion.rename({ name: "" })).name).toBeNull();
    expect(await a.companion.me()).toMatchObject({ species: "cu_meo", name: null, stage: 2 });
    // Sự kiện server: chọn lần đầu + đổi loài.
    expect(await db.event.count({ where: { name: "companion_choose", userId: alice.id } })).toBe(2);
    // bob không bị ảnh hưởng.
    expect(await (await caller(bob)).companion.me()).toBeNull();
  });

  it("bản gọn trên profile.me / byHandle và danh sách người học; hồ sơ người dưới 16 tuổi vẫn ẩn", async () => {
    const a = await caller(alice);
    const guest = await caller(null);
    const compact = { species: "cu_meo", name: null, stage: 2, mood: "celebrating", accessories: ["la_ban"] };
    expect((await a.profile.me()).companion).toEqual(compact);
    expect((await guest.profile.byHandle({ handle: "alice" })).companion).toEqual(compact);
    expect((await guest.profile.byHandle({ handle: "bob_b" })).companion).toBeNull();
    const learners = await guest.skill.learners({ skillSlug: "nhom-lua" });
    expect(learners.items.find((i) => i.handle === "alice")?.companion).toEqual({ species: "cu_meo", stage: 2 });

    const k = await caller(kid);
    await k.companion.choose({ species: "soc", name: "Bi" });
    expect((await k.profile.me()).companion).toMatchObject({ species: "soc", name: "Bi" });
    await expectCode(guest.profile.byHandle({ handle: "be_nho" }), "NOT_FOUND");
    await expectCode((await caller(bob)).profile.byHandle({ handle: "be_nho" }), "NOT_FOUND");
    expect(learners.items.some((i) => i.handle === "be_nho")).toBe(false);
  });
});

describe("character.me + profile.byHandle.character", () => {
  it("chỉ số theo danh mục, nghề, hành trình; khách xem qua hồ sơ công khai", async () => {
    await expectCode((await caller(null)).character.me(), "UNAUTHORIZED");
    const mine = await (await caller(alice)).character.me();
    expect(mine.stats.map((s) => [s.categorySlug, s.done, s.verified, s.total])).toEqual([
      ["sinh-ton", 3, 2, 10],
      ["thu-cong", 1, 0, 5],
    ]);
    expect(mine.stats.every((s) => s.score >= 1 && s.score <= 100)).toBe(true);
    expect(mine.stats[0]!.score).toBeGreaterThan(mine.stats[1]!.score);
    expect(mine.class).toMatchObject({ primaryCategory: "sinh-ton" });
    expect(["tho_rung", "tho_rung__nghe_nhan"]).toContain(mine.class.key);
    expect(mine.journey).toMatchObject({ skillsStarted: 2, milestonesDone: 4, verifiedCount: 2 });
    expect((await (await caller(null)).profile.byHandle({ handle: "alice" })).character).toEqual(mine);
    const fresh = await (await caller(bob)).character.me();
    expect(fresh.class).toEqual({ key: "linh_moi", title: "Lính mới", primaryCategory: null, secondaryCategory: null });
  });
});

describe("profile.patches", () => {
  it("công khai; verified / self; người dưới 16 tuổi chỉ chính họ + biên tập viên", async () => {
    const guest = await caller(null);
    const page = await guest.profile.patches({ handle: "alice" });
    expect(page.totals).toEqual({ skills: 2, patches: 4, verified: 2 });
    const fire = page.items.find((g) => g.skill.slug === "nhom-lua")!;
    expect(fire.skill).toMatchObject({ name: "Nhóm lửa", category: { slug: "sinh-ton", name: "Sinh tồn" } });
    expect(fire.patches.map((p) => [p.level, p.state])).toEqual([[1, "verified"], [2, "verified"], [3, "self"]]);
    expect(fire.patches.every((p) => p.at instanceof Date)).toBe(true);
    expect(JSON.stringify(page)).not.toMatch(/@test\.skillverse\.local/);

    const first = await guest.profile.patches({ handle: "alice", limit: 1 });
    expect(first.items).toHaveLength(1);
    const second = await guest.profile.patches({ handle: "alice", limit: 1, cursor: first.nextCursor! });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(new Set([first.items[0]!.skill.slug, second.items[0]!.skill.slug]).size).toBe(2);

    await expectCode(guest.profile.patches({ handle: "alice", limit: 31 }), "BAD_REQUEST");
    await expectCode(guest.profile.patches({ handle: "alice", cursor: "sai" }), "BAD_REQUEST");
    await expectCode(guest.profile.patches({ handle: "khong_co_ai" }), "NOT_FOUND");
    await expectCode(guest.profile.patches({ handle: "be_nho" }), "NOT_FOUND");
    await expectCode((await caller(bob)).profile.patches({ handle: "be_nho" }), "NOT_FOUND");
    expect((await (await caller(kid)).profile.patches({ handle: "be_nho" })).totals.patches).toBe(1);
    expect((await (await caller(editor)).profile.patches({ handle: "be_nho" })).totals.patches).toBe(1);
    expect((await guest.profile.patches({ handle: "bob_b" })).items).toEqual([]);
  });
});

describe("skill.map", () => {
  it("công khai, tất định; trạng thái theo người xem khớp skill.tree", async () => {
    const guest = await caller(null);
    const one = await guest.skill.map();
    clearSkillMapCache();
    const two = await guest.skill.map();
    expect(two).toEqual(one);
    expect(one.regions.map((r) => r.slug)).toEqual(["sinh-ton", "thu-cong"]);
    const region = one.regions[0]!;
    expect(region.trails).toEqual([{ from: "nhom-lua", to: "dung-trai", requiredLevel: 1 }]);
    expect(region.skills.map((s) => [s.slug, s.depth, s.unlocked, s.selfLevel, s.verifiedLevel])).toEqual([
      ["nhom-lua", 0, true, 0, 0],
      ["dung-trai", 1, false, 0, 0],
    ]);

    const a = await caller(alice);
    const mine = await a.skill.map();
    const tree = await a.skill.tree({ categorySlug: "sinh-ton" });
    const mineRegion = mine.regions[0]!;
    for (const n of tree.nodes) {
      expect(mineRegion.skills.find((s) => s.slug === n.slug)).toMatchObject({
        selfLevel: n.selfLevel,
        verifiedLevel: n.level,
        maxLevel: n.maxLevel,
        unlocked: n.state !== "locked",
      });
    }
    expect(mineRegion.skills.find((s) => s.slug === "nhom-lua")).toMatchObject({ selfLevel: 3, verifiedLevel: 2 });
    expect(mineRegion.skills.find((s) => s.slug === "dung-trai")).toMatchObject({ unlocked: true });
    expect(mineRegion.skills.map((s) => [s.slug, s.x, s.y])).toEqual(region.skills.map((s) => [s.slug, s.x, s.y]));
  });
});

describe("analytics.track", () => {
  it("nhận character_view; companion_choose cũng nằm trong danh sách", async () => {
    const guest = await caller(null);
    expect(await guest.analytics.track({ name: "character_view", anonId: "anon_game_layer_0001", props: { own: true } })).toEqual({ ok: true });
    expect(await db.event.count({ where: { name: "character_view" } })).toBe(1);
  });
});
