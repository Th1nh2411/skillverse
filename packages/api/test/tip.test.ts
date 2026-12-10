/**
 * D82 — mẹo nhanh qua router: xin URL upload (giới hạn, tuổi), tạo với object đã xác minh, đọc công khai không cần
 * phiên (media là URL ký, không lộ khóa), quyền sửa / xóa, báo cáo → ẩn, feed, mục đã lưu, bộ sưu tập, chi tiết kỹ năng.
 */
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getConfig, type MediaLimits, type TipLimits } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "@skillverse/domain/testing";
import {
  appRouter,
  createCallerFactory,
  createContext,
  createSessionFor,
  getSessionUser,
  isTipMediaKeyOwnedBy,
  newTipMediaKey,
  TIP_MEDIA_URL_TTL_S,
  type SessionUser,
} from "../src";
import { MemoryStorage } from "./helpers";

const db = getTestDb();
const storage = new MemoryStorage();
const createCaller = createCallerFactory(appRouter);
const caller = async (user: SessionUser | null) => createCaller(await createContext({ db, user, storage }));
const viewerOf = async (userId: string) => (await getSessionUser(db, (await createSessionFor(db, userId)).sessionToken))!;

async function expectCode(p: Promise<unknown>, code: TRPCError["code"], reason?: string) {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    if (!(e instanceof TRPCError) || e.code !== code) return false;
    return reason === undefined || (e.cause as { reason?: string } | undefined)?.reason === reason;
  });
}

const MB = 1024 * 1024;
let limits: TipLimits;
let clipLimits: MediaLimits;
let skill: FxSkill;
let author: SessionUser;
let reader: SessionUser;
let editor: SessionUser;
let kid: SessionUser;
let noAge: SessionUser;

const base = () => ({
  skillId: skill.id,
  title: "Bowline bằng chuyện con thỏ",
  body: "Vòng nhỏ là cái hang, đầu dây là con thỏ, dây dài là cái cây.",
});

/** Xin URL rồi "PUT" object vào kho giả. */
async function upload(user: SessionUser, kind: "image" | "clip" | "poster", contentType: string, bytes = 1000) {
  const c = await caller(user);
  const up = await c.tip.presignMedia({ kind, contentType, sizeBytes: bytes });
  storage.put(up.key, Buffer.alloc(bytes), contentType);
  return up;
}

beforeAll(async () => {
  await resetDb(db);
  limits = await getConfig<TipLimits>(db, "tip_limits");
  clipLimits = await getConfig<MediaLimits>(db, "media_limits");
  const cat = await fx.category(db, { slug: "sinh-ton", name: "Sinh tồn" });
  skill = await fx.skill(db, { categoryId: cat.id, slug: "that-nut-day", name: "Thắt nút dây" });
  author = await viewerOf((await fx.user(db, { handle: "tacgia", displayName: "Tác Giả" })).id);
  reader = await viewerOf((await fx.user(db, { handle: "nguoidoc" })).id);
  editor = await viewerOf((await fx.user(db, { handle: "bientap", isEditor: true })).id);
  kid = await viewerOf((await fx.user(db, { handle: "embe", ageBand: "u16" })).id);
  noAge = await viewerOf((await fx.user(db, { handle: "chuakhai", ageBand: null })).id);
});

beforeEach(async () => {
  await db.rateLimit.deleteMany();
  await setConfig(db, "tip_limits", limits);
});

afterAll(async () => {
  await setConfig(db, "tip_limits", limits);
  await closeTestDb();
});

