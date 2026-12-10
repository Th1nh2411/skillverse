/** Giai đoạn tăng trưởng qua router + auth: khách xem (D79), nhóm tuổi (D78), analytics (D80), mã email + One Tap (D81). */
import { TRPCError } from "@trpc/server";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getConfig, setBirthYear, type RateLimits } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb, type FxSkill } from "@skillverse/domain/testing";
import { ANALYTICS_EVENTS, emailCodeVerifyInput, googleOneTapInput } from "@skillverse/validation";
import {
  allowLoginEmail,
  allowOneTap,
  appRouter,
  createAuthAdapter,
  createCallerFactory,
  createContext,
  createSessionFor,
  getSessionUser,
  GoogleTokenError,
  googleOneTapClientId,
  hashEmailCode,
  issueEmailCode,
  signInWithGoogleIdentity,
  signInWithVerifiedEmail,
  verifyEmailCode,
  verifyGoogleIdToken,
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

let catSlug: string;
let skill: FxSkill;
let adult: SessionUser;
let editor: SessionUser;
let passedProofId: string;
const ANON = "anon_0123456789abcdef";

beforeAll(async () => {
  await resetDb(db);
  const cat = await fx.category(db, { slug: "sinh-ton", name: "Sinh tồn" });
  catSlug = cat.slug;
  skill = await fx.skill(db, { categoryId: cat.id, slug: "nhom-lua", name: "Nhóm lửa", holderCount: 40 });
  const a = await fx.user(db, { handle: "nguoilon", displayName: "Người Lớn" });
  await fx.setUserSkillLevel(db, a.id, skill.id, 1);
  adult = await viewerOf(a.id);
  editor = await viewerOf((await fx.user(db, { handle: "bientap", isEditor: true })).id);
  const proof = await fx.proof(db, { userId: a.id, skill, targetLevel: 1, status: "passed" });
  passedProofId = proof.id;
  await db.post.create({ data: { authorId: a.id, kind: "level_up", proofId: proof.id, skillId: skill.id, body: "Nhóm lửa: xong mốc Cấp 1" } });
  await db.post.create({ data: { authorId: a.id, kind: "text", body: "Mẹo giữ lửa khi trời gió" } });
});

afterAll(async () => {
  await closeTestDb();
});

describe("khách (chưa đăng nhập) — D79", () => {
  it("đọc công khai chạy không cần phiên; trường theo người xem rỗng; không lộ email / id", async () => {
    const c = await caller(null);
    expect(await c.me()).toBeNull();
    expect((await c.skill.categories()).map((x) => x.slug)).toContain(catSlug);
    expect((await c.skill.list({ categorySlug: catSlug })).items.map((s) => s.slug)).toEqual(["nhom-lua"]);
    expect((await c.skill.list()).nextCursor).toBeNull();
    expect((await c.skill.search({ query: "lửa" })).map((s) => s.slug)).toEqual(["nhom-lua"]);
    const detail = await c.skill.detail({ slug: "nhom-lua" });
    expect(detail).toMatchObject({ myLevel: null, selfLevel: 0, saved: false, isFollowing: false, myPendingProof: null });
    const tree = await c.skill.tree({ categorySlug: catSlug });
    expect(tree.nodes[0]).toMatchObject({ level: 0, selfLevel: 0, pendingProof: null });
    const home = await c.discover.home();
    expect(Object.keys(home).sort()).toEqual(["categories", "nearby", "rarest", "trending"]);
    expect(home.nearby).toEqual({ enabled: false, total: 0, people: [] });
    const profile = await c.profile.byHandle({ handle: "nguoilon" });
    expect(profile).toMatchObject({ handle: "nguoilon", isMe: false, viewerFollows: false, ageBand: null });
    const feed = await c.feed.public();
    expect(feed.items.map((i) => i.kind).sort()).toEqual(["level_up", "text"]);
    expect(feed.items.every((i) => i.myReactions.length === 0 && !i.saved && !i.followed && i.mediaUrl === null)).toBe(true);
    expect(await c.share.card({ proofId: passedProofId })).toMatchObject({ displayName: "Người Lớn", saved: false });
    expect(await c.levelUp.summary({ proofId: passedProofId })).toMatchObject({ isOwner: false, level: 1 });

    const json = JSON.stringify([detail, tree, home, profile, feed]);
    expect(json).not.toContain("@test.skillverse.local");
    expect(JSON.stringify([detail, tree, home, feed])).not.toContain(adult.id);
  });

  it("mọi thao tác ghi / dữ liệu cá nhân vẫn trả UNAUTHORIZED cho khách", async () => {
    const c = await caller(null);
    const id = "00000000-0000-4000-8000-000000000000";
    const denied: Promise<unknown>[] = [
      c.profile.me(),
      c.profile.skills({ handle: "nguoilon" }),
      c.home.feed(),
      c.home.quests(),
      c.milestone.check({ skillLevelId: id }),
      c.milestone.syncGuest({ skillLevelIds: [id] }),
      c.save.toggle({ targetType: "skill", targetId: skill.id }),
      c.save.list(),
      c.user.setBirthYear({ year: 2000 }),
      c.post.create({ body: "Bài của khách" }),
      c.post.react({ postId: id, kind: "like", on: true }),
      c.post.comment({ postId: id, body: "Hay" }),
      c.post.comments({ postId: id }),
      c.social.follow({ handle: "nguoilon" }),
      c.message.threads(),
      c.notification.list(),
      c.review.queue(),
      c.proof.limits(),
      c.proposal.list({}),
      c.challenge.pendingProofs(),
      c.admin.metrics(),
      c.admin.reports({}),
    ];
    for (const p of denied) await expectCode(p, "UNAUTHORIZED");
    await expectCode((await caller(adult)).admin.metrics(), "FORBIDDEN");
  });

  it("milestone.syncGuest sau khi đăng nhập: áp dụng theo thứ tự, bỏ qua mốc sai; tối đa 100 id", async () => {
    const u = await viewerOf((await fx.user(db, { ageBand: null })).id);
    const c = await caller(u);
    const id = (l: number) => skill.levels.get(l)!.levelId;
    expect(await c.milestone.syncGuest({ skillLevelIds: [id(2), id(1), id(4), "00000000-0000-4000-8000-000000000000"] })).toEqual({ applied: 2 });
    expect((await c.skill.detail({ slug: "nhom-lua" })).selfLevel).toBe(2);
    expect(await c.milestone.syncGuest({ skillLevelIds: [] })).toEqual({ applied: 0 });
    await expectCode(c.milestone.syncGuest({ skillLevelIds: Array.from({ length: 101 }, () => id(1)) }), "BAD_REQUEST");
    await expectCode(c.milestone.syncGuest({ skillLevelIds: ["khong-phai-uuid"] }), "BAD_REQUEST");
  });
});

describe("nhóm tuổi qua router — D78", () => {
  it("me.ageBand; chưa khai → FORBIDDEN + reason AGE_REQUIRED; khai dưới 16 → AGE_RESTRICTED; hồ sơ dưới 16 ẩn với khách", async () => {
    const row = await fx.user(db, { handle: "chuakhai", ageBand: null });
    let u = await viewerOf(row.id);
    expect(u.ageBand).toBeNull();
    let c = await caller(u);
    expect(await c.me()).toMatchObject({ handle: "chuakhai", ageBand: null });
    await expectCode(c.post.create({ body: "Bài đầu tiên" }), "FORBIDDEN", "AGE_REQUIRED");
    // Vẫn tự đánh dấu mốc và lưu được.
    expect(await c.milestone.check({ skillLevelId: skill.levels.get(1)!.levelId })).toMatchObject({ checked: true, selfLevel: 1 });
    expect(await c.save.toggle({ targetType: "skill", targetId: skill.id })).toEqual({ saved: true });

    await expectCode(c.user.setBirthYear({ year: 1800 }), "BAD_REQUEST");
    await expectCode(c.user.setBirthYear({ year: new Date().getFullYear() + 2 }), "BAD_REQUEST");
    const year = new Date().getFullYear() - 14;
    expect(await c.user.setBirthYear({ year })).toEqual({ ageBand: "u16", canPostPublic: false });
    await expectCode(c.user.setBirthYear({ year: 1990 }), "CONFLICT", "AGE_ALREADY_SET");
    // Chỉ lưu nhóm: không cột nào chứa năm sinh.
    expect(JSON.stringify(await db.user.findUniqueOrThrow({ where: { id: row.id } }))).not.toContain(String(year));

    u = await viewerOf(row.id);
    c = await caller(u);
    expect(await c.me()).toMatchObject({ ageBand: "u16" });
    await expectCode(c.post.create({ body: "Bài đầu tiên" }), "FORBIDDEN", "AGE_RESTRICTED");
    await expectCode(c.post.comment({ postId: (await db.post.findFirstOrThrow()).id, body: "Hay" }), "FORBIDDEN", "AGE_RESTRICTED");
    expect((await c.profile.me()).ageBand).toBe("u16");

    await expectCode((await caller(null)).profile.byHandle({ handle: "chuakhai" }), "NOT_FOUND");
    await expectCode((await caller(adult)).profile.byHandle({ handle: "chuakhai" }), "NOT_FOUND");
    await expectCode((await caller(adult)).message.open({ handle: "chuakhai" }), "FORBIDDEN", "RECIPIENT_UNAVAILABLE");
    expect((await (await caller(editor)).profile.byHandle({ handle: "chuakhai" })).handle).toBe("chuakhai");

    const grown = await fx.user(db, { ageBand: null });
    const gc = await caller(await viewerOf(grown.id));
    expect(await gc.user.setBirthYear({ year: new Date().getFullYear() - 25 })).toEqual({ ageBand: "18p", canPostPublic: true });
    expect(await gc.post.create({ body: "Giờ thì đăng được" })).toMatchObject({ postId: expect.any(String) });
  });
});

describe("analytics qua router — D80", () => {
  it("analytics.track công khai: chỉ tên cho phép, lọc props, gắn user khi đăng nhập, giới hạn theo anonId", async () => {
    const guest = await caller(null);
    expect(await guest.analytics.track({ name: "guest_landing", anonId: ANON, props: { path: "/", email: "a@b.vn" } })).toEqual({ ok: true });
    expect(await (await caller(adult)).analytics.track({ name: "share", anonId: ANON, props: { channel: "zalo" } })).toEqual({ ok: true });
    const rows = await db.event.findMany({ where: { anonId: ANON }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.name, r.userId, r.props])).toEqual([
      ["guest_landing", null, { path: "/" }],
      ["share", adult.id, { channel: "zalo" }],
    ]);
    await expectCode(guest.analytics.track({ name: "khong_co" as never, anonId: ANON }), "BAD_REQUEST");
    await expectCode(guest.analytics.track({ name: "share", anonId: "x" }), "BAD_REQUEST");
    await expectCode(guest.analytics.track({ name: "share", anonId: ANON, props: { blob: "y".repeat(2000) } }), "BAD_REQUEST");

    const limits = await getConfig<RateLimits>(db, "rate_limits");
    const spam = "spam_0123456789abcdef";
    await db.rateLimit.deleteMany();
    // Dồn bộ đếm của cửa sổ hiện tại tới sát giới hạn rồi gọi thật.
    for (let i = 0; i < 2; i++) await guest.analytics.track({ name: "skill_view", anonId: spam });
    await db.rateLimit.updateMany({ data: { count: limits.analytics_per_minute } });
    const before = await db.event.count({ where: { anonId: spam } });
    try {
      await guest.analytics.track({ name: "skill_view", anonId: spam });
      // Hiếm: vừa sang phút mới giữa hai lệnh → cửa sổ mới, lượt này hợp lệ.
    } catch (e) {
      expect(e).toBeInstanceOf(TRPCError);
      expect((e as TRPCError).code).toBe("TOO_MANY_REQUESTS");
      expect(((e as TRPCError).cause as { reason?: string }).reason).toBe("RATE_LIMITED");
      expect(await db.event.count({ where: { anonId: spam } })).toBe(before);
    }
  });

  it("admin.metrics chỉ biên tập viên; trả đủ tuần và mọi tên sự kiện, chỉ số đếm", async () => {
    const m = await (await caller(editor)).admin.metrics({ weeks: 3 });
    expect(m.weeks).toHaveLength(3);
    expect((await (await caller(editor)).admin.metrics()).weeks).toHaveLength(8);
    const current = m.weeks[2]!;
    expect(current.isoWeek).toMatch(/^\d{4}-W\d{2}$/);
    expect(Object.keys(current.events).sort()).toEqual([...ANALYTICS_EVENTS].sort());
    expect(current.events.guest_landing).toBe(1);
    expect(current.events.share).toBe(1);
    expect(current.signups).toBeGreaterThanOrEqual(3);
    expect(current.retention).toMatchObject({ w1: null, w4: null });
    await expectCode((await caller(editor)).admin.metrics({ weeks: 0 }), "BAD_REQUEST");
    await expectCode((await caller(editor)).admin.metrics({ weeks: 27 }), "BAD_REQUEST");
  });
});

