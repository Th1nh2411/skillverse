/**
 * Giai đoạn 2 — router: người đang học (D83), thành viên sáng lập (D84), phản hồi duyệt (D85), quy tắc (D86),
 * giới hạn đọc công khai theo IP (D87), dọn video bằng chứng (D88).
 */
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clearLearnerStatsCache } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "@skillverse/domain/testing";
import {
  appRouter,
  cleanupProofMedia,
  clientIpFromHeaders,
  createCallerFactory,
  createContext,
  createContextFromHeaders,
  createSessionFor,
  getSessionUser,
  PublicReadLimiter,
  publicReadLimiter,
  runCron,
  type SessionUser,
} from "../src";
import { MemoryStorage } from "./helpers";

const db = getTestDb();
const storage = new MemoryStorage();
const createCaller = createCallerFactory(appRouter);
const caller = async (user: SessionUser | null, ip: string | null = null) => createCaller(await createContext({ db, user, storage, ip }));

let skill: FxSkill;
let editor: SessionUser;
let alice: SessionUser;
let bob: SessionUser;
let kid: SessionUser;
const DAY = 86_400_000;

async function viewer(userId: string): Promise<SessionUser> {
  return (await getSessionUser(db, (await createSessionFor(db, userId)).sessionToken))!;
}

async function expectCode(p: Promise<unknown>, code: TRPCError["code"], reason?: string) {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    if (!(e instanceof TRPCError) || e.code !== code) return false;
    return reason === undefined || (e.cause as { reason?: string } | undefined)?.reason === reason;
  });
}

async function follows(userId: string) {
  await db.userSkill.create({ data: { userId, skillId: skill.id } });
  await db.skillFollow.create({ data: { userId, skillId: skill.id } });
}

beforeAll(async () => {
  await resetDb(db);
  clearLearnerStatsCache();
  publicReadLimiter.reset();
  const cat = await fx.category(db, { slug: "thu-cong", name: "Thủ công" });
  skill = await fx.skill(db, { categoryId: cat.id, slug: "gap-giay", name: "Gấp giấy" });
  editor = await viewer((await fx.user(db, { handle: "bientap", isEditor: true })).id);
  alice = await viewer((await fx.user(db, { handle: "alice", displayName: "A Li" })).id);
  bob = await viewer((await fx.user(db, { handle: "bob_b" })).id);
  kid = await viewer((await fx.user(db, { handle: "be_nho", ageBand: "u16" })).id);
  for (const u of [alice, bob, kid]) await follows(u.id);
});

afterAll(async () => {
  await closeTestDb();
});

describe("skill.learners + quyền riêng tư", () => {
  it("khách xem được; không có người dưới 16; tắt hiển thị thì biến mất; theo dõi qua social.follow", async () => {
    const guest = await caller(null);
    const page = await guest.skill.learners({ skillSlug: "gap-giay" });
    expect(page.items.map((i) => i.handle).sort()).toEqual(["alice", "bob_b"]);
    expect(page.total).toBe(2);
    expect(page.items.every((i) => i.followedByMe === false && i.isFounding === false)).toBe(true);
    expect(JSON.stringify(page)).not.toMatch(/@test\.skillverse\.local/);
    await expectCode(guest.skill.learners({ skillSlug: "gap-giay", limit: 31 }), "BAD_REQUEST");
    await expectCode(guest.skill.learners({ skillSlug: "khong-co" }), "NOT_FOUND");

    const detail = await guest.skill.detail({ slug: "gap-giay" });
    expect(detail.learnerCount).toBe(2);
    expect(detail.learnerPreview.map((p) => p.handle).sort()).toEqual(["alice", "bob_b"]);
    expect(detail.levels[0]).toMatchObject({ learnersHere: 2, requiredAgree: 2 });

    // Theo dõi một người trong danh sách bằng mutation sẵn có.
    const a = await caller(alice);
    await a.social.follow({ handle: "bob_b" });
    const mine = await a.skill.learners({ skillSlug: "gap-giay" });
    expect(mine.items.find((i) => i.handle === "bob_b")).toMatchObject({ followedByMe: true, isMe: false });
    expect(mine.items.find((i) => i.handle === "alice")).toMatchObject({ followedByMe: false, isMe: true });
    // Người dưới 16 tuổi không theo dõi được dù biết handle.
    await expectCode(a.social.follow({ handle: "be_nho" }), "NOT_FOUND");

    // Tắt hiển thị: chỉ chính chủ đổi được, cần đăng nhập.
    await expectCode(guest.user.updatePrivacy({ showInLearners: false }), "UNAUTHORIZED");
    const b = await caller(bob);
    expect(await b.user.updatePrivacy({ showInLearners: false })).toEqual({ showInLearners: false });
    expect((await b.profile.me()).showInLearners).toBe(false);
    expect((await guest.skill.learners({ skillSlug: "gap-giay" })).items.map((i) => i.handle)).toEqual(["alice"]);
    expect((await guest.skill.detail({ slug: "gap-giay" })).learnerCount).toBe(1);
    expect(await b.user.updatePrivacy({ showInLearners: true })).toEqual({ showInLearners: true });
    // Hồ sơ người khác không lộ cài đặt riêng tư.
    expect((await guest.profile.byHandle({ handle: "bob_b" })).showInLearners).toBeNull();
  });
});

