/**
 * D95–D98 qua router: nhịp tuần, ghi nhanh buổi luyện, tổng kết + thẻ chia sẻ công khai, hồ sơ chỉ lộ số tuần,
 * cờ sáng lập trên mẹo, dọn media của mẹo đã ẩn qua cron.
 */
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteTip } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb, type FxSkill } from "@skillverse/domain/testing";
import {
  appRouter,
  cleanupTipMedia,
  CRON_JOBS,
  createCallerFactory,
  createContext,
  createSessionFor,
  getSessionUser,
  runCron,
  type SessionUser,
} from "../src";
import { MemoryStorage } from "./helpers";

const db = getTestDb();
const storage = new MemoryStorage();
const createCaller = createCallerFactory(appRouter);
const caller = async (user: SessionUser | null) => createCaller(await createContext({ db, user, storage }));
const viewerOf = async (userId: string) => (await getSessionUser(db, (await createSessionFor(db, userId)).sessionToken))!;
const DAY = 86_400_000;

async function expectCode(p: Promise<unknown>, code: TRPCError["code"], reason?: string) {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    if (!(e instanceof TRPCError) || e.code !== code) return false;
    return reason === undefined || (e.cause as { reason?: string } | undefined)?.reason === reason;
  });
}

let skill: FxSkill;
let me: SessionUser;
let other: SessionUser;
let kid: SessionUser;

beforeAll(async () => {
  await resetDb(db);
  const cat = await fx.category(db);
  skill = await fx.skill(db, { categoryId: cat.id, slug: "tung-hung", name: "Tung hứng" });
  me = await viewerOf((await fx.user(db, { handle: "nguoiluyen", displayName: "Người Luyện" })).id);
  other = await viewerOf((await fx.user(db, { handle: "nguoikhac" })).id);
  kid = await viewerOf((await fx.user(db, { handle: "embe", ageBand: "u16" })).id);
});
afterAll(async () => {
  await closeTestDb();
});

describe("rhythm + practice", () => {
  it("cần đăng nhập; check-in tính tuần này; ghi chú riêng tư; hồ sơ công khai chỉ có currentWeeks", async () => {
    const guest = await caller(null);
    await expectCode(guest.rhythm.me(), "UNAUTHORIZED");
    await expectCode(guest.practice.checkIn({ skillId: skill.id }), "UNAUTHORIZED");
    await expectCode(guest.practice.recent(), "UNAUTHORIZED");
    await expectCode(guest.recap.month({ year: 2026, month: 11 }), "UNAUTHORIZED");

    const c = await caller(me);
    const before = await c.rhythm.me();
    expect(before).toMatchObject({ currentWeeks: 0, bestWeeks: 0, thisWeekDone: false, restWeekUsed: false });
    expect(before.weeks).toHaveLength(8);
    expect(before.weeks[7]!.state).toBe("current");

    await expectCode(c.practice.checkIn({ skillId: skill.id, note: "x".repeat(141) }), "BAD_REQUEST");
    await expectCode(c.practice.checkIn({ skillId: "khong-phai-uuid" }), "BAD_REQUEST");
    const r = await c.practice.checkIn({ skillId: skill.id, note: "Tung 3 bóng được 10 lần" });
    expect(r).toMatchObject({ counted: true, alreadyToday: false, rhythm: { currentWeeks: 1, bestWeeks: 1, thisWeekDone: true } });
    expect(await c.practice.checkIn({ skillId: skill.id })).toMatchObject({ logId: r.logId, counted: false, alreadyToday: true });
    expect((await c.rhythm.me()).weeks[7]!.state).toBe("done");
    expect((await c.practice.recent()).items).toMatchObject([{ skill: { slug: "tung-hung" }, note: "Tung 3 bóng được 10 lần" }]);
    // Người khác không có đường nào đọc ghi chú; danh sách của họ rỗng.
    expect((await (await caller(other)).practice.recent()).items).toEqual([]);

    // Người dưới 16 vẫn ghi buổi luyện (riêng tư) được.
    expect(await (await caller(kid)).practice.checkIn({ skillId: skill.id })).toMatchObject({ counted: true });

    const pub = await guest.profile.byHandle({ handle: "nguoiluyen" });
    expect(pub.rhythm).toEqual({ currentWeeks: 1 });
    expect((await c.profile.me()).rhythm).toEqual({ currentWeeks: 1 });
    await expectCode(guest.profile.byHandle({ handle: "embe" }), "NOT_FOUND");
    // Không XP, không uy tín từ nhịp tuần.
    expect(await db.xpLedger.count()).toBe(0);
    expect(await db.reputationEvent.count()).toBe(0);
  });
});