describe("tip.limits + tip.presignMedia", () => {
  it("limits công khai, đọc từ app_config", async () => {
    const l = await (await caller(null)).tip.limits();
    expect(l).toMatchObject({
      titleMax: 80,
      bodyMax: 1000,
      maxSteps: 8,
      stepMax: 140,
      image: { maxMb: limits.max_image_mb, maxBytes: limits.max_image_mb * MB, allowedTypes: limits.image_types },
      clip: { maxMb: clipLimits.max_mb, maxSeconds: clipLimits.max_seconds },
      maxPerDay: limits.max_per_day,
      editWindowHours: limits.edit_window_hours,
    });
  });

  it("cần đăng nhập + đủ tuổi; khóa theo tiền tố từng loại, gắn với đúng người", async () => {
    await expectCode((await caller(null)).tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 10 }), "UNAUTHORIZED");
    await expectCode((await caller(kid)).tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 10 }), "FORBIDDEN", "AGE_RESTRICTED");
    await expectCode((await caller(noAge)).tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 10 }), "FORBIDDEN", "AGE_REQUIRED");

    const c = await caller(author);
    const img = await c.tip.presignMedia({ kind: "image", contentType: "image/WebP; charset=binary", sizeBytes: 2 * MB });
    expect(img.key).toMatch(/^tips\/img\/[0-9a-f-]{36}-[0-9a-f]{24}\.webp$/);
    expect(img).toMatchObject({ kind: "image", method: "PUT", headers: { "Content-Type": "image/webp" }, maxBytes: limits.max_image_mb * MB, maxSeconds: null });
    expect(img.uploadUrl).toContain(img.key);
    expect(img.key).not.toContain(author.id);
    const clip = await c.tip.presignMedia({ kind: "clip", contentType: "video/mp4", sizeBytes: 5 * MB });
    expect(clip.key).toMatch(/^tips\/clip\/.+\.mp4$/);
    expect(clip.maxSeconds).toBe(clipLimits.max_seconds);
    const poster = await c.tip.presignMedia({ kind: "poster", contentType: "image/jpeg", sizeBytes: 1000 });
    expect(poster.key).toMatch(/^tips\/poster\/.+\.jpg$/);

    expect(isTipMediaKeyOwnedBy(img.key, author.id, "image")).toBe(true);
    expect(isTipMediaKeyOwnedBy(img.key, reader.id, "image")).toBe(false);
    expect(isTipMediaKeyOwnedBy(img.key, author.id, "clip")).toBe(false);
    expect(isTipMediaKeyOwnedBy(img.key.replace("tips/img", "tips/clip"), author.id, "clip")).toBe(false);
    expect(isTipMediaKeyOwnedBy("proofs/abc.mp4", author.id, "clip")).toBe(false);
  });

  it("giới hạn loại / dung lượng theo app_config; tần suất presign_per_hour", async () => {
    const c = await caller(author);
    const bad = (i: Parameters<typeof c.tip.presignMedia>[0]) => expectCode(c.tip.presignMedia(i), "BAD_REQUEST", "TIP_MEDIA_INVALID");
    await bad({ kind: "image", contentType: "image/gif", sizeBytes: 100 });
    await bad({ kind: "image", contentType: "video/mp4", sizeBytes: 100 });
    await bad({ kind: "clip", contentType: "image/jpeg", sizeBytes: 100 });
    await bad({ kind: "poster", contentType: "video/mp4", sizeBytes: 100 });
    await bad({ kind: "image", contentType: "image/jpeg", sizeBytes: limits.max_image_mb * MB + 1 });
    await bad({ kind: "clip", contentType: "video/mp4", sizeBytes: clipLimits.max_mb * MB + 1 });
    expect((await c.tip.presignMedia({ kind: "image", contentType: "image/png", sizeBytes: limits.max_image_mb * MB })).key).toContain(".png");

    // Hạ giới hạn ảnh trong app_config → server áp dụng ngay.
    await setConfig(db, "tip_limits", { ...limits, max_image_mb: 1, presign_per_hour: 3 });
    await db.rateLimit.deleteMany();
    await bad({ kind: "image", contentType: "image/jpeg", sizeBytes: 2 * MB }); // 1
    await c.tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 1 * MB }); // 2
    await c.tip.presignMedia({ kind: "poster", contentType: "image/jpeg", sizeBytes: 100 }); // 3
    await expectCode(c.tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 100 }), "TOO_MANY_REQUESTS", "RATE_LIMITED");
    // Người khác không bị ảnh hưởng.
    expect((await (await caller(reader)).tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 100 })).key).toBeTruthy();
  });
});