describe("admin.setFounding", () => {
  it("chỉ biên tập viên; theo handle hoặc userId; cờ hiện ở danh sách người học và hồ sơ", async () => {
    await expectCode((await caller(null)).admin.setFounding({ handle: "alice", value: true }), "UNAUTHORIZED");
    await expectCode((await caller(alice)).admin.setFounding({ handle: "alice", value: true }), "FORBIDDEN");
    const e = await caller(editor);
    await expectCode(e.admin.setFounding({ value: true }), "BAD_REQUEST");
    await expectCode(e.admin.setFounding({ handle: "alice", userId: alice.id, value: true }), "BAD_REQUEST");
    expect(await e.admin.setFounding({ handle: "alice", value: true })).toEqual({ userId: alice.id, handle: "alice", isFounding: true });

    const guest = await caller(null);
    const learners = await guest.skill.learners({ skillSlug: "gap-giay" });
    expect(learners.items.find((i) => i.handle === "alice")?.isFounding).toBe(true);
    expect(learners.items.find((i) => i.handle === "bob_b")?.isFounding).toBe(false);
    expect((await guest.profile.byHandle({ handle: "alice" })).isFounding).toBe(true);
    clearLearnerStatsCache();
    expect((await guest.skill.detail({ slug: "gap-giay" })).learnerPreview.find((p) => p.handle === "alice")?.isFounding).toBe(true);

    expect(await e.admin.setFounding({ userId: alice.id, value: false })).toMatchObject({ isFounding: false });
  });
});