describe("mã email 6 số — D81", () => {
  const SECRET = "test-only-secret";
  const NOW = new Date("2026-11-11T08:00:00Z");
  const min = (m: number) => new Date(NOW.getTime() + m * 60_000);

  it("schema: email chuẩn hóa chữ thường, mã đúng 6 chữ số", () => {
    expect(emailCodeVerifyInput.parse({ email: "  Ai.Do@Example.COM ", code: " 012345 " })).toEqual({ email: "ai.do@example.com", code: "012345" });
    for (const bad of [{ email: "khong-phai-email", code: "123456" }, { email: "a@b.vn", code: "12345" }, { email: "a@b.vn", code: "12345a" }]) {
      expect(emailCodeVerifyInput.safeParse(bad).success).toBe(false);
    }
  });

  it("chỉ lưu HMAC; mã đúng dùng một lần, xóa luôn magic link còn treo; tạo người dùng mới qua cùng adapter", async () => {
    const email = "moi@example.com";
    const { code, expires, ttlMinutes } = await issueEmailCode(db, { email: " Moi@Example.com ", now: NOW, secret: SECRET });
    expect(code).toMatch(/^\d{6}$/);
    expect(ttlMinutes).toBe(10);
    expect(expires.getTime()).toBe(min(10).getTime());
    const row = await db.authEmailCode.findUniqueOrThrow({ where: { email } });
    expect(row.codeHash).toBe(hashEmailCode(email, code, SECRET));
    expect(JSON.stringify(row)).not.toContain(code);
    await db.authVerificationToken.create({ data: { identifier: email, token: "hashed-magic-link", expires: min(60 * 24) } });

    // Mã của email khác không dùng được cho email này.
    const other = await issueEmailCode(db, { email: "khac@example.com", now: NOW, secret: SECRET });
    if (other.code !== code) {
      expect(await verifyEmailCode(db, { email, code: other.code, ip: "198.51.100.1", now: min(1), secret: SECRET })).toMatchObject({
        ok: false,
        error: "INVALID_CODE",
        attemptsLeft: 4,
      });
    }
    expect(await verifyEmailCode(db, { email: "MOI@example.com", code, ip: "198.51.100.1", now: min(2), secret: SECRET })).toEqual({ ok: true, email });
    expect(await db.authEmailCode.count({ where: { email } })).toBe(0);
    expect(await db.authVerificationToken.count({ where: { identifier: email } })).toBe(0);
    // Dùng lại → không còn mã.
    expect(await verifyEmailCode(db, { email, code, ip: "198.51.100.1", now: min(3), secret: SECRET })).toEqual({ ok: false, error: "INVALID_CODE" });

    const login = await signInWithVerifiedEmail(db, { email, method: "email_code" });
    expect(login).toMatchObject({ ok: true, isNewUser: true, user: { handle: "moi", onboarded: false, ageBand: null } });
    expect((await getSessionUser(db, login!.sessionToken))?.id).toBe(login!.user.id);
    const u = await db.user.findUniqueOrThrow({ where: { email } });
    expect(u.emailVerified).not.toBeNull();
    expect(await db.event.findFirstOrThrow({ where: { userId: u.id, name: "login_complete" } })).toMatchObject({
      props: { method: "email_code", isNewUser: true },
    });
    // Lần sau: cùng tài khoản, không tạo mới.
    const again = await signInWithVerifiedEmail(db, { email: "MOI@example.com", method: "email_code" });
    expect(again).toMatchObject({ isNewUser: false, user: { id: u.id } });
    expect(await db.user.count({ where: { email } })).toBe(1);
  });

  it("hết hạn sau 10 phút; tối đa 5 lần thử mỗi mã (kể cả thử song song); mã mới đặt lại bộ đếm", async () => {
    const email = "thu@example.com";
    const first = await issueEmailCode(db, { email, now: NOW, secret: SECRET });
    expect(await verifyEmailCode(db, { email, code: first.code, now: min(11), secret: SECRET })).toEqual({ ok: false, error: "EXPIRED" });

    const second = await issueEmailCode(db, { email, now: min(20), secret: SECRET });
    const wrong = second.code === "000000" ? "111111" : "000000";
    const tries = await Promise.all(
      Array.from({ length: 8 }, (_, i) => verifyEmailCode(db, { email, code: wrong, ip: `203.0.113.${i}`, now: min(21), secret: SECRET })),
    );
    expect(tries.filter((t) => !t.ok && t.error === "INVALID_CODE")).toHaveLength(5);
    expect(tries.filter((t) => !t.ok && t.error === "TOO_MANY_ATTEMPTS")).toHaveLength(3);
    // Hết lượt → mã ĐÚNG cũng bị từ chối.
    expect(await verifyEmailCode(db, { email, code: second.code, ip: "203.0.113.99", now: min(22), secret: SECRET })).toMatchObject({
      ok: false,
      error: "TOO_MANY_ATTEMPTS",
    });
    const third = await issueEmailCode(db, { email, now: min(23), secret: SECRET });
    expect(await verifyEmailCode(db, { email, code: third.code, ip: "203.0.113.99", now: min(24), secret: SECRET })).toEqual({ ok: true, email });
  });

  it("giới hạn tần suất theo email + IP (kiểm mã) và theo email (gửi mail); tài khoản bị khóa không có phiên", async () => {
    const limits = await getConfig<RateLimits>(db, "rate_limits");
    const email = "gioihan@example.com";
    const at = min(600);
    const results = [];
    for (let i = 0; i < limits.email_code_verify_per_10min + 1; i++) {
      results.push(await verifyEmailCode(db, { email, code: "123456", ip: "192.0.2.7", now: at, secret: SECRET }));
    }
    expect(results.slice(0, -1).every((r) => !r.ok && r.error === "INVALID_CODE")).toBe(true);
    expect(results.at(-1)).toEqual({ ok: false, error: "RATE_LIMITED" });
    // IP khác chưa bị chặn.
    expect(await verifyEmailCode(db, { email, code: "123456", ip: "192.0.2.8", now: at, secret: SECRET })).toMatchObject({ error: "INVALID_CODE" });

    const sends = [];
    for (let i = 0; i < limits.email_send_per_hour + 1; i++) sends.push(await allowLoginEmail(db, { email: "Gui@example.com", ip: "192.0.2.9", now: at }));
    expect(sends).toEqual([...Array.from({ length: limits.email_send_per_hour }, () => true), false]);
    expect(await allowLoginEmail(db, { email: "khac2@example.com", ip: "192.0.2.9", now: at })).toBe(true);

    const banned = await fx.user(db, { status: "banned" });
    expect(await signInWithVerifiedEmail(db, { email: banned.email, method: "email_code" })).toBeNull();
    expect(await db.authSession.count({ where: { userId: banned.id } })).toBe(0);
  });
});

