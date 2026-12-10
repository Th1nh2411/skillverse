/**
 * "Sổ tay thám hiểm" (D101–D106): bạn đồng hành (giai đoạn, tâm trạng không bao giờ tiêu cực, phụ kiện), thẻ nhân vật
 * (điểm đơn điệu, bảng nghề kể cả hòa điểm), áo khoác huy hiệu (quyền xem), bản đồ đường mòn (bố cục tất định).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMPANION_MOODS } from "@skillverse/validation";
import {
  characterScore,
  checkMilestone,
  chooseCompanion,
  clearSkillMapCache,
  companionMood,
  companionNextStageAt,
  companionStage,
  deriveAccessories,
  deriveClass,
  DomainError,
  getCharacter,
  getCharacterRules,
  getCompanionRules,
  getMyCharacter,
  getMyCompanion,
  getProfile,
  getProfilePatches,
  getSkillMap,
  getSkillTree,
  hasWeeklyActivity,
  isoWeekStartVn,
  layoutRegion,
  listLearners,
  loadSkillProgress,
  renameCompanion,
  seededUnit,
  type CharacterRules,
  type CompanionRules,
} from "../src";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "../src/testing";
import { NOW } from "./helpers";

const db = getTestDb();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let cRules: CharacterRules;
let pRules: CompanionRules;
let cats: Record<"sinh-ton" | "thu-cong" | "ky-nang-di" | "the-chat", { id: string; slug: string }>;
let lua: FxSkill; // sinh-ton, gốc
let trai: FxSkill; // sinh-ton, con của lua (cần mốc 2)
let nuoc: FxSkill; // sinh-ton, gốc
let len: FxSkill; // thu-cong
let tro: FxSkill; // ky-nang-di
let chay: FxSkill; // the-chat
let cu: FxSkill; // sinh-ton, đã ngừng (archived)

const lvId = (s: FxSkill, l: number) => s.levels.get(l)!.levelId;

async function tick(userId: string, skill: FxSkill, upTo: number, at: Date = NOW) {
  for (let l = 1; l <= upTo; l++) await checkMilestone(db, { userId, skillLevelId: lvId(skill, l), now: at });
}

async function expectDomain(p: Promise<unknown>, code: DomainError["code"]) {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code);
}

beforeAll(async () => {
  await resetDb(db);
  clearSkillMapCache();
  const mk = (slug: string, name: string) => fx.category(db, { slug, name });
  cats = {
    "sinh-ton": await mk("sinh-ton", "Sinh tồn"),
    "thu-cong": await mk("thu-cong", "Thủ công"),
    "ky-nang-di": await mk("ky-nang-di", "Kỹ năng dị"),
    "the-chat": await mk("the-chat", "Thể chất"),
  };
  lua = await fx.skill(db, { categoryId: cats["sinh-ton"].id, slug: "nhom-lua", name: "Nhóm lửa" });
  trai = await fx.skill(db, { categoryId: cats["sinh-ton"].id, slug: "dung-trai", name: "Dựng trại" });
  nuoc = await fx.skill(db, { categoryId: cats["sinh-ton"].id, slug: "loc-nuoc", name: "Lọc nước" });
  cu = await fx.skill(db, { categoryId: cats["sinh-ton"].id, slug: "ky-nang-cu", name: "Kỹ năng cũ", status: "archived" });
  len = await fx.skill(db, { categoryId: cats["thu-cong"].id, slug: "dan-len", name: "Đan len" });
  tro = await fx.skill(db, { categoryId: cats["ky-nang-di"].id, slug: "tung-hung", name: "Tung hứng" });
  chay = await fx.skill(db, { categoryId: cats["the-chat"].id, slug: "chay-bo", name: "Chạy bộ" });
  await fx.edge(db, lua.id, trai.id, 2);
  cRules = await getCharacterRules(db);
  pRules = await getCompanionRules(db);
});

afterAll(async () => {
  await closeTestDb();
});

// ---------------------------------------------------------------------------
// Bạn đồng hành
// ---------------------------------------------------------------------------

describe("companion — giai đoạn", () => {
  it("ngưỡng mặc định trong app_config là [0, 3, 8, 15, 25]", () => {
    expect(pRules.stage_thresholds).toEqual([0, 3, 8, 15, 25]);
  });

  it("giai đoạn 1..5 theo tổng số mốc đã làm, đúng tại từng ngưỡng", () => {
    const t = [0, 3, 8, 15, 25];
    const cases: Array<[number, number]> = [[0, 1], [2, 1], [3, 2], [7, 2], [8, 3], [14, 3], [15, 4], [24, 4], [25, 5], [1000, 5]];
    for (const [done, stage] of cases) expect(companionStage(done, t), `done=${done}`).toBe(stage);
  });

  it("không bao giờ dưới 1 hay trên 5, kể cả khi cấu hình lạ", () => {
    expect(companionStage(0, [])).toBe(1);
    expect(companionStage(0, [5, 10])).toBe(1);
    expect(companionStage(99, [0, 1, 2, 3, 4, 5, 6, 7])).toBe(5);
    expect(companionStage(4, [25, 0, 15, 3, 8])).toBe(2); // ngưỡng không theo thứ tự vẫn đúng
  });

  it("nextStageAt = ngưỡng kế tiếp, null ở giai đoạn cuối", () => {
    const t = [0, 3, 8, 15, 25];
    expect(companionNextStageAt(0, t)).toBe(3);
    expect(companionNextStageAt(8, t)).toBe(15);
    expect(companionNextStageAt(25, t)).toBeNull();
  });

  it("giai đoạn suy ra từ mốc tự đánh dấu + đã xác thực trên mọi kỹ năng; không lưu trong bảng", async () => {
    const u = await fx.user(db);
    const first = await chooseCompanion(db, { userId: u.id, species: "soc", name: "  Hạt   Dẻ ", now: NOW });
    expect(first).toMatchObject({ species: "soc", speciesName: "Sóc", name: "Hạt Dẻ", stage: 1, milestonesDone: 0, nextStageAt: 3 });
    await tick(u.id, lua, 2);
    await fx.setUserSkillLevel(db, u.id, len.id, 1); // 1 mốc đã xác thực
    expect(await getMyCompanion(db, { userId: u.id, now: NOW })).toMatchObject({ stage: 2, milestonesDone: 3, nextStageAt: 8 });
    await tick(u.id, tro, 5);
    expect(await getMyCompanion(db, { userId: u.id, now: NOW })).toMatchObject({ stage: 3, milestonesDone: 8, nextStageAt: 15 });
    // Mốc ở kỹ năng đã ngừng không tính.
    await fx.setUserSkillLevel(db, u.id, cu.id, 5);
    expect((await getMyCompanion(db, { userId: u.id, now: NOW }))?.milestonesDone).toBe(8);
    // Ngưỡng đọc từ app_config.
    await setConfig(db, "companion_rules", { ...pRules, stage_thresholds: [0, 1, 2, 3, 4] });
    expect((await getMyCompanion(db, { userId: u.id, now: NOW }))?.stage).toBe(5);
    await setConfig(db, "companion_rules", pRules);
    const cols = await db.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'companions' ORDER BY column_name`;
    expect(cols.map((c) => c.column_name)).toEqual(["chosen_at", "name", "species", "updated_at", "user_id"]);
  });
});

describe("companion — tâm trạng không bao giờ tiêu cực", () => {
  it("hàm thuần chỉ trả celebrating | resting | idle", () => {
    for (const recentWin of [true, false]) {
      for (const restWeek of [true, false]) expect(COMPANION_MOODS).toContain(companionMood({ recentWin, restWeek }));
    }
    expect(companionMood({ recentWin: true, restWeek: true })).toBe("celebrating");
    expect(companionMood({ recentWin: false, restWeek: true })).toBe("resting");
    expect(companionMood({ recentWin: false, restWeek: false })).toBe("idle");
    expect(COMPANION_MOODS).toEqual(["celebrating", "resting", "idle"]);
  });

  it("vừa tự đánh dấu mốc → celebrating trong 24 giờ, sau đó idle — bỏ bê cả năm vẫn chỉ là idle", async () => {
    const u = await fx.user(db);
    await chooseCompanion(db, { userId: u.id, species: "rua", now: NOW });
    expect((await getMyCompanion(db, { userId: u.id, now: NOW }))?.mood).toBe("idle");
    await tick(u.id, nuoc, 1, NOW);
    expect((await getMyCompanion(db, { userId: u.id, now: new Date(NOW.getTime() + HOUR) }))?.mood).toBe("celebrating");
    expect((await getMyCompanion(db, { userId: u.id, now: new Date(NOW.getTime() + 25 * HOUR) }))?.mood).toBe("idle");
    const yearLater = await getMyCompanion(db, { userId: u.id, now: new Date(NOW.getTime() + 365 * DAY) });
    expect(yearLater?.mood).toBe("idle");
    // Giai đoạn không tụt khi lâu không vào.
    expect(yearLater?.stage).toBe(1);
    expect(yearLater?.milestonesDone).toBe(1);
  });

  it("mốc được xác thực hoặc mẹo vừa đăng cũng → celebrating; bằng chứng đang chờ thì không", async () => {
    const a = await fx.user(db);
    await chooseCompanion(db, { userId: a.id, species: "ech", now: NOW });
    await fx.proof(db, { userId: a.id, skill: lua, targetLevel: 1, status: "pending" });
    expect((await getMyCompanion(db, { userId: a.id, now: new Date() }))?.mood).toBe("idle");
    await fx.proof(db, { userId: a.id, skill: lua, targetLevel: 1, status: "passed" }); // decidedAt = bây giờ
    expect((await getMyCompanion(db, { userId: a.id, now: new Date() }))?.mood).toBe("celebrating");

    const b = await fx.user(db);
    await chooseCompanion(db, { userId: b.id, species: "chon", now: NOW });
    await db.post.create({ data: { authorId: b.id, skillId: lua.id, kind: "tip", title: "Mẹo", body: "Thử", createdAt: NOW } });
    expect((await getMyCompanion(db, { userId: b.id, now: new Date(NOW.getTime() + 2 * HOUR) }))?.mood).toBe("celebrating");
    await db.post.updateMany({ where: { authorId: b.id }, data: { deletedAt: NOW } });
    expect((await getMyCompanion(db, { userId: b.id, now: new Date(NOW.getTime() + 2 * HOUR) }))?.mood).toBe("idle");
  });

  it("tuần nghỉ của nhịp tuần (D95) → resting, khi DB có bảng weekly_activity", async () => {
    if (!(await hasWeeklyActivity(db))) return;
    const u = await fx.user(db);
    await chooseCompanion(db, { userId: u.id, species: "cu_meo", now: NOW });
    // Có luyện hai tuần trước, tuần trước trống (được tha), tuần này chưa luyện.
    const twoWeeksAgo = new Date(isoWeekStartVn(NOW).getTime() - 14 * DAY).toISOString().slice(0, 10);
    await db.$executeRaw`INSERT INTO weekly_activity (user_id, iso_week_start) VALUES (${u.id}::uuid, ${twoWeeksAgo}::date)`;
    expect((await getMyCompanion(db, { userId: u.id, now: NOW }))?.mood).toBe("resting");
    // Nhịp đã đứt hẳn (ba tuần trống) → idle, không có trạng thái "buồn".
    expect((await getMyCompanion(db, { userId: u.id, now: new Date(NOW.getTime() + 21 * DAY) }))?.mood).toBe("idle");
  });
});

describe("companion — phụ kiện", () => {
  it("hàm thuần: khăn sáng lập trước, rồi mỗi danh mục có mốc đã xác thực; khóa lạ bị bỏ", () => {
    const rules = {
      founding_accessory: "khan_sang_lap",
      category_accessories: { "sinh-ton": "la_ban", "thu-cong": "tui_kim_chi", "the-chat": "bang_tran", la: "kiem_vang" },
    };
    expect(deriveAccessories({ isFounding: false, verifiedCategorySlugs: [] }, rules)).toEqual([]);
    expect(deriveAccessories({ isFounding: true, verifiedCategorySlugs: [] }, rules)).toEqual(["khan_sang_lap"]);
    expect(deriveAccessories({ isFounding: true, verifiedCategorySlugs: ["thu-cong", "sinh-ton", "sinh-ton", "la", "khac"] }, rules)).toEqual([
      "khan_sang_lap",
      "la_ban",
      "tui_kim_chi",
    ]);
    expect(deriveAccessories({ isFounding: true, verifiedCategorySlugs: ["sinh-ton"] }, {})).toEqual([]);
  });

  it("chỉ mốc ĐÃ XÁC THỰC mới cho phụ kiện danh mục; isFounding cho khăn", async () => {
    const u = await fx.user(db);
    await chooseCompanion(db, { userId: u.id, species: "tac_ke", now: NOW });
    await tick(u.id, len, 3); // chỉ tự đánh dấu
    expect((await getMyCompanion(db, { userId: u.id, now: NOW }))?.accessories).toEqual([]);
    await fx.setUserSkillLevel(db, u.id, lua.id, 1);
    await fx.setUserSkillLevel(db, u.id, chay.id, 2);
    expect((await getMyCompanion(db, { userId: u.id, now: NOW }))?.accessories).toEqual(["la_ban", "bang_tran"]);
    await db.user.update({ where: { id: u.id }, data: { isFounding: true } });
    expect((await getMyCompanion(db, { userId: u.id, now: NOW }))?.accessories).toEqual(["khan_sang_lap", "la_ban", "bang_tran"]);
    const pub = await getProfile(db, { handle: u.handle, viewerId: null });
    expect(pub.companion).toMatchObject({ species: "tac_ke", name: null, stage: 2, accessories: ["khan_sang_lap", "la_ban", "bang_tran"] });
    expect(Object.keys(pub.companion!).sort()).toEqual(["accessories", "mood", "name", "species", "stage"]);
  });
});

describe("companion — chọn, đổi, đặt tên", () => {
  it("đổi loài giữ tên; name null xóa tên; ghi companion_choose khi chọn lần đầu / đổi loài", async () => {
    const u = await fx.user(db);
    expect(await getMyCompanion(db, { userId: u.id })).toBeNull();
    expect((await getProfile(db, { userId: u.id, viewerId: u.id })).companion).toBeNull();
    await expectDomain(renameCompanion(db, { userId: u.id, name: "Bông" }), "PRECONDITION_FAILED");
    await chooseCompanion(db, { userId: u.id, species: "soc", name: "Bông", now: NOW });
    const changed = await chooseCompanion(db, { userId: u.id, species: "rua", now: NOW });
    expect(changed).toMatchObject({ species: "rua", speciesName: "Rùa", name: "Bông" });
    await chooseCompanion(db, { userId: u.id, species: "rua", name: "Bông Xù", now: NOW }); // cùng loài → không ghi sự kiện
    expect((await renameCompanion(db, { userId: u.id, name: null })).name).toBeNull();
    expect((await renameCompanion(db, { userId: u.id, name: "Mai-Rùa 2" })).name).toBe("Mai-Rùa 2");
    const events = await db.event.findMany({ where: { userId: u.id, name: "companion_choose" }, orderBy: { createdAt: "asc" } });
    expect(events.map((e) => (e.props as { species: string }).species).sort()).toEqual(["rua", "soc"]);
    expect(await db.companion.count({ where: { userId: u.id } })).toBe(1);
  });

  it("từ chối loài lạ, tên có liên kết / HTML / quá dài; tài khoản bị khóa không chọn được", async () => {
    const u = await fx.user(db);
    await expectDomain(chooseCompanion(db, { userId: u.id, species: "rong" }), "BAD_REQUEST");
    for (const bad of ["http://x.vn", "www.x.vn", "<b>Bông</b>", "a@b.co", "x".repeat(21), "---"]) {
      await expectDomain(chooseCompanion(db, { userId: u.id, species: "soc", name: bad }), "BAD_REQUEST");
    }
    expect(await db.companion.count({ where: { userId: u.id } })).toBe(0);
    const banned = await fx.user(db, { status: "banned" });
    await expectDomain(chooseCompanion(db, { userId: banned.id, species: "soc" }), "FORBIDDEN");
  });

  it("không đụng level, XP, uy tín", async () => {
    const u = await fx.user(db);
    await fx.setUserSkillLevel(db, u.id, lua.id, 2);
    const before = await db.user.findUniqueOrThrow({ where: { id: u.id }, select: { totalXp: true, reputation: true, accountLevel: true } });
    await chooseCompanion(db, { userId: u.id, species: "ech", name: "Ộp" });
    await renameCompanion(db, { userId: u.id, name: "Ộp Ộp" });
    expect(await db.user.findUniqueOrThrow({ where: { id: u.id }, select: { totalXp: true, reputation: true, accountLevel: true } })).toEqual(before);
    expect((await db.userSkill.findUniqueOrThrow({ where: { userId_skillId: { userId: u.id, skillId: lua.id } } })).level).toBe(2);
    expect(await db.xpLedger.count({ where: { userId: u.id } })).toBe(0);
    expect(await db.reputationEvent.count({ where: { userId: u.id } })).toBe(0);
  });

  it("danh sách người học kèm loài + giai đoạn (không tên, không tâm trạng)", async () => {
    const withPet = await fx.user(db);
    const noPet = await fx.user(db);
    await tick(withPet.id, chay, 3);
    await tick(noPet.id, chay, 1);
    await chooseCompanion(db, { userId: withPet.id, species: "cu_meo", name: "Đêm" });
    const page = await listLearners(db, { skillSlug: chay.slug });
    const row = (h: string) => page.items.find((i) => i.handle === h);
    expect(row(withPet.handle)?.companion).toEqual({ species: "cu_meo", stage: 2 });
    expect(row(noPet.handle)?.companion).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Thẻ nhân vật
// ---------------------------------------------------------------------------

const st = (categorySlug: string, score: number, verified = 0, done = Math.max(1, verified)) => ({ categorySlug, score, verified, done });

describe("character — điểm danh mục", () => {
  it("0 khi chưa làm gì, 100 khi đủ points_for_max, cùng thang cho mọi cỡ danh mục", () => {
    expect(characterScore({ done: 0, verified: 0, total: 50 }, cRules)).toBe(0);
    expect(characterScore({ done: 50, verified: 50, total: 50 }, cRules)).toBe(100);
    const full = Math.ceil(cRules.points_for_max / cRules.verified_weight);
    expect(characterScore({ done: full, verified: full, total: full }, cRules)).toBe(100);
    expect(characterScore({ done: full - 1, verified: full - 1, total: full }, cRules)).toBeLessThan(100);
    // Cỡ danh mục không làm đổi điểm: 5 mốc đã xác thực ở danh mục 5 mốc = ở danh mục 50 mốc.
    expect(characterScore({ done: 5, verified: 5, total: 5 }, cRules)).toBe(characterScore({ done: 5, verified: 5, total: 50 }, cRules));
    expect(characterScore({ done: 5, verified: 5, total: 5 }, { self_weight: 1, verified_weight: 2, points_for_max: 60, exponent: 0.6 })).toBe(34);
    expect(characterScore({ done: 3, verified: 0, total: 0 }, cRules)).toBe(0);
    expect(characterScore({ done: 1, verified: 0, total: 50 }, cRules)).toBeGreaterThanOrEqual(1);
  });

  it("đơn điệu: thêm mốc hoặc xác thực mốc không bao giờ làm giảm điểm; xác thực có trọng số cao hơn", () => {
    for (const total of [5, 20, 50]) {
      for (let done = 0; done <= total; done++) {
        for (let verified = 0; verified <= done; verified++) {
          const s = characterScore({ done, verified, total }, cRules);
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s).toBeLessThanOrEqual(100);
          if (done < total) expect(characterScore({ done: done + 1, verified, total }, cRules)).toBeGreaterThanOrEqual(s);
          if (verified < done) expect(characterScore({ done, verified: verified + 1, total }, cRules)).toBeGreaterThanOrEqual(s);
        }
      }
    }
    expect(characterScore({ done: 6, verified: 6, total: 50 }, cRules)).toBeGreaterThan(characterScore({ done: 6, verified: 0, total: 50 }, cRules));
    // Cấu hình ngược (xác thực nhẹ hơn tự đánh dấu) vẫn không làm giảm điểm khi xác thực.
    const odd = { ...cRules, self_weight: 3, verified_weight: 1 };
    expect(characterScore({ done: 4, verified: 4, total: 20 }, odd)).toBeGreaterThanOrEqual(characterScore({ done: 4, verified: 0, total: 20 }, odd));
  });
});

describe("character — bảng nghề", () => {
  it("chưa có mốc nào → Lính mới", () => {
    expect(deriveClass([], cRules)).toEqual({ key: "linh_moi", title: "Lính mới", primaryCategory: null, secondaryCategory: null });
    expect(deriveClass([{ categorySlug: "sinh-ton", score: 0, verified: 0, done: 0 }], cRules).key).toBe("linh_moi");
  });

  it("một danh mục nổi trội → nghề của danh mục đó", () => {
    const table: Array<[string, string, string]> = [
      ["sinh-ton", "tho_rung", "Thợ rừng"],
      ["thu-cong", "nghe_nhan", "Nghệ nhân"],
      ["ky-nang-di", "lam_tro", "Người lắm trò"],
      ["the-chat", "ben_bi", "Người bền bỉ"],
    ];
    for (const [slug, key, title] of table) {
      expect(deriveClass([st(slug, 45, 3)], cRules)).toEqual({ key, title, primaryCategory: slug, secondaryCategory: null });
    }
    // Danh mục thứ hai quá yếu (dưới pair_min_score, hoặc dưới pair_ratio × điểm đầu) → vẫn nghề đơn.
    expect(deriveClass([st("sinh-ton", 45, 3), st("thu-cong", 19, 1)], cRules).key).toBe("tho_rung");
    expect(deriveClass([st("sinh-ton", 80, 9), st("thu-cong", 30, 2)], cRules).key).toBe("tho_rung");
  });

  it("hai danh mục mạnh → nghề ghép theo thứ tự mạnh trước", () => {
    expect(deriveClass([st("sinh-ton", 60, 5), st("thu-cong", 40, 3)], cRules)).toEqual({
      key: "tho_rung__nghe_nhan",
      title: "Thợ rừng khéo tay",
      primaryCategory: "sinh-ton",
      secondaryCategory: "thu-cong",
    });
    expect(deriveClass([st("sinh-ton", 40, 3), st("thu-cong", 60, 5)], cRules).title).toBe("Nghệ nhân mê rừng");
    expect(deriveClass([st("the-chat", 50, 4), st("ky-nang-di", 45, 3)], cRules).title).toBe("Người bền bỉ lắm trò");
    expect(deriveClass([st("ky-nang-di", 50, 4), st("the-chat", 45, 3)], cRules)).toMatchObject({ key: "lam_tro__ben_bi", title: "Người lắm trò bền bỉ" });
  });

  it("rộng: ≥ 3 danh mục đạt broad_min_score → Người đa tài", () => {
    const broad = [st("sinh-ton", 60, 5), st("thu-cong", 25, 2), st("the-chat", 20, 1)];
    expect(deriveClass(broad, cRules)).toEqual({ key: "da_tai", title: "Người đa tài", primaryCategory: null, secondaryCategory: null });
    // Danh mục thứ ba chưa đủ điểm → chưa "đa tài".
    expect(deriveClass([st("sinh-ton", 60, 5), st("thu-cong", 40, 2), st("the-chat", 19, 1)], cRules).key).toBe("tho_rung__nghe_nhan");
  });

  it("hòa điểm: tất định, không phụ thuộc thứ tự đầu vào", () => {
    // Hòa hoàn toàn → theo tie_order (sinh-ton, thu-cong, ky-nang-di, the-chat).
    const a = st("sinh-ton", 40, 3, 4);
    const b = st("thu-cong", 40, 3, 4);
    expect(deriveClass([a, b], cRules).title).toBe("Thợ rừng khéo tay");
    expect(deriveClass([b, a], cRules).title).toBe("Thợ rừng khéo tay");
    const c = st("the-chat", 33, 2, 2);
    const d = st("ky-nang-di", 33, 2, 2);
    expect(deriveClass([c, d], cRules).key).toBe("lam_tro__ben_bi");
    expect(deriveClass([d, c], cRules).key).toBe("lam_tro__ben_bi");
    // Hòa điểm nhưng khác số mốc đã xác thực → nhiều mốc xác thực hơn đứng đầu.
    expect(deriveClass([st("sinh-ton", 40, 2, 6), st("thu-cong", 40, 5, 5)], cRules).title).toBe("Nghệ nhân mê rừng");
    // Hòa điểm và mốc xác thực → nhiều mốc đã làm hơn đứng đầu.
    expect(deriveClass([st("sinh-ton", 40, 2, 3), st("the-chat", 40, 2, 7)], cRules).title).toBe("Người bền bỉ mê rừng");
    // Danh mục ngoài tie_order hòa nhau → theo slug.
    const rules = { ...cRules, categories: { ...cRules.categories, zeta: { key: "z", title: "Z", suffix: "z" }, alpha: { key: "a", title: "A", suffix: "a" } } };
    expect(deriveClass([st("zeta", 30, 1), st("alpha", 30, 1)], rules).key).toBe("a__z");
  });

  it("danh mục lạ đứng đầu → fallback; pair_overrides đặt tên riêng; bảng đọc từ app_config", async () => {
    expect(deriveClass([st("nau-an", 50, 4)], cRules)).toEqual({
      key: "nha_tham_hiem",
      title: "Nhà thám hiểm",
      primaryCategory: "nau-an",
      secondaryCategory: null,
    });
    // Danh mục thứ hai lạ → nghề đơn của danh mục đầu.
    expect(deriveClass([st("sinh-ton", 50, 4), st("nau-an", 45, 3)], cRules).key).toBe("tho_rung");
    const custom = { ...cRules, pair_overrides: { "sinh-ton+thu-cong": "Thợ mộc rừng sâu" } };
    expect(deriveClass([st("sinh-ton", 60, 5), st("thu-cong", 40, 3)], custom)).toMatchObject({ key: "tho_rung__nghe_nhan", title: "Thợ mộc rừng sâu" });

    const u = await fx.user(db);
    await fx.setUserSkillLevel(db, u.id, lua.id, 3);
    expect((await getMyCharacter(db, { userId: u.id })).class.title).toBe("Thợ rừng");
    await setConfig(db, "character_rules", { ...cRules, categories: { ...cRules.categories, "sinh-ton": { key: "kiem_lam", title: "Kiểm lâm", suffix: "mê rừng" } } });
    expect((await getMyCharacter(db, { userId: u.id })).class).toMatchObject({ key: "kiem_lam", title: "Kiểm lâm" });
    await setConfig(db, "character_rules", cRules);
  });
});

describe("character — view", () => {
  it("chỉ số đủ 4 danh mục theo tie_order; done = Σ max(tự đánh dấu, đã xác thực); total = Σ số mốc kỹ năng đang hoạt động", async () => {
    const u = await fx.user(db);
    const empty = await getMyCharacter(db, { userId: u.id });
    expect(empty.stats.map((s) => s.categorySlug)).toEqual(["sinh-ton", "thu-cong", "ky-nang-di", "the-chat"]);
    expect(empty.stats.every((s) => s.done === 0 && s.verified === 0 && s.score === 0)).toBe(true);
    expect(empty.stats.map((s) => s.total)).toEqual([15, 5, 5, 5]); // kỹ năng archived không tính
    expect(empty.class.key).toBe("linh_moi");
    expect(empty.journey).toMatchObject({ skillsStarted: 0, milestonesDone: 0, verifiedCount: 0 });

    await fx.setUserSkillLevel(db, u.id, lua.id, 2);
    await tick(u.id, lua, 4); // đã xác thực 2, tự đánh dấu tới 4 → done 4
    await tick(u.id, nuoc, 1);
    await fx.setUserSkillLevel(db, u.id, len.id, 0); // đang theo, chưa làm mốc nào
    await fx.setUserSkillLevel(db, u.id, cu.id, 5); // kỹ năng đã ngừng
    const c = await getMyCharacter(db, { userId: u.id });
    const sinhTon = c.stats.find((s) => s.categorySlug === "sinh-ton")!;
    expect(sinhTon).toMatchObject({ categoryName: "Sinh tồn", done: 5, verified: 2, total: 15 });
    expect(sinhTon.score).toBe(characterScore({ done: 5, verified: 2, total: 15 }, cRules));
    expect(c.class).toMatchObject({ key: "tho_rung", primaryCategory: "sinh-ton" });
    expect(c.journey).toMatchObject({ skillsStarted: 2, milestonesDone: 5, verifiedCount: 2 });
    if (await hasWeeklyActivity(db)) expect(typeof c.journey.weeksPracticed).toBe("number");
    else expect(c.journey.weeksPracticed).toBeNull();

    // Cùng dữ liệu trên hồ sơ công khai; không có trường xếp hạng.
    const pub = await getProfile(db, { handle: u.handle, viewerId: null });
    expect(pub.character).toEqual(await getCharacter(db, { userId: u.id }));
    expect(JSON.stringify(pub.character)).not.toMatch(/rank|percentile|top/i);
  });

  it("loadSkillProgress khớp computeSelfLevel: mốc tự đánh dấu phải liên tiếp sau mốc đã xác thực", async () => {
    const u = await fx.user(db);
    await fx.setUserSkillLevel(db, u.id, tro.id, 1);
    // Đánh dấu thẳng mốc 3 (bỏ qua mốc 2) — không tính.
    await db.milestoneCheck.create({ data: { userId: u.id, skillLevelId: lvId(tro, 3) } });
    expect(await loadSkillProgress(db, [u.id])).toEqual([
      { userId: u.id, skillId: tro.id, categoryId: cats["ky-nang-di"].id, verified: 1, done: 1 },
    ]);
    await db.milestoneCheck.create({ data: { userId: u.id, skillLevelId: lvId(tro, 2) } });
    expect((await loadSkillProgress(db, [u.id]))[0]).toMatchObject({ verified: 1, done: 3 });
    expect(await loadSkillProgress(db, [])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Áo khoác huy hiệu
// ---------------------------------------------------------------------------

describe("profile.patches", () => {
  it("gom theo kỹ năng, tách verified / self, mới nhất trước, không lộ bằng chứng đang chờ hay kỹ năng đã ngừng", async () => {
    const u = await fx.user(db);
    const t = (d: number) => new Date(NOW.getTime() - d * DAY);
    // lua: mốc 1–2 đã xác thực (bằng chứng đạt 10 và 8 ngày trước), mốc 3 tự đánh dấu 1 ngày trước.
    await fx.setUserSkillLevel(db, u.id, lua.id, 2);
    const p1 = await fx.proof(db, { userId: u.id, skill: lua, targetLevel: 1, status: "passed" });
    const p2 = await fx.proof(db, { userId: u.id, skill: lua, targetLevel: 2, status: "passed" });
    await db.proof.update({ where: { id: p1.id }, data: { decidedAt: t(10) } });
    await db.proof.update({ where: { id: p2.id }, data: { decidedAt: t(8) } });
    await fx.proof(db, { userId: u.id, skill: lua, targetLevel: 3, status: "pending" });
    await checkMilestone(db, { userId: u.id, skillLevelId: lvId(lua, 3), now: t(1) });
    // len: tự đánh dấu mốc 1 (5 ngày trước). tro: chỉ có bằng chứng đang chờ. cu: kỹ năng đã ngừng. chay: theo dõi, chưa làm.
    await checkMilestone(db, { userId: u.id, skillLevelId: lvId(len, 1), now: t(5) });
    await fx.proof(db, { userId: u.id, skill: tro, targetLevel: 1, status: "pending" });
    await fx.setUserSkillLevel(db, u.id, tro.id, 0);
    await fx.setUserSkillLevel(db, u.id, cu.id, 4);
    await fx.setUserSkillLevel(db, u.id, chay.id, 0);

    const page = await getProfilePatches(db, { handle: u.handle, viewerId: null });
    expect(page.items.map((g) => g.skill.slug)).toEqual(["nhom-lua", "dan-len"]);
    expect(page.totals).toEqual({ skills: 2, patches: 4, verified: 2 });
    expect(page.nextCursor).toBeNull();
    const g = page.items[0]!;
    expect(g.skill).toMatchObject({ slug: "nhom-lua", name: "Nhóm lửa", category: { slug: "sinh-ton", name: "Sinh tồn" }, maxLevel: 5 });
    expect(g.skill).toHaveProperty("rarity");
    expect(g.verifiedCount).toBe(2);
    expect(g.patches.map((x) => [x.level, x.state])).toEqual([[1, "verified"], [2, "verified"], [3, "self"]]);
    expect(g.patches.map((x) => x.at.getTime())).toEqual([t(10).getTime(), t(8).getTime(), t(1).getTime()]);
    expect(g.latestAt.getTime()).toBe(t(1).getTime());
    expect(typeof g.patches[0]!.title === "string" || g.patches[0]!.title === null).toBe(true);
    expect(page.items[1]!.patches).toMatchObject([{ level: 1, state: "self" }]);
    expect(JSON.stringify(page)).not.toMatch(/pending|proofId|email/);
  });

  it("phân trang bằng con trỏ: đi hết, không trùng, không sót", async () => {
    const u = await fx.user(db);
    const skills = [lua, nuoc, len, tro, chay];
    for (const [i, s] of skills.entries()) await checkMilestone(db, { userId: u.id, skillLevelId: lvId(s, 1), now: new Date(NOW.getTime() - i * HOUR) });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await getProfilePatches(db, { handle: u.handle, cursor, limit: 2 });
      expect(page.totals.skills).toBe(5);
      seen.push(...page.items.map((g) => g.skill.slug));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual(skills.map((s) => s.slug));
    await expectDomain(getProfilePatches(db, { handle: u.handle, cursor: "khong-hop-le" }), "BAD_REQUEST");
  });

  it("quyền xem theo hồ sơ: người dưới 16 tuổi chỉ chính họ + biên tập viên; tài khoản đã xóa / không tồn tại → NOT_FOUND", async () => {
    const kid = await fx.user(db, { ageBand: "u16" });
    const stranger = await fx.user(db);
    const editor = await fx.user(db, { isEditor: true });
    await tick(kid.id, lua, 2);
    await expectDomain(getProfilePatches(db, { handle: kid.handle, viewerId: null }), "NOT_FOUND");
    await expectDomain(getProfilePatches(db, { handle: kid.handle, viewerId: stranger.id }), "NOT_FOUND");
    expect((await getProfilePatches(db, { handle: kid.handle, viewerId: kid.id })).totals.patches).toBe(2);
    expect((await getProfilePatches(db, { handle: kid.handle, viewerId: editor.id })).totals.patches).toBe(2);
    // Hồ sơ (kèm bạn đồng hành + thẻ nhân vật) của người dưới 16 tuổi cũng ẩn như cũ.
    await chooseCompanion(db, { userId: kid.id, species: "soc" });
    await expectDomain(getProfile(db, { handle: kid.handle, viewerId: stranger.id }), "NOT_FOUND");
    expect((await getProfile(db, { handle: kid.handle, viewerId: kid.id })).companion?.species).toBe("soc");
    // Người dưới 16 tuổi không có trong danh sách người học → bạn đồng hành của họ cũng không lộ ở đó.
    expect((await listLearners(db, { skillSlug: lua.slug })).items.some((i) => i.handle === kid.handle)).toBe(false);

    const gone = await fx.user(db);
    await tick(gone.id, lua, 1);
    await db.user.update({ where: { id: gone.id }, data: { deletedAt: NOW } });
    await expectDomain(getProfilePatches(db, { handle: gone.handle, viewerId: null }), "NOT_FOUND");
    await expectDomain(getProfilePatches(db, { handle: "khong_ton_tai", viewerId: null }), "NOT_FOUND");
    // Người chưa khai tuổi: hồ sơ vẫn công khai như profile.byHandle.
    const undeclared = await fx.user(db, { ageBand: null });
    await tick(undeclared.id, lua, 1);
    expect((await getProfilePatches(db, { handle: undeclared.handle, viewerId: null })).totals.patches).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Bản đồ đường mòn
// ---------------------------------------------------------------------------

describe("skill.map", () => {
  it("seededUnit và layoutRegion tất định, không phụ thuộc thứ tự đầu vào", () => {
    expect(seededUnit("nhom-lua")).toBe(seededUnit("nhom-lua"));
    expect(seededUnit("nhom-lua")).not.toBe(seededUnit("dung-trai"));
    expect(seededUnit("")).toBeGreaterThanOrEqual(0);
    expect(seededUnit("x".repeat(80))).toBeLessThan(1);
    const slugs = ["a-goc", "b-goc", "c-con", "d-con", "e-chau", "f-le"];
    const edges = [
      { from: "a-goc", to: "c-con" },
      { from: "b-goc", to: "d-con" },
      { from: "c-con", to: "e-chau" },
      { from: "d-con", to: "e-chau" },
      { from: "a-goc", to: "e-chau" },
    ];
    const one = layoutRegion(slugs, edges);
    const two = layoutRegion([...slugs].reverse(), [...edges].reverse());
    expect([...two.entries()].sort()).toEqual([...one.entries()].sort());
    expect(one.get("a-goc")!.depth).toBe(0);
    expect(one.get("f-le")!.depth).toBe(0);
    expect(one.get("c-con")!.depth).toBe(1);
    expect(one.get("e-chau")!.depth).toBe(2); // đường đi dài nhất
    for (const [, p] of one) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
    }
    // Chặng sau luôn nằm dưới chặng trước; hai nút không trùng vị trí.
    expect(one.get("c-con")!.y).toBeGreaterThan(one.get("a-goc")!.y);
    expect(one.get("e-chau")!.y).toBeGreaterThan(one.get("d-con")!.y);
    expect(new Set([...one.values()].map((p) => `${p.x}:${p.y}`)).size).toBe(slugs.length);
    // Thêm một nút ở chặng khác không làm đổi chặng (depth) của các nút cũ; chu trình không treo.
    expect(layoutRegion(["x", "y"], [{ from: "x", to: "y" }, { from: "y", to: "x" }]).size).toBe(2);
    expect(layoutRegion([], []).size).toBe(0);
  });

  it("khách: mọi vùng, vị trí ổn định giữa các lần gọi, level = 0; cạnh ngoài vùng không thành đường mòn", async () => {
    clearSkillMapCache();
    const a = await getSkillMap(db, { cacheMs: 0 });
    const b = await getSkillMap(db, { cacheMs: 0 });
    expect(b).toEqual(a);
    expect(a.regions.map((r) => r.slug).sort()).toEqual(["ky-nang-di", "sinh-ton", "the-chat", "thu-cong"]);
    const st2 = a.regions.find((r) => r.slug === "sinh-ton")!;
    expect(st2.skills.map((s) => s.slug).sort()).toEqual(["dung-trai", "loc-nuoc", "nhom-lua"]); // không có kỹ năng archived
    expect(st2.trails).toEqual([{ from: "nhom-lua", to: "dung-trai", requiredLevel: 2 }]);
    const node = (slug: string) => st2.skills.find((s) => s.slug === slug)!;
    expect(node("nhom-lua")).toMatchObject({ depth: 0, selfLevel: 0, verifiedLevel: 0, maxLevel: 5, unlocked: true, prerequisites: [] });
    expect(node("dung-trai")).toMatchObject({ depth: 1, unlocked: false, state: "locked" });
    expect(node("dung-trai").prerequisites).toMatchObject([{ slug: "nhom-lua", requiredLevel: 2, met: false }]);
    expect(node("dung-trai").y).toBeGreaterThan(node("nhom-lua").y);
    for (const r of a.regions) {
      expect(r.totalCount).toBe(r.skills.length);
      for (const s of r.skills) {
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(1);
        expect(s.y).toBeGreaterThan(0);
        expect(s.y).toBeLessThan(1);
      }
    }
  });

  it("người xem: trạng thái trùng với skill.tree; vị trí không đổi theo người xem", async () => {
    const u = await fx.user(db);
    await fx.setUserSkillLevel(db, u.id, lua.id, 1);
    await tick(u.id, lua, 2); // tự đánh dấu mốc 2 → mở khóa dung-trai (D73)
    const guest = await getSkillMap(db, { cacheMs: 0 });
    const mine = await getSkillMap(db, { userId: u.id });
    const tree = await getSkillTree(db, { userId: u.id, categorySlug: "sinh-ton" });
    const region = mine.regions.find((r) => r.slug === "sinh-ton")!;
    for (const n of tree.nodes) {
      const m = region.skills.find((s) => s.slug === n.slug)!;
      expect(m).toMatchObject({ selfLevel: n.selfLevel, verifiedLevel: n.level, state: n.state, unlocked: n.state !== "locked", rarity: n.rarity });
    }
    expect(region.skills.find((s) => s.slug === "nhom-lua")).toMatchObject({ selfLevel: 2, verifiedLevel: 1 });
    expect(region.skills.find((s) => s.slug === "dung-trai")).toMatchObject({ unlocked: true, state: "practicing" });
    expect(region.unlockedCount).toBe(tree.unlockedCount);
    const pos = (m: typeof mine) => m.regions.flatMap((r) => r.skills.map((s) => [s.slug, s.x, s.y, s.depth]));
    expect(pos(mine)).toEqual(pos(guest));
  });

  it("bản của khách được giữ trong bộ nhớ; bản của người đăng nhập thì không", async () => {
    clearSkillMapCache();
    const first = await getSkillMap(db);
    expect(await getSkillMap(db)).toBe(first);
    const u = await fx.user(db);
    expect(await getSkillMap(db, { userId: u.id })).not.toBe(first);
    clearSkillMapCache();
    expect(await getSkillMap(db)).not.toBe(first);
  });
});