describe("review.submit — phản hồi có cấu trúc", () => {
  it("chưa đạt thiếu mẹo → BAD_REQUEST; có mẹo → người nộp thấy sau khi chốt, ẩn danh người duyệt", async () => {
    const reviewers: SessionUser[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await fx.user(db, { reputation: 70 + i });
      await fx.setUserSkillLevel(db, r.id, skill.id, 5);
      reviewers.push(await viewer(r.id));
    }
    const proof = await fx.proof(db, { userId: alice.id, skill, targetLevel: 1, status: "in_review" });
    for (const r of reviewers) {
      await db.reviewAssignment.create({ data: { proofId: proof.id, reviewerId: r.id, dueAt: new Date(Date.now() + DAY) } });
    }
    const presets = await (await caller(null)).review.feedbackPresets();
    expect(presets.praise.length).toBeGreaterThan(0);
    expect(presets.tip.length).toBeGreaterThan(0);

    for (const [i, r] of reviewers.slice(0, 2).entries()) {
      const c = await caller(r);
      const assignmentId = (await c.review.queue()).items[0]!.assignmentId;
      const task = await c.review.task({ assignmentId });
      const marks = task.criteria.map((x, j) => ({ criterionId: x.id, met: j > 0 }));
      if (i === 0) {
        await expectCode(c.review.submit({ assignmentId, verdict: "fail", marks }), "BAD_REQUEST");
        await expectCode(c.review.submit({ assignmentId, verdict: "fail", marks, praise: "Tay rất chắc" }), "BAD_REQUEST");
        await expectCode(c.review.submit({ assignmentId, verdict: "fail", marks, tip: "x".repeat(201) }), "BAD_REQUEST");
      }
      const res = await c.review.submit({ assignmentId, verdict: "fail", marks, praise: presets.praise[0], tip: presets.tip[i] });
      expect(res.xpAwarded).toBe(25);
      expect(Object.keys(res).sort()).toEqual(["outcome", "quest", "reviewId", "xpAwarded"]);
    }
    const status = await (await caller(alice)).proof.status({ proofId: proof.id });
    expect(status.status).toBe("failed");
    expect(status.requiredAgree).toBe(2);
    expect(status.feedback).toHaveLength(2);
    expect(status.feedback?.map((f) => f.tip).sort()).toEqual([presets.tip[0], presets.tip[1]].sort());
    expect(status.feedback?.every((f) => f.praise === presets.praise[0] && f.verdict === "fail")).toBe(true);
    for (const r of reviewers) expect(JSON.stringify(status.feedback)).not.toContain(r.id);
    for (const r of reviewers) expect(JSON.stringify(status.feedback)).not.toContain(r.handle);
    // Người ngoài không đọc được phản hồi.
    await expectCode((await caller(bob)).proof.status({ proofId: proof.id }), "FORBIDDEN");
  });
});

describe("community.rules + user.ackRules", () => {
  it("công khai, 3–5 dòng mỗi ngữ cảnh từ app_config; ackRules ghi một lần", async () => {
    const guest = await caller(null);
    for (const context of ["comment", "video", "review", "tip", "message"] as const) {
      const r = await guest.community.rules({ context });
      expect(r.rules.length).toBeGreaterThanOrEqual(3);
      expect(r.rules.length).toBeLessThanOrEqual(5);
      expect(r.ackAt).toBeNull();
    }
    await expectCode(guest.community.rules({ context: "khac" as never }), "BAD_REQUEST");
    await expectCode(guest.user.ackRules(), "UNAUTHORIZED");

    const b = await caller(bob);
    const first = await b.user.ackRules();
    expect(first.rulesAckAt).toBeInstanceOf(Date);
    expect((await b.user.ackRules()).rulesAckAt).toEqual(first.rulesAckAt);
    expect((await b.community.rules({ context: "video" })).ackAt).toEqual(first.rulesAckAt);
    expect((await b.profile.me()).rulesAckAt).toEqual(first.rulesAckAt);
    // Của người khác vẫn null.
    expect((await (await caller(alice)).community.rules({ context: "video" })).ackAt).toBeNull();
  });
});