describe("Google One Tap — D81", () => {
  const AUD = "client-id.apps.googleusercontent.com";
  let keys: JWK;
  let sign: (claims: Record<string, unknown>, o?: { iss?: string; aud?: string; exp?: string | number; key?: CryptoKey }) => Promise<string>;
  let otherKey: CryptoKey;

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    otherKey = (await generateKeyPair("RS256")).privateKey;
    keys = await exportJWK(pair.publicKey);
    sign = (claims, o = {}) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "RS256" })
        .setIssuer(o.iss ?? "https://accounts.google.com")
        .setAudience(o.aud ?? AUD)
        .setIssuedAt()
        .setExpirationTime(o.exp ?? "5m")
        .sign(o.key ?? pair.privateKey);
  });

  const claims = { sub: "google-sub-1", email: "Tap@Example.com", email_verified: true, name: "Người Tap", picture: "https://lh3.googleusercontent.com/a/x" };

  it("bật theo AUTH_GOOGLE_ID; schema credential là JWT", () => {
    expect(googleOneTapClientId({} as NodeJS.ProcessEnv)).toBeNull();
    expect(googleOneTapClientId({ AUTH_GOOGLE_ID: " abc " } as NodeJS.ProcessEnv)).toBe("abc");
    expect(googleOneTapInput.safeParse({ credential: "khong phai jwt" }).success).toBe(false);
    expect(googleOneTapInput.safeParse({ credential: "aaaaaaaaaa.bbbbbbbbbb.cccccccccc" }).success).toBe(true);
  });

  it("xác minh chữ ký, audience, issuer, hạn, email đã xác minh", async () => {
    expect(await verifyGoogleIdToken(await sign(claims), { audience: AUD, keys })).toEqual({
      sub: "google-sub-1",
      email: "tap@example.com",
      name: "Người Tap",
      picture: "https://lh3.googleusercontent.com/a/x",
    });
    expect((await verifyGoogleIdToken(await sign(claims, { iss: "accounts.google.com" }), { audience: AUD, keys })).sub).toBe("google-sub-1");
    const bad: (() => Promise<unknown>)[] = [
      async () => verifyGoogleIdToken(await sign(claims, { aud: "ung-dung-khac" }), { audience: AUD, keys }),
      async () => verifyGoogleIdToken(await sign(claims, { iss: "https://evil.example" }), { audience: AUD, keys }),
      async () => verifyGoogleIdToken(await sign(claims, { exp: Math.floor(Date.now() / 1000) - 3600 }), { audience: AUD, keys }),
      async () => verifyGoogleIdToken(await sign(claims, { key: otherKey }), { audience: AUD, keys }),
      async () => verifyGoogleIdToken(await sign({ ...claims, email_verified: false }), { audience: AUD, keys }),
      async () => verifyGoogleIdToken(await sign({ ...claims, sub: undefined }), { audience: AUD, keys }),
      async () => verifyGoogleIdToken("a.b.c", { audience: AUD, keys }),
    ];
    for (const run of bad) await expect(run()).rejects.toBeInstanceOf(GoogleTokenError);
  });

  it("đăng nhập: tạo tài khoản + liên kết google/sub; lần sau cùng tài khoản; trùng tài khoản Google OAuth của Auth.js", async () => {
    const id = await verifyGoogleIdToken(await sign(claims), { audience: AUD, keys });
    const first = await signInWithGoogleIdentity(db, id);
    expect(first).toMatchObject({ ok: true, isNewUser: true, user: { displayName: "Người Tap", onboarded: false } });
    if (!first.ok) throw new Error("unreachable");
    const acc = await db.authAccount.findUniqueOrThrow({ where: { provider_providerAccountId: { provider: "google", providerAccountId: "google-sub-1" } } });
    expect(acc).toMatchObject({ userId: first.user.id, type: "oidc" });
    // Cùng đường với adapter của Google OAuth: getUserByAccount trả đúng người.
    expect((await createAuthAdapter(db).getUserByAccount!({ provider: "google", providerAccountId: "google-sub-1" }))?.id).toBe(first.user.id);
    expect((await getSessionUser(db, first.sessionToken))?.id).toBe(first.user.id);

    // Lần sau (kể cả khi email Google đã đổi) → vẫn tài khoản theo sub, không tạo mới.
    const second = await signInWithGoogleIdentity(db, { ...id, email: "doi-email@example.com" });
    expect(second).toMatchObject({ ok: true, isNewUser: false, user: { id: first.user.id } });
    expect(await db.user.count({ where: { email: { in: ["tap@example.com", "doi-email@example.com"] } } })).toBe(1);
    const events = await db.event.findMany({ where: { userId: first.user.id, name: "login_complete" } });
    expect(events.map((e) => e.props)).toEqual([
      { method: "one_tap", isNewUser: true },
      { method: "one_tap", isNewUser: false },
    ]);

    // Email đã thuộc tài khoản khác (đăng ký bằng email) → không tự liên kết.
    const emailUser = await fx.user(db);
    expect(await signInWithGoogleIdentity(db, { sub: "google-sub-2", email: emailUser.email, name: null, picture: null })).toEqual({
      ok: false,
      error: "ACCOUNT_NOT_LINKED",
    });
    expect(await db.authAccount.count({ where: { providerAccountId: "google-sub-2" } })).toBe(0);

    // Tài khoản bị khóa → không có phiên.
    await db.user.update({ where: { id: first.user.id }, data: { status: "banned" } });
    expect(await signInWithGoogleIdentity(db, id)).toEqual({ ok: false, error: "ACCOUNT_BLOCKED" });

    const limits = await getConfig<RateLimits>(db, "rate_limits");
    const at = new Date("2026-11-12T00:00:00Z");
    const hits = [];
    for (let i = 0; i < limits.one_tap_per_10min + 1; i++) hits.push(await allowOneTap(db, { ip: "192.0.2.50", now: at }));
    expect(hits.at(-1)).toBe(false);
    expect(hits.slice(0, -1).every(Boolean)).toBe(true);
  });

  it("setBirthYear của domain dùng được ngay sau đăng nhập mới (ageBand vào phiên)", async () => {
    const login = await signInWithVerifiedEmail(db, { email: "tuoi@example.com", method: "email_code" });
    await setBirthYear(db, { userId: login!.user.id, year: new Date().getFullYear() - 17 });
    expect((await getSessionUser(db, login!.sessionToken))?.ageBand).toBe("16_17");
  });
});
