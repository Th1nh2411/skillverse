/**
 * D82 — mẹo nhanh: tạo + giới hạn, nhóm tuổi, quyền sửa / xóa, ẩn / báo cáo, đọc công khai, xếp hạng,
 * save_count cùng transaction, thông báo gộp, feed, mục đã lưu, bộ sưu tập, chi tiết kỹ năng.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assertCanUploadTipMedia,
  cleanTipText,
  createReport,
  createTip,
  deleteTip,
  DomainError,
  getHomeFeed,
  getPublicFeed,
  getSkillDetail,
  getTip,
  getTipLimits,
  listSaveCollections,
  listSaved,
  listTipsBySkill,
  listTipsByUser,
  reactToPost,
  resolveReport,
  setSaved,
  toggleSave,
  updateTip,
  type TipLimits,
  type TipRanking,
} from "../src";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "../src/testing";

const db = getTestDb();
const NOW = new Date("2026-12-01T08:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const LIMITS: TipLimits = {
  max_image_mb: 3,
  image_types: ["image/jpeg", "image/png", "image/webp"],
  max_per_day: 10,
  presign_per_hour: 30,
  edit_window_hours: 24,
};
const RANKING: TipRanking = { save_weight: 3, like_weight: 1, base: 1, half_life_days: 14 };

let skill: FxSkill;
let other: FxSkill;
let author: { id: string; handle: string; displayName: string };
let reader: { id: string; handle: string };
let editor: { id: string };

const tipInput = (o: Partial<Parameters<typeof createTip>[1]> = {}) => ({
  userId: author.id,
  skillId: skill.id,
  title: "Bowline bằng chuyện con thỏ",
  body: "Vòng nhỏ là cái hang, đầu dây là con thỏ, dây dài là cái cây.",
  now: NOW,
  ...o,
});

async function expectDomain(p: Promise<unknown>, code: DomainError["code"], reason?: DomainError["reason"]) {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code && (reason === undefined || e.reason === reason));
}

beforeAll(async () => {
  await resetDb(db);
  await setConfig(db, "tip_limits", LIMITS);
  await setConfig(db, "tip_ranking", RANKING);
  const cat = await fx.category(db, { slug: "meo-t", name: "Mẹo" });
  skill = await fx.skill(db, { categoryId: cat.id, slug: "that-nut-day", name: "Thắt nút dây" });
  other = await fx.skill(db, { categoryId: cat.id, slug: "dan-len", name: "Đan len" });
  author = await fx.user(db, { handle: "tacgia", displayName: "Tác Giả" });
  reader = await fx.user(db, { handle: "nguoidoc" });
  editor = await fx.user(db, { handle: "bientap", isEditor: true });
});

beforeEach(async () => {
  // Mỗi test bắt đầu với bộ đếm tần suất sạch và cấu hình mặc định.
  await db.rateLimit.deleteMany();
  await setConfig(db, "tip_limits", LIMITS);
});

afterAll(async () => {
  await setConfig(db, "tip_limits", LIMITS);
  await setConfig(db, "tip_ranking", RANKING);
  await closeTestDb();
});

describe("cấu hình", () => {
  it("migration 0014 đặt tip_limits / tip_ranking", async () => {
    await db.appConfig.deleteMany({ where: { key: "tip_limits" } });
    await expect(getTipLimits(db)).rejects.toThrow(/tip_limits/);
    await setConfig(db, "tip_limits", LIMITS);
    expect((await getTipLimits(db)).max_image_mb).toBe(3);
  });
});

describe("tạo mẹo", () => {
  it("tạo với mốc + các bước + media; chuẩn hóa chữ; ghi sự kiện tip_create", async () => {
    const lv2 = skill.levels.get(2)!.levelId;
    const { tipId } = await createTip(
      db,
      tipInput({
        title: "  Clove hitch   trong 3 giây ",
        body: "Dòng  một \n\n\n\n Dòng hai\u200B ",
        steps: [" Tạo hai vòng ", "", "Tròng vào cọc"],
        skillLevelId: lv2,
        media: { kind: "clip", key: "tips/clip/a.mp4", posterKey: "tips/poster/a.jpg" },
      }),
    );
    const row = await db.post.findUniqueOrThrow({ where: { id: tipId } });
    expect(row).toMatchObject({
      kind: "tip",
      title: "Clove hitch trong 3 giây",
      body: "Dòng một\n\nDòng hai",
      steps: ["Tạo hai vòng", "Tròng vào cọc"],
      skillId: skill.id,
      skillLevelId: lv2,
      mediaKind: "clip",
      mediaKey: "tips/clip/a.mp4",
      posterKey: "tips/poster/a.jpg",
      saveCount: 0,
      editedAt: null,
    });
    const ev = await db.event.findFirst({ where: { name: "tip_create", userId: author.id }, orderBy: { createdAt: "desc" } });
    expect(ev?.props).toMatchObject({ media: "clip", steps: 2, milestone: true });

    const view = await getTip(db, { tipId, viewerId: null, now: NOW });
    expect(view).toMatchObject({
      kind: "tip",
      author: { handle: "tacgia", displayName: "Tác Giả" },
      skill: { slug: "that-nut-day" },
      milestone: { skillLevelId: lv2, level: 2, title: "Cấp 2" },
      media: { kind: "clip", key: "tips/clip/a.mp4", posterKey: "tips/poster/a.jpg" },
      likeCount: 0,
      saveCount: 0,
      liked: false,
      saved: false,
      isMine: false,
      canEdit: false,
      canDelete: false,
    });
    // Không lộ id / email tác giả.
    expect(JSON.stringify(view)).not.toContain(author.id);
    expect(JSON.stringify(view)).not.toContain("@test.skillverse.local");
  });

  it("không bước → steps null; kỹ năng / mốc sai, media trùng, poster cho ảnh → BAD_REQUEST", async () => {
    const { tipId } = await createTip(db, tipInput());
    expect((await db.post.findUniqueOrThrow({ where: { id: tipId } })).steps).toBeNull();
    expect((await getTip(db, { tipId })).steps).toEqual([]);

    await expectDomain(createTip(db, tipInput({ skillId: "00000000-0000-4000-8000-000000000000" })), "BAD_REQUEST");
    await expectDomain(createTip(db, tipInput({ skillLevelId: other.levels.get(1)!.levelId })), "BAD_REQUEST");
    await expectDomain(createTip(db, tipInput({ media: { kind: "clip", key: "tips/clip/a.mp4" } })), "BAD_REQUEST", "TIP_MEDIA_INVALID");
    await expectDomain(
      createTip(db, tipInput({ media: { kind: "image", key: "tips/img/z.jpg", posterKey: "tips/poster/z.jpg" } })),
      "BAD_REQUEST",
      "TIP_MEDIA_INVALID",
    );
    const archived = await fx.skill(db, { categoryId: (await fx.category(db)).id, status: "archived" });
    await expectDomain(createTip(db, tipInput({ skillId: archived.id })), "BAD_REQUEST");
  });

  it("vệ sinh chữ ở domain: HTML / scheme lạ → TIP_UNSAFE_TEXT; chỉ khoảng trắng → BAD_REQUEST", async () => {
    await expectDomain(createTip(db, tipInput({ title: "<b>Đậm</b>" })), "BAD_REQUEST", "TIP_UNSAFE_TEXT");
    await expectDomain(createTip(db, tipInput({ body: "Mở javascript:alert(1) nhé" })), "BAD_REQUEST", "TIP_UNSAFE_TEXT");
    await expectDomain(createTip(db, tipInput({ steps: ["<script>x</script>"] })), "BAD_REQUEST", "TIP_UNSAFE_TEXT");
    await expectDomain(createTip(db, tipInput({ title: " \n " })), "BAD_REQUEST");
    expect(cleanTipText({ body: "Xem https://example.com, dây 3 < 5 mm" }).body).toBe("Xem https://example.com, dây 3 < 5 mm");
  });

  it("nhóm tuổi: chưa khai → AGE_REQUIRED, dưới 16 → AGE_RESTRICTED; bị cấm đăng → FORBIDDEN (cả khi xin URL upload)", async () => {
    const noAge = await fx.user(db, { ageBand: null });
    const kid = await fx.user(db, { ageBand: "u16" });
    const teen = await fx.user(db, { ageBand: "16_17" });
    await expectDomain(createTip(db, tipInput({ userId: noAge.id })), "FORBIDDEN", "AGE_REQUIRED");
    await expectDomain(createTip(db, tipInput({ userId: kid.id })), "FORBIDDEN", "AGE_RESTRICTED");
    await expectDomain(assertCanUploadTipMedia(db, { userId: kid.id, now: NOW }), "FORBIDDEN", "AGE_RESTRICTED");
    await expectDomain(assertCanUploadTipMedia(db, { userId: noAge.id, now: NOW }), "FORBIDDEN", "AGE_REQUIRED");
    expect((await createTip(db, tipInput({ userId: teen.id }))).tipId).toBeTruthy();

    const banned = await fx.user(db);
    await db.sanction.create({ data: { userId: banned.id, kind: "post_ban", reason: "test", startsAt: new Date(NOW.getTime() - HOUR) } });
    await expectDomain(createTip(db, tipInput({ userId: banned.id })), "FORBIDDEN");
    await expectDomain(assertCanUploadTipMedia(db, { userId: banned.id, now: NOW }), "FORBIDDEN");
  });

  it("giới hạn mỗi ngày: lượt vượt bị từ chối (TIP_DAILY_LIMIT) và không tính vào bộ đếm; sang ngày mới đăng tiếp được", async () => {
    await setConfig(db, "tip_limits", { ...LIMITS, max_per_day: 2 });
    const u = await fx.user(db);
    await createTip(db, tipInput({ userId: u.id }));
    await createTip(db, tipInput({ userId: u.id }));
    await expectDomain(createTip(db, tipInput({ userId: u.id })), "TOO_MANY_REQUESTS", "TIP_DAILY_LIMIT");
    await expectDomain(createTip(db, tipInput({ userId: u.id })), "TOO_MANY_REQUESTS", "TIP_DAILY_LIMIT");
    expect(await db.post.count({ where: { authorId: u.id, kind: "tip" } })).toBe(2);
    expect((await db.rateLimit.findMany({ where: { key: { startsWith: "tip_create:" } } })).map((r) => r.count)).toEqual([2]);
    // Người khác không bị ảnh hưởng; hôm sau đăng tiếp được.
    expect((await createTip(db, tipInput())).tipId).toBeTruthy();
    expect((await createTip(db, tipInput({ userId: u.id, now: new Date(NOW.getTime() + DAY) }))).tipId).toBeTruthy();
  });

  it("xin URL upload: giới hạn presign_per_hour → RATE_LIMITED", async () => {
    await setConfig(db, "tip_limits", { ...LIMITS, presign_per_hour: 2 });
    const u = await fx.user(db);
    const r = await assertCanUploadTipMedia(db, { userId: u.id, now: NOW });
    expect(r.limits.max_image_mb).toBe(3);
    expect(r.clip.max_mb).toBeGreaterThan(0);
    await assertCanUploadTipMedia(db, { userId: u.id, now: NOW });
    await expectDomain(assertCanUploadTipMedia(db, { userId: u.id, now: NOW }), "TOO_MANY_REQUESTS", "RATE_LIMITED");
    await assertCanUploadTipMedia(db, { userId: u.id, now: new Date(NOW.getTime() + HOUR) });
  });
});

describe("sửa / xóa", () => {
  it("chỉ tác giả, trong thời hạn; ghi edited_at; bỏ mốc / bỏ bước", async () => {
    const lv1 = skill.levels.get(1)!.levelId;
    const { tipId } = await createTip(db, tipInput({ skillLevelId: lv1, steps: ["Một", "Hai"] }));
    await expectDomain(updateTip(db, { tipId, userId: reader.id, title: "Chiếm quyền", now: NOW }), "FORBIDDEN");
    await expectDomain(updateTip(db, { tipId, userId: editor.id, title: "Biên tập sửa", now: NOW }), "FORBIDDEN");
    await expectDomain(updateTip(db, { tipId, userId: author.id, title: "<b>x</b>", now: NOW }), "BAD_REQUEST", "TIP_UNSAFE_TEXT");
    await expectDomain(
      updateTip(db, { tipId, userId: author.id, skillLevelId: other.levels.get(1)!.levelId, now: NOW }),
      "BAD_REQUEST",
    );

    const at = new Date(NOW.getTime() + 23 * HOUR);
    expect((await getTip(db, { tipId, viewerId: author.id, now: at })).canEdit).toBe(true);
    const r = await updateTip(db, { tipId, userId: author.id, title: " Tiêu đề  mới ", steps: [], skillLevelId: null, now: at });
    expect(r.editedAt).toEqual(at);
    const v = await getTip(db, { tipId, viewerId: author.id, now: at });
    expect(v).toMatchObject({ title: "Tiêu đề mới", steps: [], milestone: null, editedAt: at, isMine: true, canDelete: true });
    expect(v.body).toContain("cái hang");

    const late = new Date(NOW.getTime() + 24 * HOUR);
    expect((await getTip(db, { tipId, viewerId: author.id, now: late })).canEdit).toBe(false);
    await expectDomain(updateTip(db, { tipId, userId: author.id, title: "Quá hạn rồi", now: late }), "FORBIDDEN", "TIP_EDIT_WINDOW_CLOSED");
    await expectDomain(
      updateTip(db, { tipId: "00000000-0000-4000-8000-000000000000", userId: author.id, title: "Không có", now: NOW }),
      "NOT_FOUND",
    );
  });

  it("xóa: tác giả hoặc biên tập viên (tác giả được báo); người khác FORBIDDEN; ẩn mềm, giữ bản ghi", async () => {
    const a = await createTip(db, tipInput());
    const b = await createTip(db, tipInput());
    await expectDomain(deleteTip(db, { tipId: a.tipId, userId: reader.id, now: NOW }), "FORBIDDEN");
    expect((await getTip(db, { tipId: a.tipId, viewerId: editor.id })).canDelete).toBe(true);
    expect((await getTip(db, { tipId: a.tipId, viewerId: reader.id })).canDelete).toBe(false);

    expect(await deleteTip(db, { tipId: a.tipId, userId: author.id, now: NOW })).toEqual({ deleted: true, byEditor: false });
    expect((await db.post.findUniqueOrThrow({ where: { id: a.tipId } })).deletedAt).toEqual(NOW);
    await expectDomain(getTip(db, { tipId: a.tipId, viewerId: author.id }), "NOT_FOUND");
    await expectDomain(deleteTip(db, { tipId: a.tipId, userId: author.id }), "NOT_FOUND");
    await expectDomain(updateTip(db, { tipId: a.tipId, userId: author.id, title: "Đã xóa rồi", now: NOW }), "NOT_FOUND");

    expect(await deleteTip(db, { tipId: b.tipId, userId: editor.id, now: NOW })).toEqual({ deleted: true, byEditor: true });
    expect(await db.notification.count({ where: { userId: author.id, kind: "tip_removed", refId: b.tipId } })).toBe(1);

    // Không xóa được bài thường qua deleteTip.
    const text = await fx.post(db, { authorId: author.id, skillId: skill.id });
    await expectDomain(deleteTip(db, { tipId: text.id, userId: author.id }), "NOT_FOUND");
  });
});

describe("đọc công khai + ẩn", () => {
  it("khách liệt kê theo kỹ năng / mốc / người; mẹo bị ẩn, báo cáo xác nhận, tác giả bị khóa / dưới 16, kỹ năng ngừng đều bị loại", async () => {
    const cat = await fx.category(db);
    const s = await fx.skill(db, { categoryId: cat.id });
    const a1 = await fx.user(db);
    const a2 = await fx.user(db);
    const lv1 = s.levels.get(1)!.levelId;
    const mk = (userId: string, title: string, minutes: number, skillLevelId?: string) =>
      createTip(db, tipInput({ userId, skillId: s.id, title, skillLevelId, now: new Date(NOW.getTime() + minutes * 60_000) }));
    const t1 = await mk(a1.id, "Mẹo một", 1, lv1);
    const t2 = await mk(a1.id, "Mẹo hai", 2);
    const t3 = await mk(a2.id, "Mẹo ba", 3, lv1);
    const t4 = await mk(a2.id, "Mẹo bốn", 4);
    const titles = async (p: Partial<Parameters<typeof listTipsBySkill>[1]> = {}) =>
      (await listTipsBySkill(db, { skillSlug: s.slug, sort: "new", now: NOW, ...p })).items.map((i) => i.title);

    expect(await titles()).toEqual(["Mẹo bốn", "Mẹo ba", "Mẹo hai", "Mẹo một"]);
    expect(await titles({ skillLevelId: lv1 })).toEqual(["Mẹo ba", "Mẹo một"]);
    expect(await titles({ sort: "top" })).toHaveLength(4);
    expect((await listTipsByUser(db, { handle: a1.handle })).items.map((i) => i.title)).toEqual(["Mẹo hai", "Mẹo một"]);

    // Phân trang "new" theo con trỏ; con trỏ của sort khác bị từ chối.
    const p1 = await listTipsBySkill(db, { skillSlug: s.slug, sort: "new", limit: 3 });
    const p2 = await listTipsBySkill(db, { skillSlug: s.slug, sort: "new", limit: 3, cursor: p1.nextCursor });
    expect([...p1.items, ...p2.items].map((i) => i.title)).toEqual(["Mẹo bốn", "Mẹo ba", "Mẹo hai", "Mẹo một"]);
    expect(p2.nextCursor).toBeNull();
    await expectDomain(listTipsBySkill(db, { skillSlug: s.slug, sort: "top", cursor: p1.nextCursor }), "BAD_REQUEST");
    await expectDomain(listTipsBySkill(db, { skillSlug: s.slug, cursor: "khong-hop-le" }), "BAD_REQUEST");
    await expectDomain(listTipsBySkill(db, { skillSlug: "khong-co" }), "NOT_FOUND");
    await expectDomain(listTipsByUser(db, { handle: "khong_co_ai" }), "NOT_FOUND");

    // 1) tác giả tự xóa
    await deleteTip(db, { tipId: t4.tipId, userId: a2.id });
    // 2) báo cáo được biên tập viên xác nhận → ẩn
    const { reportId } = await createReport(db, { reporterId: reader.id, targetType: "post", targetId: t3.tipId, reason: "unsafe" });
    expect(await titles()).toEqual(["Mẹo ba", "Mẹo hai", "Mẹo một"]); // mới báo cáo: vẫn hiện
    expect((await resolveReport(db, { reportId, editorId: editor.id, decision: "confirmed" })).action).toBe("post_hidden");
    expect(await titles()).toEqual(["Mẹo hai", "Mẹo một"]);
    expect(await titles({ sort: "top" })).toEqual(expect.arrayContaining(["Mẹo hai", "Mẹo một"]));
    expect(await titles({ sort: "top" })).toHaveLength(2);
    await expectDomain(getTip(db, { tipId: t3.tipId }), "NOT_FOUND");
    expect((await getSkillDetail(db, { slug: s.slug })).tipCount).toBe(2);
    expect((await getPublicFeed(db, { limit: 50 })).items.map((i) => i.id)).not.toContain(t3.tipId);
    // Mẹo đã ẩn không báo cáo / thả cảm xúc / lưu được nữa.
    await expectDomain(createReport(db, { reporterId: editor.id, targetType: "post", targetId: t3.tipId, reason: "other" }), "NOT_FOUND");
    await expectDomain(reactToPost(db, { postId: t3.tipId, userId: reader.id, kind: "like", on: true }), "NOT_FOUND");
    await expectDomain(setSaved(db, { userId: reader.id, targetType: "post", targetId: t3.tipId, saved: true }), "NOT_FOUND");

    // 3) tác giả dưới 16 tuổi (khai sau khi đăng) → ẩn mọi nơi, danh sách theo người rỗng
    await db.user.update({ where: { id: a1.id }, data: { ageBand: "u16" } });
    expect(await titles()).toEqual([]);
    expect(await titles({ sort: "top" })).toEqual([]);
    expect(await listTipsByUser(db, { handle: a1.handle, viewerId: a1.id })).toEqual({ items: [], nextCursor: null });
    await expectDomain(getTip(db, { tipId: t1.tipId }), "NOT_FOUND");
    await expectDomain(setSaved(db, { userId: reader.id, targetType: "post", targetId: t1.tipId, saved: true }), "NOT_FOUND");
    await db.user.update({ where: { id: a1.id }, data: { ageBand: "18p" } });
    expect(await titles()).toEqual(["Mẹo hai", "Mẹo một"]);

    // 4) tác giả bị khóa
    await db.user.update({ where: { id: a1.id }, data: { status: "banned" } });
    expect(await titles()).toEqual([]);
    expect(await titles({ sort: "top" })).toEqual([]);
    await expectDomain(listTipsByUser(db, { handle: a1.handle }), "NOT_FOUND");
    await db.user.update({ where: { id: a1.id }, data: { status: "active" } });

    // 5) kỹ năng ngừng hoạt động
    await db.skill.update({ where: { id: s.id }, data: { status: "archived" } });
    await expectDomain(getTip(db, { tipId: t2.tipId }), "NOT_FOUND");
    expect((await listTipsByUser(db, { handle: a1.handle })).items).toEqual([]);
    expect((await getPublicFeed(db, { limit: 50 })).items.map((i) => i.id)).not.toContain(t2.tipId);
  });

  it("sort top: lượt lưu nặng hơn lượt thích, mẹo cũ giảm điểm theo half_life_days; phân trang offset", async () => {
    const s = await fx.skill(db, { categoryId: (await fx.category(db)).id });
    const mk = async (title: string, ageDays: number, saves: number, likes: number) => {
      const { tipId } = await createTip(db, tipInput({ skillId: s.id, title, now: new Date(NOW.getTime() - ageDays * DAY) }));
      await db.post.update({ where: { id: tipId }, data: { saveCount: saves, likeCount: likes } });
      await db.rateLimit.deleteMany();
      return tipId;
    };
    // Điểm tại NOW (3·lưu + thích + 1) · 0.5^(ngày/14):
    await mk("Cũ nhưng nhiều lưu", 28, 10, 0); // 31 · 0.25 = 7.75
    await mk("Mới, vài lưu", 0, 2, 0); //          7 · 1    = 7
    await mk("Mới, nhiều thích", 0, 0, 5); //       6 · 1    = 6
    await mk("Tuần trước, một lưu", 7, 1, 1); //    5 · 0.71 = 3.5
    await mk("Mới tinh", 0, 0, 0); //               1
    const top = async (p: object = {}) => listTipsBySkill(db, { skillSlug: s.slug, sort: "top", now: NOW, ...p });
    expect((await top()).items.map((i) => i.title)).toEqual([
      "Cũ nhưng nhiều lưu",
      "Mới, vài lưu",
      "Mới, nhiều thích",
      "Tuần trước, một lưu",
      "Mới tinh",
    ]);
    const p1 = await top({ limit: 2 });
    const p2 = await top({ limit: 2, cursor: p1.nextCursor });
    const p3 = await top({ limit: 2, cursor: p2.nextCursor });
    expect([...p1.items, ...p2.items, ...p3.items].map((i) => i.title)).toHaveLength(5);
    expect(p3.items.map((i) => i.title)).toEqual(["Mới tinh"]);
    expect(p3.nextCursor).toBeNull();

    // Hằng số đọc từ app_config: bỏ trọng số lưu + half-life rất ngắn → mẹo mới nhiều thích lên đầu.
    await setConfig(db, "tip_ranking", { save_weight: 0, like_weight: 1, base: 1, half_life_days: 1 });
    expect((await top()).items[0]?.title).toBe("Mới, nhiều thích");
    await setConfig(db, "tip_ranking", RANKING);

    const detail = await getSkillDetail(db, { slug: s.slug });
    expect(detail.tipCount).toBe(5);
    expect(detail.topTips.map((t) => t.title)).toEqual(["Cũ nhưng nhiều lưu", "Mới, vài lưu", "Mới, nhiều thích"]);
  });
});

describe("lưu, cảm xúc, thông báo", () => {
  it("save_count khớp bảng saves trong cùng transaction (kể cả lưu đồng thời); cờ theo người xem", async () => {
    const { tipId } = await createTip(db, tipInput());
    const fans = await Promise.all(Array.from({ length: 6 }, () => fx.user(db)));
    const results = await Promise.all(fans.map((f) => setSaved(db, { userId: f.id, targetType: "post", targetId: tipId, saved: true, now: NOW })));
    expect(results.every((r) => r.saved)).toBe(true);
    const count = async () => (await db.post.findUniqueOrThrow({ where: { id: tipId } })).saveCount;
    expect(await count()).toBe(6);
    expect(await db.save.count({ where: { targetType: "post", targetId: tipId } })).toBe(6);

    // Lưu lại không nhân đôi; bỏ lưu / toggle cập nhật cache.
    expect(await setSaved(db, { userId: fans[0]!.id, targetType: "post", targetId: tipId, saved: true })).toEqual({ saved: true, saveCount: 6 });
    expect(await toggleSave(db, { userId: fans[0]!.id, targetType: "post", targetId: tipId })).toEqual({ saved: false, saveCount: 5 });
    await Promise.all(fans.slice(1, 4).map((f) => setSaved(db, { userId: f.id, targetType: "post", targetId: tipId, saved: false })));
    expect(await count()).toBe(2);
    expect(await db.save.count({ where: { targetType: "post", targetId: tipId } })).toBe(2);

    // Lỗi giữa transaction → cả dòng saves lẫn cache đều không đổi.
    await expect(
      db.$transaction(async (tx) => {
        await setSaved(tx, { userId: fans[1]!.id, targetType: "post", targetId: tipId, saved: true });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await count()).toBe(2);
    expect(await db.save.count({ where: { targetType: "post", targetId: tipId } })).toBe(2);

    await reactToPost(db, { postId: tipId, userId: fans[4]!.id, kind: "like", on: true, now: NOW });
    expect(await getTip(db, { tipId, viewerId: fans[4]!.id })).toMatchObject({ saved: true, liked: true, myReactions: ["like"], saveCount: 2, likeCount: 1 });
    expect(await getTip(db, { tipId, viewerId: fans[0]!.id })).toMatchObject({ saved: false, liked: false, myReactions: [] });
    expect(await db.event.count({ where: { name: "tip_save", userId: { in: fans.map((f) => f.id) } } })).toBe(6);
  });

  it("thông báo gộp: nhiều lượt lưu / thích → một thông báo chưa đọc mỗi loại; đọc rồi thì lượt sau tạo dòng mới; tự lưu không báo", async () => {
    const a = await fx.user(db);
    const { tipId } = await createTip(db, tipInput({ userId: a.id }));
    const fans = await Promise.all(Array.from({ length: 4 }, () => fx.user(db)));
    const t = (m: number) => new Date(NOW.getTime() + m * 60_000);
    for (const [i, f] of fans.slice(0, 3).entries()) {
      await setSaved(db, { userId: f.id, targetType: "post", targetId: tipId, saved: true, now: t(i) });
      await reactToPost(db, { postId: tipId, userId: f.id, kind: "cheer", on: true, now: t(i) });
    }
    await setSaved(db, { userId: a.id, targetType: "post", targetId: tipId, saved: true, now: t(5) });
    await reactToPost(db, { postId: tipId, userId: a.id, kind: "like", on: true, now: t(5) });
    const notes = async () =>
      (await db.notification.findMany({ where: { userId: a.id }, orderBy: { createdAt: "asc" } })).map((n) => ({
        kind: n.kind,
        refType: n.refType,
        refId: n.refId,
        at: n.createdAt.getTime(),
        read: n.readAt !== null,
      }));
    expect(await notes()).toEqual([
      { kind: "tip_saved", refType: "post", refId: tipId, at: t(2).getTime(), read: false },
      { kind: "tip_liked", refType: "post", refId: tipId, at: t(2).getTime(), read: false },
    ]);
    // Bỏ lưu rồi lưu lại của cùng một người không tạo thêm thông báo chưa đọc.
    await setSaved(db, { userId: fans[0]!.id, targetType: "post", targetId: tipId, saved: false });
    await setSaved(db, { userId: fans[0]!.id, targetType: "post", targetId: tipId, saved: true, now: t(6) });
    expect((await notes()).filter((n) => n.kind === "tip_saved")).toHaveLength(1);

    await db.notification.updateMany({ where: { userId: a.id }, data: { readAt: t(7) } });
    await setSaved(db, { userId: fans[3]!.id, targetType: "post", targetId: tipId, saved: true, now: t(8) });
    const after = await notes();
    expect(after.filter((n) => n.kind === "tip_saved")).toHaveLength(2);
    expect(after.filter((n) => n.kind === "tip_saved" && !n.read)).toHaveLength(1);

    // Bài viết thường: cảm xúc cũng gộp thành một thông báo post_reaction chưa đọc (D93), lưu không báo.
    const text = await fx.post(db, { authorId: a.id, skillId: skill.id });
    await reactToPost(db, { postId: text.id, userId: fans[0]!.id, kind: "like", on: true });
    await reactToPost(db, { postId: text.id, userId: fans[1]!.id, kind: "like", on: true });
    await setSaved(db, { userId: fans[0]!.id, targetType: "post", targetId: text.id, saved: true });
    expect(await db.notification.count({ where: { userId: a.id, kind: "post_reaction", refId: text.id } })).toBe(1);
    expect(await db.notification.count({ where: { userId: a.id, refId: text.id, kind: { in: ["tip_saved", "tip_liked"] } } })).toBe(0);
    expect((await db.post.findUniqueOrThrow({ where: { id: text.id } })).saveCount).toBe(1);
  });
});

describe("feed, mục đã lưu, bộ sưu tập, chi tiết kỹ năng", () => {
  it("feed công khai + feed trang chủ có item kind tip kèm payload; item khác tip = null", async () => {
    const a = await fx.user(db);
    const lv3 = skill.levels.get(3)!.levelId;
    const at = new Date(NOW.getTime() + 30 * DAY);
    const { tipId } = await createTip(
      db,
      tipInput({ userId: a.id, skillLevelId: lv3, steps: ["Một", "Hai"], media: { kind: "image", key: "tips/img/feed.webp" }, now: at }),
    );
    const text = await db.post.create({ data: { authorId: a.id, kind: "text", body: "Bài thường", createdAt: new Date(at.getTime() + 1000) } });

    const pub = await getPublicFeed(db, { limit: 5 });
    expect(pub.items.slice(0, 2).map((i) => [i.id, i.kind])).toEqual([
      [text.id, "text"],
      [tipId, "tip"],
    ]);
    expect(pub.items[0]?.tip).toBeNull();
    expect(pub.items[1]).toMatchObject({
      kind: "tip",
      mediaUrl: null,
      levelUp: null,
      skill: { slug: "that-nut-day" },
      tip: {
        title: "Bowline bằng chuyện con thỏ",
        steps: ["Một", "Hai"],
        milestone: { skillLevelId: lv3, level: 3 },
        media: { kind: "image", key: "tips/img/feed.webp", posterKey: null },
        saveCount: 0,
      },
      saved: false,
      myReactions: [],
    });

    const viewer = await fx.user(db);
    await db.skillFollow.create({ data: { userId: viewer.id, skillId: skill.id } });
    await setSaved(db, { userId: viewer.id, targetType: "post", targetId: tipId, saved: true });
    const home = await getHomeFeed(db, { userId: viewer.id, limit: 50 });
    const item = home.items.find((i) => i.id === tipId);
    expect(item).toMatchObject({ kind: "tip", followed: true, saved: true, tip: { title: "Bowline bằng chuyện con thỏ", saveCount: 1 } });
    expect(home.items.filter((i) => i.kind !== "tip").every((i) => i.tip === null)).toBe(true);
  });

  it("save.list trả payload mẹo + lọc theo kỹ năng / loại; bộ sưu tập gom theo kỹ năng", async () => {
    const a = await fx.user(db);
    const me = await fx.user(db);
    const cat = await fx.category(db);
    const s1 = await fx.skill(db, { categoryId: cat.id, name: "Kỹ năng một" });
    const s2 = await fx.skill(db, { categoryId: cat.id, name: "Kỹ năng hai" });
    const t = (m: number) => new Date(NOW.getTime() + m * 60_000);
    const tipImg = await createTip(db, tipInput({ userId: a.id, skillId: s1.id, steps: ["A", "B", "C"], media: { kind: "image", key: "tips/img/s1.jpg" } }));
    const tipClip = await createTip(db, tipInput({ userId: a.id, skillId: s1.id, media: { kind: "clip", key: "tips/clip/s1.mp4", posterKey: "tips/poster/s1.jpg" } }));
    const tipBare = await createTip(db, tipInput({ userId: a.id, skillId: s2.id, media: { kind: "clip", key: "tips/clip/s2.mp4" } }));
    const text1 = await fx.post(db, { authorId: a.id, skillId: s1.id });
    const noSkill = await db.post.create({ data: { authorId: a.id, kind: "text", body: "Không gắn kỹ năng" } });
    const proof = await fx.proof(db, { userId: a.id, skill: s2, targetLevel: 1, status: "passed" });
    const save = (targetType: "post" | "skill" | "proof", targetId: string, m: number) =>
      setSaved(db, { userId: me.id, targetType, targetId, saved: true, now: t(m) });
    await save("post", tipImg.tipId, 1);
    await save("post", tipClip.tipId, 2);
    await save("post", text1.id, 3);
    await save("skill", s1.id, 4);
    await save("post", tipBare.tipId, 5);
    await save("proof", proof.id, 6);
    await save("post", noSkill.id, 7);

    const all = await listSaved(db, { userId: me.id });
    expect(all.items).toHaveLength(7);
    const postOf = (id: string) => {
      const it = all.items.find((i) => i.targetId === id);
      return it?.targetType === "post" ? it.post : null;
    };
    expect(postOf(tipImg.tipId)).toMatchObject({
      kind: "tip",
      skill: { slug: s1.slug },
      tip: { title: "Bowline bằng chuyện con thỏ", stepsCount: 3, saveCount: 1, milestone: null, thumb: { kind: "image", key: "tips/img/s1.jpg" } },
    });
    expect(postOf(tipClip.tipId)?.tip?.thumb).toEqual({ kind: "clip", key: "tips/poster/s1.jpg" });
    expect(postOf(tipBare.tipId)?.tip?.thumb).toEqual({ kind: "clip", key: null });
    expect(postOf(text1.id)?.tip).toBeNull();

    const ids = async (p: object) => (await listSaved(db, { userId: me.id, ...p })).items.map((i) => i.targetId);
    expect(await ids({ skillSlug: s1.slug })).toEqual([s1.id, text1.id, tipClip.tipId, tipImg.tipId]);
    expect(await ids({ skillSlug: s2.slug })).toEqual([proof.id, tipBare.tipId]);
    expect(await ids({ skillSlug: s1.slug, targetType: "post" })).toEqual([text1.id, tipClip.tipId, tipImg.tipId]);
    expect(await ids({ targetType: "skill" })).toEqual([s1.id]);
    const p1 = await listSaved(db, { userId: me.id, skillSlug: s1.slug, limit: 3 });
    const p2 = await listSaved(db, { userId: me.id, skillSlug: s1.slug, limit: 3, cursor: p1.nextCursor });
    expect([...p1.items, ...p2.items].map((i) => i.targetId)).toEqual([s1.id, text1.id, tipClip.tipId, tipImg.tipId]);
    await expectDomain(listSaved(db, { userId: me.id, skillSlug: "khong-co" }), "NOT_FOUND");

    const col = await listSaveCollections(db, { userId: me.id });
    expect(col.total).toBe(7);
    expect(col.other).toBe(1);
    expect(col.collections.map((c) => [c.skill.slug, c.total, c.tips, c.posts, c.proofs, c.skillSaved])).toEqual([
      [s2.slug, 2, 1, 0, 1, false],
      [s1.slug, 4, 2, 1, 0, true],
    ]);
    expect(col.collections[0]?.lastSavedAt).toEqual(t(6));
    // Mẹo bị ẩn rời khỏi bộ sưu tập và danh sách.
    await deleteTip(db, { tipId: tipImg.tipId, userId: a.id });
    const col2 = await listSaveCollections(db, { userId: me.id });
    expect(col2.collections.find((c) => c.skill.slug === s1.slug)).toMatchObject({ total: 3, tips: 1 });
    expect(await ids({ skillSlug: s1.slug })).toEqual([s1.id, text1.id, tipClip.tipId]);
    expect(await listSaveCollections(db, { userId: a.id })).toEqual({ collections: [], other: 0, total: 0 });
  });

  it("chi tiết kỹ năng: tipCount, tipCount theo mốc, topTips theo người xem", async () => {
    const s = await fx.skill(db, { categoryId: (await fx.category(db)).id });
    const a = await fx.user(db);
    const lv1 = s.levels.get(1)!.levelId;
    const lv2 = s.levels.get(2)!.levelId;
    const mk = (skillLevelId?: string) => createTip(db, tipInput({ userId: a.id, skillId: s.id, skillLevelId }));
    const first = await mk(lv1);
    await mk(lv1);
    await mk(lv2);
    await mk();
    await setSaved(db, { userId: reader.id, targetType: "post", targetId: first.tipId, saved: true });

    const guest = await getSkillDetail(db, { slug: s.slug });
    expect(guest.tipCount).toBe(4);
    expect(guest.levels.map((l) => l.tipCount)).toEqual([2, 1, 0, 0, 0]);
    expect(guest.topTips).toHaveLength(3);
    expect(guest.topTips[0]).toMatchObject({ id: first.tipId, saveCount: 1, saved: false });
    expect((await getSkillDetail(db, { slug: s.slug, userId: reader.id })).topTips[0]).toMatchObject({ id: first.tipId, saved: true });
    expect((await getSkillDetail(db, { slug: other.slug })).topTips).toEqual([]);
  });
});