describe("giới hạn đọc công khai theo IP (D87)", () => {
  const withLimits = async (extra: Record<string, number>, fn: () => Promise<void>) => {
    const before = await db.appConfig.findUniqueOrThrow({ where: { key: "rate_limits" } });
    try {
      await setConfig(db, "rate_limits", { ...(before.value as object), ...extra });
      await fn();
    } finally {
      await setConfig(db, "rate_limits", before.value);
      publicReadLimiter.reset();
      await db.rateLimit.deleteMany();
    }
  };

  it("cấu hình mặc định có sẵn sau migration và đủ rộng", async () => {
    const cfg = (await db.appConfig.findUniqueOrThrow({ where: { key: "rate_limits" } })).value as Record<string, number>;
    expect(cfg.public_read_per_minute).toBeGreaterThanOrEqual(300);
    expect(cfg.public_read_block_strikes).toBeGreaterThanOrEqual(1);
    expect(cfg.public_read_block_minutes).toBeGreaterThanOrEqual(1);
    expect(cfg.analytics_per_minute).toBe(60);
  });

  it("IP lấy từ x-forwarded-for (phần tử đầu) hoặc x-real-ip", async () => {
    expect(clientIpFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIpFromHeaders(new Headers())).toBeNull();
    const ctx = await createContextFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.7" }), db, storage);
    expect(ctx.ip).toBe("203.0.113.7");
    expect(ctx.user).toBeNull();
  });

  it("vượt hạn mức → TOO_MANY_REQUESTS (RATE_LIMITED) cho đúng IP đó; không ghi DB khi còn trong hạn mức; thủ tục cần đăng nhập không bị chặn", async () => {
    await withLimits({ public_read_per_minute: 5, public_read_block_strikes: 3, public_read_block_minutes: 10 }, async () => {
      publicReadLimiter.reset();
      await db.rateLimit.deleteMany();
      const hot = await caller(null, "198.51.100.1");
      for (let i = 0; i < 5; i++) expect(await hot.health()).toEqual({ ok: true });
      // Còn trong hạn mức: không có hàng nào trong rate_limits (không ghi DB mỗi request).
      expect(await db.rateLimit.count()).toBe(0);
      await expectCode(hot.skill.categories(), "TOO_MANY_REQUESTS", "RATE_LIMITED");
      await expectCode(hot.community.rules({ context: "video" }), "TOO_MANY_REQUESTS", "RATE_LIMITED");
      // Cạn hạn mức mới ghi MỘT "gậy" (dù bị từ chối nhiều lần liên tiếp); khóa đã băm, không chứa IP thô.
      const rows = await db.rateLimit.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ count: 1 });
      expect(rows[0]!.key).toMatch(/^pubread:[0-9a-f]{32}$/);
      expect(rows[0]!.key).not.toContain("198.51.100.1");

      // IP khác và lời gọi không có IP (server component) không bị ảnh hưởng.
      expect(await (await caller(null, "198.51.100.2")).health()).toEqual({ ok: true });
      expect(await (await caller(null)).health()).toEqual({ ok: true });
      // Người đã đăng nhập cùng IP: thủ tục cần đăng nhập vẫn chạy, thủ tục công khai thì chung hạn mức IP.
      const a = await caller(alice, "198.51.100.1");
      expect((await a.profile.me()).handle).toBe("alice");
      await expectCode(a.health(), "TOO_MANY_REQUESTS", "RATE_LIMITED");
    });
  });

  it("token bucket nạp lại theo thời gian; đủ gậy thì mọi instance cùng chặn tới hết cửa sổ; thiếu cấu hình → không giới hạn", async () => {
    await withLimits({ public_read_per_minute: 60, public_read_block_strikes: 2, public_read_block_minutes: 10 }, async () => {
      await db.rateLimit.deleteMany();
      let now = Date.UTC(2026, 11, 10, 8, 0, 0);
      const a = new PublicReadLimiter(() => now);
      const b = new PublicReadLimiter(() => now);
      const ip = "192.0.2.50";
      for (let i = 0; i < 60; i++) expect((await a.check(db, ip)).allowed).toBe(true);
      const denied = await a.check(db, ip);
      expect(denied.allowed).toBe(false);
      expect(denied.retryAfterS).toBeGreaterThanOrEqual(1);
      expect(await db.rateLimit.count()).toBe(1); // gậy thứ nhất
      // 1 giây sau nạp lại đúng 1 lượt (60/phút).
      now += 1000;
      expect((await a.check(db, ip)).allowed).toBe(true);
      expect((await a.check(db, ip)).allowed).toBe(false);
      // Gậy ghi thưa: chưa đủ 15 giây nên vẫn 1.
      expect((await db.rateLimit.findFirstOrThrow()).count).toBe(1);

      // Instance B (bucket riêng) cũng bị cào cạn → gậy thứ hai → B chặn hẳn tới hết cửa sổ.
      for (let i = 0; i < 60; i++) await b.check(db, ip);
      const blockedB = await b.check(db, ip);
      expect(blockedB.allowed).toBe(false);
      expect((await db.rateLimit.findFirstOrThrow()).count).toBe(2);
      expect(blockedB.retryAfterS).toBeGreaterThan(60);
      // 2 phút sau bucket của A đã đầy lại, nhưng khi tiêu quá nửa (lượt thứ 32) A hỏi DB, thấy đủ gậy và cũng chặn.
      now += 120_000;
      let allowedA = 0;
      for (let i = 0; i < 60; i++) if ((await a.check(db, ip)).allowed) allowedA++;
      expect(allowedA).toBe(31);
      expect((await b.check(db, ip)).allowed).toBe(false);
      // Hết cửa sổ 10 phút → mở lại.
      now += 10 * 60_000;
      expect((await a.check(db, ip)).allowed).toBe(true);
      expect((await b.check(db, ip)).allowed).toBe(true);
      // IP khác chưa từng bị ảnh hưởng; không có IP → luôn cho qua.
      expect((await b.check(db, "192.0.2.51")).allowed).toBe(true);
      expect((await b.check(db, null)).allowed).toBe(true);
    });

    await withLimits({ public_read_per_minute: 0 }, async () => {
      const off = new PublicReadLimiter();
      for (let i = 0; i < 50; i++) expect((await off.check(db, "192.0.2.60")).allowed).toBe(true);
      expect(off.size).toBe(0);
    });
  });
});