describe("tip.create", () => {
  it("tuổi + đăng nhập + Zod", async () => {
    await expectCode((await caller(null)).tip.create(base()), "UNAUTHORIZED");
    await expectCode((await caller(kid)).tip.create(base()), "FORBIDDEN", "AGE_RESTRICTED");
    await expectCode((await caller(noAge)).tip.create(base()), "FORBIDDEN", "AGE_REQUIRED");
    const c = await caller(author);
    await expectCode(c.tip.create({ ...base(), title: "x".repeat(81) }), "BAD_REQUEST");
    await expectCode(c.tip.create({ ...base(), body: "<script>alert(1)</script> nội dung" }), "BAD_REQUEST");
    await expectCode(c.tip.create({ ...base(), steps: Array.from({ length: 9 }, (_, i) => `Bước ${i}`) }), "BAD_REQUEST");
    expect(await db.post.count({ where: { kind: "tip" } })).toBe(0);
  });

  it("media phải do chính mình xin, đã tải xong, đúng loại và giới hạn (object sai bị xóa); không dùng lại", async () => {
    const c = await caller(author);
    const invalid = (media: { kind: "image" | "clip"; key: string; posterKey?: string; durationS?: number }) =>
      expectCode(c.tip.create({ ...base(), media }), "BAD_REQUEST", "TIP_MEDIA_INVALID");

    // Chưa PUT
    const pending = await c.tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 100 });
    await invalid({ kind: "image", key: pending.key });
    // Khóa của người khác / khóa tự bịa / sai loại
    const theirs = await upload(reader, "image", "image/jpeg");
    await invalid({ kind: "image", key: theirs.key });
    await invalid({ kind: "image", key: "tips/img/00000000-0000-4000-8000-000000000000-aaaaaaaaaaaaaaaaaaaaaaaa.jpg" });
    await invalid({ kind: "image", key: "proofs/x.mp4" });
    const myClip = await upload(author, "clip", "video/mp4");
    await invalid({ kind: "image", key: myClip.key });
    // Object lớn hơn giới hạn / sai content-type thật → bị xóa khỏi kho
    const big = await c.tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 100 });
    storage.put(big.key, Buffer.alloc(limits.max_image_mb * MB + 1), "image/jpeg");
    await invalid({ kind: "image", key: big.key });
    expect(storage.objects.has(big.key)).toBe(false);
    const fake = await c.tip.presignMedia({ kind: "image", contentType: "image/jpeg", sizeBytes: 100 });
    storage.put(fake.key, Buffer.alloc(100), "text/html");
    await invalid({ kind: "image", key: fake.key });
    expect(storage.objects.has(fake.key)).toBe(false);
    // Clip quá dài; poster phải là khóa poster của mình
    await invalid({ kind: "clip", key: myClip.key, durationS: clipLimits.max_seconds + 1 });
    expect(storage.objects.has(myClip.key)).toBe(false);
    const clip2 = await upload(author, "clip", "video/webm");
    const img = await upload(author, "image", "image/png");
    await invalid({ kind: "clip", key: clip2.key, posterKey: img.key });
    expect(await db.post.count({ where: { kind: "tip" } })).toBe(0);

    // Hợp lệ: clip + poster, ảnh
    const poster = await upload(author, "poster", "image/webp");
    const t1 = await c.tip.create({
      ...base(),
      skillLevelId: skill.levels.get(1)!.levelId,
      steps: ["Tạo vòng", "Luồn dây"],
      media: { kind: "clip", key: clip2.key, posterKey: poster.key, durationS: 20 },
    });
    const t2 = await c.tip.create({ ...base(), title: "Mẹo có ảnh", media: { kind: "image", key: img.key } });
    expect(t1.tipId).toBeTruthy();
    // Dùng lại file cho mẹo khác
    await invalid({ kind: "image", key: img.key });

    // Khách đọc: media là URL ký, không có khóa object; không lộ id tác giả
    const guest = await caller(null);
    const g1 = await guest.tip.get({ id: t1.tipId });
    expect(g1).toMatchObject({
      kind: "tip",
      title: "Bowline bằng chuyện con thỏ",
      steps: ["Tạo vòng", "Luồn dây"],
      author: { handle: "tacgia", displayName: "Tác Giả" },
      skill: { slug: "that-nut-day" },
      milestone: { level: 1, title: "Cấp 1" },
      media: {
        kind: "clip",
        url: `https://storage.test/get/${clip2.key}?exp=${TIP_MEDIA_URL_TTL_S}`,
        posterUrl: `https://storage.test/get/${poster.key}?exp=${TIP_MEDIA_URL_TTL_S}`,
      },
      liked: false,
      saved: false,
      isMine: false,
      canEdit: false,
      canDelete: false,
    });
    expect(g1.media!.expiresAt.getTime()).toBeGreaterThan(Date.now() + (TIP_MEDIA_URL_TTL_S / 2 - 60) * 1000);
    expect(g1.media).not.toHaveProperty("key");
    expect(JSON.stringify(g1)).not.toContain(author.id);
    const g2 = await guest.tip.get({ id: t2.tipId });
    expect(g2.media).toMatchObject({ kind: "image", url: expect.stringContaining(img.key), posterUrl: null });
    expect(await (await caller(author)).tip.get({ id: t2.tipId })).toMatchObject({ isMine: true, canEdit: true, canDelete: true });
  });

  it("giới hạn số mẹo mỗi ngày từ app_config", async () => {
    await setConfig(db, "tip_limits", { ...limits, max_per_day: 1 });
    const u = await viewerOf((await fx.user(db)).id);
    const c = await caller(u);
    await c.tip.create(base());
    await expectCode(c.tip.create(base()), "TOO_MANY_REQUESTS", "TIP_DAILY_LIMIT");
  });
});