describe("recap", () => {
  it("recap.month của tôi; thẻ chia sẻ công khai theo mã; thu hồi → NOT_FOUND", async () => {
    const c = await caller(me);
    const guest = await caller(null);
    const local = new Date(Date.now() + 7 * 3_600_000);
    const year = local.getUTCFullYear();
    const month = local.getUTCMonth() + 1;
    const prev = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };

    const live = await c.recap.month({ year, month });
    expect(live).toMatchObject({ year, month, complete: false, practiceCheckins: 1, practicedWeeks: 1, topSkill: { slug: "tung-hung" }, shareToken: null });
    expect((await c.recap.month({ year })).month).toBeNull();
    await expectCode(c.recap.month({ year: year + 1, month: 1 }), "BAD_REQUEST");
    await expectCode(c.recap.month({ year, month: 13 }), "BAD_REQUEST");
    // Kỳ đang chạy chưa chia sẻ được.
    await expectCode(c.recap.createShare({ year, month }), "PRECONDITION_FAILED");

    // Tháng trước (đã khép): đặt một buổi luyện vào giữa tháng trước rồi xem + chia sẻ.
    const mid = new Date(Date.UTC(prev.year, prev.month - 1, 15, 5));
    await db.practiceLog.create({ data: { userId: me.id, skillId: skill.id, note: "ghi chú riêng", createdAt: mid } });
    const done = await c.recap.month(prev);
    expect(done).toMatchObject({ ...prev, complete: true, practiceCheckins: 1, highlight: "warmup" });
    const { token, created } = await c.recap.createShare(prev);
    expect(created).toBe(true);
    expect((await c.recap.createShare(prev)).token).toBe(token);
    expect((await c.recap.month(prev)).shareToken).toBe(token);

    // Khách xem thẻ không cần phiên: chỉ con số + tóm tắt hồ sơ; không id, không ghi chú riêng.
    const card = await guest.recap.shareCard({ token });
    expect(card).toMatchObject({ ...prev, practiceCheckins: 1, user: { handle: "nguoiluyen", displayName: "Người Luyện", isFounding: false } });
    const raw = JSON.stringify(card);
    expect(raw).not.toContain(me.id);
    expect(raw).not.toContain("ghi chú riêng");
    expect(raw).not.toContain("totalActions");
    await expectCode(guest.recap.shareCard({ token: "ngắn" }), "BAD_REQUEST");
    await expectCode(guest.recap.shareCard({ token: "A".repeat(32) }), "NOT_FOUND");

    // Người khác không thu hồi được mã của tôi; tôi thu hồi → thẻ biến mất.
    expect(await (await caller(other)).recap.revokeShare(prev)).toEqual({ revoked: false });
    expect((await guest.recap.shareCard({ token })).user.handle).toBe("nguoiluyen");
    expect(await c.recap.revokeShare(prev)).toEqual({ revoked: true });
    await expectCode(guest.recap.shareCard({ token }), "NOT_FOUND");
    // Dưới 16 tuổi: xem được của mình, không tạo được thẻ công khai.
    const k = await caller(kid);
    expect((await k.recap.month(prev)).complete).toBe(true);
    await expectCode(k.recap.createShare(prev), "FORBIDDEN", "AGE_RESTRICTED");
  });
});