describe("cron cleanupProofMedia (D88)", () => {
  it("xóa object của bằng chứng hết hạn / chưa đạt / bị gỡ quá hạn, giữ hàng DB; chạy lại không làm gì; object lỗi được thử lại", async () => {
    await db.proof.updateMany({ data: { mediaDeletedAt: new Date() } });
    const old = new Date(Date.now() - 31 * DAY);
    const mk = async (status: "expired" | "failed" | "removed" | "passed", decidedAt: Date) => {
      const p = await fx.proof(db, { userId: bob.id, skill, targetLevel: 1, status });
      await db.proof.update({ where: { id: p.id }, data: { decidedAt } });
      storage.put(p.mediaUrl, Buffer.from("video"), "video/mp4");
      return p;
    };
    const expired = await mk("expired", old);
    const failed = await mk("failed", old);
    const removed = await mk("removed", old);
    const passed = await mk("passed", old);
    const recent = await mk("failed", new Date(Date.now() - DAY));

    // Kho hỏng với một object: object đó không bị đánh dấu, các object khác vẫn được dọn.
    const flaky = {
      delete: async (key: string) => {
        if (key === failed.mediaUrl) throw new Error("R2 tạm lỗi");
        await storage.delete(key);
      },
    };
    expect(await cleanupProofMedia(db, flaky)).toEqual({ deleted: 2, failed: 1 });
    expect(storage.objects.has(expired.mediaUrl)).toBe(false);
    expect(storage.objects.has(removed.mediaUrl)).toBe(false);
    expect(storage.objects.has(failed.mediaUrl)).toBe(true);
    expect((await db.proof.findUniqueOrThrow({ where: { id: failed.id } })).mediaDeletedAt).toBeNull();

    // Lần chạy sau (qua runCron, kho bình thường) làm nốt phần còn lại.
    const report = await runCron(db, { storage });
    expect(report.cleanupProofMedia).toEqual({ ok: true, result: { deleted: 1, failed: 0 } });
    expect(storage.objects.has(failed.mediaUrl)).toBe(false);
    // Idempotent: không còn việc → tác vụ bị bỏ qua; gọi thẳng cũng không xóa gì thêm.
    expect((await runCron(db, { storage })).cleanupProofMedia).toEqual({ ok: true, skipped: true });
    expect(await cleanupProofMedia(db, storage)).toEqual({ deleted: 0, failed: 0 });

    // Bằng chứng đã đạt và bằng chứng mới trượt còn nguyên video; mọi hàng DB còn nguyên.
    expect(storage.objects.has(passed.mediaUrl)).toBe(true);
    expect(storage.objects.has(recent.mediaUrl)).toBe(true);
    for (const p of [expired, failed, removed]) {
      const row = await db.proof.findUniqueOrThrow({ where: { id: p.id } });
      expect(row.mediaUrl).toBe(p.mediaUrl);
      expect(row.mediaDeletedAt).toBeInstanceOf(Date);
      expect(row.status).toBe(p.status);
    }
    expect((await (await caller(bob)).proof.status({ proofId: failed.id })).mediaDeleted).toBe(true);
    expect((await (await caller(bob)).proof.status({ proofId: passed.id })).mediaDeleted).toBe(false);
  });
});