describe("đọc công khai, sửa / xóa, báo cáo", () => {
  it("listBySkill / listByUser không cần phiên; sort; cờ theo người xem; sửa / xóa theo quyền; báo cáo xác nhận → ẩn", async () => {
    const cat = await fx.category(db);
    const s = await fx.skill(db, { categoryId: cat.id });
    const a = await viewerOf((await fx.user(db, { handle: "nguoi_chia_se" })).id);
    const ca = await caller(a);
    const lv2 = s.levels.get(2)!.levelId;
    const t1 = await ca.tip.create({ ...base(), skillId: s.id, title: "Mẹo thứ nhất" });
    const t2 = await ca.tip.create({ ...base(), skillId: s.id, title: "Mẹo thứ hai", skillLevelId: lv2 });
    const t3 = await ca.tip.create({ ...base(), skillId: s.id, title: "Mẹo thứ ba" });

    const guest = await caller(null);
    const cr = await caller(reader);
    expect(await cr.save.toggle({ targetType: "post", targetId: t1.tipId })).toEqual({ saved: true, saveCount: 1 });
    await cr.post.react({ postId: t1.tipId, kind: "like", on: true });

    const byNew = await guest.tip.listBySkill({ skillSlug: s.slug, sort: "new" });
    expect(byNew.items.map((i) => i.title)).toEqual(["Mẹo thứ ba", "Mẹo thứ hai", "Mẹo thứ nhất"]);
    expect(byNew.items.every((i) => !i.saved && !i.liked && !i.isMine && i.media === null)).toBe(true);
    const byTop = await guest.tip.listBySkill({ skillSlug: s.slug });
    expect(byTop.items[0]).toMatchObject({ id: t1.tipId, saveCount: 1, likeCount: 1 });
    expect((await guest.tip.listBySkill({ skillSlug: s.slug, skillLevelId: lv2 })).items.map((i) => i.id)).toEqual([t2.tipId]);
    expect((await cr.tip.listBySkill({ skillSlug: s.slug })).items[0]).toMatchObject({ id: t1.tipId, saved: true, liked: true, myReactions: ["like"] });
    const page = await guest.tip.listBySkill({ skillSlug: s.slug, sort: "new", limit: 2 });
    expect(page.nextCursor).toBeTruthy();
    expect((await guest.tip.listBySkill({ skillSlug: s.slug, sort: "new", limit: 2, cursor: page.nextCursor! })).items.map((i) => i.id)).toEqual([t1.tipId]);
    expect((await guest.tip.listByUser({ handle: "nguoi_chia_se" })).items).toHaveLength(3);
    await expectCode(guest.tip.listBySkill({ skillSlug: "khong-co-ky-nang" }), "NOT_FOUND");
    await expectCode(guest.tip.listByUser({ handle: "khong_co_ai" }), "NOT_FOUND");
    await expectCode(guest.tip.listBySkill({ skillSlug: s.slug, limit: 100 }), "BAD_REQUEST");

    // Thông báo gộp cho tác giả
    const notes = (await ca.notification.list()).items.filter((n) => n.refId === t1.tipId).map((n) => n.kind);
    expect(notes.sort()).toEqual(["tip_liked", "tip_saved"]);

    // Sửa: chỉ tác giả
    await expectCode(guest.tip.update({ id: t2.tipId, title: "Khách sửa" }), "UNAUTHORIZED");
    await expectCode(cr.tip.update({ id: t2.tipId, title: "Người khác sửa" }), "FORBIDDEN");
    await expectCode((await caller(editor)).tip.update({ id: t2.tipId, title: "Biên tập sửa" }), "FORBIDDEN");
    await expectCode(ca.tip.update({ id: t2.tipId }), "BAD_REQUEST");
    await ca.tip.update({ id: t2.tipId, title: "Mẹo thứ hai (đã sửa)", skillLevelId: null });
    expect(await guest.tip.get({ id: t2.tipId })).toMatchObject({ title: "Mẹo thứ hai (đã sửa)", milestone: null, editedAt: expect.any(Date) });
    // Quá thời hạn sửa
    await db.post.update({ where: { id: t2.tipId }, data: { createdAt: new Date(Date.now() - (limits.edit_window_hours + 1) * 3_600_000) } });
    await expectCode(ca.tip.update({ id: t2.tipId, title: "Muộn mất rồi" }), "FORBIDDEN", "TIP_EDIT_WINDOW_CLOSED");
    expect((await ca.tip.get({ id: t2.tipId })).canEdit).toBe(false);

    // Xóa: tác giả hoặc biên tập viên
    await expectCode(guest.tip.delete({ id: t2.tipId }), "UNAUTHORIZED");
    await expectCode(cr.tip.delete({ id: t2.tipId }), "FORBIDDEN");
    expect(await ca.tip.delete({ id: t2.tipId })).toEqual({ deleted: true, byEditor: false });
    expect(await (await caller(editor)).tip.delete({ id: t3.tipId })).toEqual({ deleted: true, byEditor: true });
    await expectCode(guest.tip.get({ id: t2.tipId }), "NOT_FOUND");
    expect((await guest.tip.listBySkill({ skillSlug: s.slug, sort: "new" })).items.map((i) => i.id)).toEqual([t1.tipId]);

    // Báo cáo mẹo → biên tập viên xác nhận → ẩn ở mọi nơi (kể cả mục đã lưu của người đọc)
    await expectCode(ca.report.create({ targetType: "post", targetId: t1.tipId, reason: "other" }), "BAD_REQUEST");
    const { reportId } = await cr.report.create({ targetType: "post", targetId: t1.tipId, reason: "unsafe", details: "Hướng dẫn nguy hiểm" });
    const ce = await caller(editor);
    const listed = await ce.admin.reports({ status: "open" });
    expect(listed.items.find((r) => r.id === reportId)?.target.title).toContain("Mẹo thứ nhất");
    expect((await ce.admin.resolveReport({ reportId, decision: "confirmed" })).action).toBe("post_hidden");
    await expectCode(guest.tip.get({ id: t1.tipId }), "NOT_FOUND");
    expect((await guest.tip.listBySkill({ skillSlug: s.slug })).items).toEqual([]);
    expect((await guest.tip.listByUser({ handle: "nguoi_chia_se" })).items).toEqual([]);
    expect((await guest.skill.detail({ slug: s.slug })).tipCount).toBe(0);
    expect((await cr.save.list({ skillSlug: s.slug })).items).toEqual([]);
    expect((await guest.feed.public({ limit: 50 })).items.map((i) => i.id)).not.toContain(t1.tipId);
  });

  it("tác giả dưới 16 tuổi: mẹo cũ không hiển thị, listByUser rỗng", async () => {
    const u = await fx.user(db, { handle: "se_khai_tuoi" });
    const su = await viewerOf(u.id);
    const { tipId } = await (await caller(su)).tip.create(base());
    const guest = await caller(null);
    expect((await guest.tip.listByUser({ handle: "se_khai_tuoi" })).items).toHaveLength(1);
    await db.user.update({ where: { id: u.id }, data: { ageBand: "u16" } });
    expect(await guest.tip.listByUser({ handle: "se_khai_tuoi" })).toEqual({ items: [], nextCursor: null });
    await expectCode(guest.tip.get({ id: tipId }), "NOT_FOUND");
    expect((await guest.tip.listBySkill({ skillSlug: skill.slug, sort: "new", limit: 30 })).items.map((i) => i.id)).not.toContain(tipId);
  });
});