describe("mẹo: cờ sáng lập + dọn media qua cron (D98)", () => {
  it("tip.get trả author.isFounding", async () => {
    await db.user.update({ where: { id: me.id }, data: { isFounding: true } });
    const c = await caller(me);
    const { tipId } = await c.tip.create({ skillId: skill.id, title: "Mẹo của người sáng lập", body: "Cứ thử đi rồi biết, sai thì làm lại." });
    const tip = await (await caller(null)).tip.get({ id: tipId });
    expect(tip.author).toMatchObject({ handle: "nguoiluyen", isFounding: true });
    expect(typeof tip.author.accountLevel).toBe("number");
  });

  it("cleanupTipMedia: xóa ảnh / clip / ảnh bìa của mẹo ẩn quá hạn, giữ hàng DB; lỗi kho được thử lại; chạy lại không làm gì", async () => {
    expect(CRON_JOBS).toEqual(expect.arrayContaining(["cleanupTipMedia", "rhythmNudge", "recapReady"]));
    const now = Date.now();
    const mk = async (o: { deletedDaysAgo?: number; clip?: boolean }) => {
      const id = Math.random().toString(36).slice(2, 10);
      const mediaKey = o.clip ? `tips/clip/${id}.mp4` : `tips/img/${id}.webp`;
      const posterKey = o.clip ? `tips/poster/${id}.webp` : null;
      const post = await db.post.create({
        data: { authorId: other.id, kind: "tip", skillId: skill.id, title: "Mẹo có media", body: "Nội dung mẹo.", mediaKind: o.clip ? "clip" : "image", mediaKey, posterKey },
      });
      storage.put(mediaKey, Buffer.from("media"), o.clip ? "video/mp4" : "image/webp");
      if (posterKey) storage.put(posterKey, Buffer.from("poster"), "image/webp");
      if (o.deletedDaysAgo !== undefined) await deleteTip(db, { tipId: post.id, userId: other.id, now: new Date(now - o.deletedDaysAgo * DAY) });
      return { id: post.id, mediaKey, posterKey };
    };
    const oldImage = await mk({ deletedDaysAgo: 31 });
    const oldClip = await mk({ deletedDaysAgo: 40, clip: true });
    const recent = await mk({ deletedDaysAgo: 3 });
    const live = await mk({ clip: true });

    // Kho hỏng đúng ở ảnh bìa: mẹo đó KHÔNG được đánh dấu (làm lại sau), mẹo khác vẫn được dọn.
    const flaky = {
      delete: async (key: string) => {
        if (key === oldClip.posterKey) throw new Error("R2 tạm lỗi");
        await storage.delete(key);
      },
    };
    expect(await cleanupTipMedia(db, flaky)).toEqual({ deleted: 1, failed: 1 });
    expect(storage.objects.has(oldImage.mediaKey)).toBe(false);
    expect(storage.objects.has(oldClip.posterKey!)).toBe(true);
    expect((await db.post.findUniqueOrThrow({ where: { id: oldClip.id } })).mediaDeletedAt).toBeNull();

    // Lần sau qua runCron (kho bình thường): làm nốt; xóa lại clip đã mất vẫn thành công.
    const report = await runCron(db, { storage });
    expect(report.cleanupTipMedia).toEqual({ ok: true, result: { deleted: 1, failed: 0 } });
    expect(storage.objects.has(oldClip.mediaKey)).toBe(false);
    expect(storage.objects.has(oldClip.posterKey!)).toBe(false);
    // Idempotent.
    expect((await runCron(db, { storage })).cleanupTipMedia).toEqual({ ok: true, skipped: true });
    expect(await cleanupTipMedia(db, storage)).toEqual({ deleted: 0, failed: 0 });

    // Mẹo mới ẩn và mẹo đang hiện còn nguyên file; hàng DB + khóa object của mẹo đã dọn vẫn còn.
    for (const t of [recent, live]) {
      expect(storage.objects.has(t.mediaKey)).toBe(true);
      expect((await db.post.findUniqueOrThrow({ where: { id: t.id } })).mediaDeletedAt).toBeNull();
    }
    expect(storage.objects.has(live.posterKey!)).toBe(true);
    for (const t of [oldImage, oldClip]) {
      const row = await db.post.findUniqueOrThrow({ where: { id: t.id } });
      expect(row.mediaKey).toBe(t.mediaKey);
      expect(row.mediaDeletedAt).not.toBeNull();
      expect(row.deletedAt).not.toBeNull();
    }
  });
});