describe("feed, đã lưu, chi tiết kỹ năng (media đã ký)", () => {
  it("feed.public / home.feed có item tip với URL ký; save.list có thumb; save.collections; skill.detail có topTips", async () => {
    const cat = await fx.category(db);
    const s = await fx.skill(db, { categoryId: cat.id, name: "Kỹ năng có mẹo" });
    const a = await viewerOf((await fx.user(db)).id);
    const ca = await caller(a);
    const img = await upload(a, "image", "image/jpeg");
    const clip = await upload(a, "clip", "video/mp4");
    const poster = await upload(a, "poster", "image/jpeg");
    const lv1 = s.levels.get(1)!.levelId;
    const tImg = await ca.tip.create({ ...base(), skillId: s.id, title: "Mẹo ảnh", skillLevelId: lv1, steps: ["Một", "Hai"], media: { kind: "image", key: img.key } });
    const tClip = await ca.tip.create({ ...base(), skillId: s.id, title: "Mẹo clip", media: { kind: "clip", key: clip.key, posterKey: poster.key } });
    const text = await ca.post.create({ body: "Bài thường", skillId: s.id });

    const guest = await caller(null);
    const pub = await guest.feed.public({ limit: 10 });
    const fImg = pub.items.find((i) => i.id === tImg.tipId)!;
    expect(fImg).toMatchObject({
      kind: "tip",
      mediaUrl: null,
      levelUp: null,
      body: expect.stringContaining("cái hang"),
      tip: {
        title: "Mẹo ảnh",
        steps: ["Một", "Hai"],
        milestone: { skillLevelId: lv1, level: 1 },
        media: { kind: "image", url: expect.stringContaining(`/get/${img.key}`), posterUrl: null },
        saveCount: 0,
      },
    });
    expect(fImg.tip!.media).not.toHaveProperty("key");
    expect(pub.items.find((i) => i.id === text.postId)).toMatchObject({ kind: "text", tip: null });

    const cr = await caller(reader);
    await cr.save.toggle({ targetType: "post", targetId: tImg.tipId });
    await cr.save.toggle({ targetType: "post", targetId: tClip.tipId });
    await cr.save.toggle({ targetType: "skill", targetId: s.id });
    await cr.save.toggle({ targetType: "post", targetId: text.postId });
    await db.skillFollow.create({ data: { userId: reader.id, skillId: s.id } });
    const home = await cr.home.feed({ limit: 50 });
    expect(home.items.find((i) => i.id === tClip.tipId)).toMatchObject({
      kind: "tip",
      saved: true,
      followed: true,
      tip: { title: "Mẹo clip", saveCount: 1, media: { kind: "clip", url: expect.stringContaining(clip.key), posterUrl: expect.stringContaining(poster.key) } },
    });

    const saved = await cr.save.list({ skillSlug: s.slug, targetType: "post" });
    const tipOf = (id: string) => {
      const it = saved.items.find((i) => i.targetId === id);
      return it?.targetType === "post" ? it.post.tip : undefined;
    };
    expect(saved.items).toHaveLength(3);
    expect(tipOf(tImg.tipId)).toMatchObject({ title: "Mẹo ảnh", stepsCount: 2, saveCount: 1, thumb: { kind: "image", url: expect.stringContaining(img.key) } });
    expect(tipOf(tClip.tipId)).toMatchObject({ thumb: { kind: "clip", url: expect.stringContaining(poster.key) } });
    expect(tipOf(tClip.tipId)!.thumb).not.toHaveProperty("key");
    expect(tipOf(text.postId)).toBeNull();
    await expectCode(cr.save.list({ skillSlug: "khong-co-ky-nang" }), "NOT_FOUND");
    await expectCode(cr.save.list({ skillSlug: "SAI DINH DANG" }), "BAD_REQUEST");

    await expectCode(guest.save.collections(), "UNAUTHORIZED");
    const col = await cr.save.collections();
    expect(col.collections.find((c) => c.skill.slug === s.slug)).toMatchObject({ total: 4, tips: 2, posts: 1, proofs: 0, skillSaved: true });

    const detail = await guest.skill.detail({ slug: s.slug });
    expect(detail.tipCount).toBe(2);
    expect(detail.levels.map((l) => l.tipCount)).toEqual([1, 0, 0, 0, 0]);
    expect(detail.topTips.map((t) => t.id).sort()).toEqual([tImg.tipId, tClip.tipId].sort());
    expect(detail.topTips.find((t) => t.id === tImg.tipId)!.media).toMatchObject({ kind: "image", url: expect.stringContaining(img.key) });
    expect(JSON.stringify(detail.topTips)).not.toContain('"key"');
    expect((await cr.skill.detail({ slug: s.slug })).topTips.every((t) => t.saved)).toBe(true);
  });

  it("khóa mới không trùng, không đoán được chữ ký", () => {
    const k1 = newTipMediaKey(author.id, "image", "image/jpeg");
    const k2 = newTipMediaKey(author.id, "image", "image/jpeg");
    expect(k1).not.toBe(k2);
    expect(isTipMediaKeyOwnedBy(k1.replace(/-[0-9a-f]{24}\./, "-000000000000000000000000."), author.id, "image")).toBe(false);
  });

  it("analytics nhận tip_view từ client", async () => {
    const c = await caller(null);
    expect(await c.analytics.track({ name: "tip_view", anonId: "anon_0123456789abcdef", props: { skillSlug: "that-nut-day" } })).toEqual({ ok: true });
  });
});
