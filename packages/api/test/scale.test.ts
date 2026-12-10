/**
 * Giai đoạn 4 (D108–D115) qua router: cờ tính năng, tổ đội, xác thực số điện thoại, đăng nhập Zalo / Facebook,
 * tài khoản không có email, kênh SMS.
 */
import { Auth, skipCSRFCheck, type AuthConfig } from "@auth/core";
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DomainError, recordWeeklyAction, type SmsProvider } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "@skillverse/domain/testing";
import {
  appRouter,
  CRON_JOBS,
  createAuthAdapter,
  createCallerFactory,
  createContext,
  createHttpSms,
  createSessionFor,
  createZaloTokenFetch,
  facebookProfile,
  facebookProviderOptions,
  fetchZaloProfile,
  getSessionUser,
  loginMethodForProvider,
  loginProviderFlags,
  publicReadLimiter,
  renderSmsBody,
  runCron,
  smsFromEnv,
  startSession,
  ZALO_TOKEN_URL,
  ZALO_USERINFO_URL,
  zaloProfile,
  zaloProvider,
  type SessionUser,
} from "../src";
import { MemoryStorage } from "./helpers";

const db = getTestDb();
const storage = new MemoryStorage();
const createCaller = createCallerFactory(appRouter);
const sent: { to: string; code?: string }[] = [];
const sms: SmsProvider = {
  name: "fake",
  async send(to, _text, meta) {
    sent.push({ to, code: meta?.code });
  },
};
const caller = async (user: SessionUser | null, ip: string | null = null) =>
  createCaller(await createContext({ db, user, storage, ip, push: null, sms, phoneSecret: "test-only-phone-secret-0123456789" }));

let skill: FxSkill;
let editor: SessionUser;
let alice: SessionUser;
let bob: SessionUser;
let kid: SessionUser;

async function viewer(userId: string): Promise<SessionUser> {
  return (await getSessionUser(db, (await createSessionFor(db, userId)).sessionToken))!;
}

async function expectError(p: Promise<unknown>, code: TRPCError["code"], reason?: DomainError["reason"]) {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    if (!(e instanceof TRPCError) || e.code !== code) return false;
    return reason === undefined || (e.cause instanceof DomainError && e.cause.reason === reason);
  });
}

const flags = (v: { groups?: boolean; phone_verification?: boolean }) =>
  setConfig(db, "features", { groups: false, phone_verification: false, ...v });

beforeAll(async () => {
  await resetDb(db);
});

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
  kid = await viewer((await fx.user(db, { handle: "be_nho", ageBand: "u16" })).id);
});

afterAll(async () => {
  await flags({});
  await closeTestDb();
});

describe("app.features + admin.setFeature (D108)", () => {
  it("công khai; mặc định tắt; chỉ biên tập viên bật; cờ đăng nhập theo khóa môi trường", async () => {
    const guest = await caller(null);
    expect(await guest.app.features()).toEqual({ groups: false, phone_verification: false, zalo_login: false, facebook_login: false });
    await expectError(guest.admin.setFeature({ key: "groups", value: true }), "UNAUTHORIZED");
    await expectError((await caller(alice)).admin.setFeature({ key: "groups", value: true }), "FORBIDDEN");
    await expectError((await caller(editor)).admin.setFeature({ key: "zalo_login" as "groups", value: true }), "BAD_REQUEST");
    expect(await (await caller(editor)).admin.setFeature({ key: "groups", value: true })).toEqual({ groups: true, phone_verification: false });
    expect(await guest.app.features()).toMatchObject({ groups: true, phone_verification: false });

    const keep = { ...process.env };
    try {
      process.env.AUTH_ZALO_ID = "z-id";
      process.env.AUTH_ZALO_SECRET = "z-secret";
      process.env.AUTH_FACEBOOK_ID = "f-id"; // thiếu secret → vẫn tắt
      expect(await guest.app.features()).toMatchObject({ zalo_login: true, facebook_login: false });
    } finally {
      process.env = keep;
    }
  });

  it("cờ tắt: squad.* và phone.start / verify trả FEATURE_DISABLED; đăng bài / mẹo không đổi; cron bỏ qua squadWeekDone", async () => {
    const a = await caller(alice);
    await expectError(a.squad.mine(), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    await expectError(a.squad.create({ skillId: skill.id, name: "Tổ nút dây" }), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    await expectError(a.phone.start({ phone: "0912345678" }), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    await expectError(a.phone.verify({ code: "123456" }), "PRECONDITION_FAILED", "FEATURE_DISABLED");
    expect(await a.phone.status()).toEqual({ required: false, verified: false, verifiedAt: null, maskedPhone: null, pending: null });
    expect(sent).toHaveLength(0);
    await expect(a.post.create({ body: "Hôm nay tập nút thòng lọng" })).resolves.toBeTruthy();
    await expect(a.tip.create({ skillId: skill.id, title: "Giữ dây căng", body: "Giữ dây căng khi siết nút để nút không bị lỏng." })).resolves.toBeTruthy();

    expect(CRON_JOBS).toContain("squadWeekDone");
    const report = await runCron(db, { storage, push: null });
    expect(report.squadWeekDone).toEqual({ ok: true, skipped: true });
  });
});

describe("squad.* (D109)", () => {
  beforeEach(async () => {
    await flags({ groups: true });
  });

  it("tạo → mời → vào → xem → cổ vũ → rời; quyền và mã lý do đúng", async () => {
    const a = await caller(alice);
    const b = await caller(bob);
    await expectError((await caller(null)).squad.mine(), "UNAUTHORIZED");
    await expectError(a.squad.create({ skillId: skill.id, name: "xem http://x.vn" }), "BAD_REQUEST");
    await expectError((await caller(kid)).squad.create({ skillId: skill.id, name: "Tổ nhí" }), "FORBIDDEN", "AGE_RESTRICTED");

    const { id, inviteCode } = await a.squad.create({ skillId: skill.id, name: "Tổ nút dây" });
    await expectError(a.squad.create({ skillId: skill.id, name: "Tổ nữa" }), "CONFLICT", "SQUAD_SKILL_TAKEN");
    await expectError(b.squad.get({ id }), "NOT_FOUND");
    await expectError(b.squad.join({ inviteCode: "khong-co-ma-nay-dau-nhe" }), "NOT_FOUND", "SQUAD_INVITE_INVALID");
    await expectError((await caller(kid)).squad.join({ inviteCode }), "FORBIDDEN", "AGE_RESTRICTED");
    expect(await b.squad.invitePreview({ inviteCode })).toMatchObject({ id, name: "Tổ nút dây", memberCount: 1, full: false, alreadyMember: false });
    expect(await b.squad.join({ inviteCode })).toEqual({ squadId: id, alreadyMember: false });

    const view = await b.squad.get({ id });
    expect(view.members.map((m) => [m.handle, m.role, m.isMe]).sort()).toEqual([
      ["alice", "owner", false],
      ["bob_b", "member", true],
    ]);
    expect(view.weeklyGoal).toMatchObject({ practiced: 0, total: 2, active: true, complete: false });
    expect(JSON.stringify(view)).not.toMatch(/email|phone/i);
    expect((await b.squad.mine()).items.map((s) => s.id)).toEqual([id]);

    await expectError(b.squad.rename({ squadId: id, name: "Tên khác" }), "FORBIDDEN");
    await expectError(b.squad.rotateInvite({ squadId: id }), "FORBIDDEN");
    await expectError(b.squad.archive({ squadId: id }), "FORBIDDEN");
    expect(await a.squad.rename({ squadId: id, name: "Tổ dây thừng" })).toEqual({ id, name: "Tổ dây thừng" });
    const rotated = await a.squad.rotateInvite({ squadId: id });
    await expectError((await caller(editor)).squad.join({ inviteCode }), "NOT_FOUND", "SQUAD_INVITE_INVALID");

    expect(await a.squad.cheer({ squadId: id, toUserId: bob.id, kind: "nudge" })).toEqual({ ok: true, kind: "nudge", remainingToday: 0 });
    await expectError(a.squad.cheer({ squadId: id, toUserId: bob.id, kind: "nudge" }), "TOO_MANY_REQUESTS", "SQUAD_CHEER_LIMIT");
    await expectError(a.squad.cheer({ squadId: id, toUserId: alice.id, kind: "cheer" }), "BAD_REQUEST");
    const notes = await b.notification.list({});
    expect(notes.items.map((n) => [n.kind, n.refType, n.refId])).toEqual([["squad_nudge", "squad", id]]);

    // Cả tổ luyện xong → cron báo một lần.
    await recordWeeklyAction(db, { userId: alice.id });
    await recordWeeklyAction(db, { userId: bob.id });
    expect((await a.squad.get({ id })).weeklyGoal.complete).toBe(true);
    const report = await runCron(db, { storage, push: null });
    expect(report.squadWeekDone).toEqual({ ok: true, result: { enabled: true, squads: 1, notified: 2 } });
    expect((await runCron(db, { storage, push: null })).squadWeekDone).toEqual({ ok: true, skipped: true });
    expect((await a.notification.list({})).items.map((n) => n.kind)).toContain("squad_week_done");

    // Chủ tổ rời → bob lên làm chủ; bob rời nốt → tổ tự lưu trữ, mã mời hết hiệu lực.
    expect(await a.squad.leave({ squadId: id })).toEqual({ left: true, ownerTransferred: true, archived: false });
    expect((await b.squad.get({ id })).role).toBe("owner");
    expect(await b.squad.leave({ squadId: id })).toEqual({ left: true, ownerTransferred: false, archived: true });
    await expectError(a.squad.join({ inviteCode: rotated.inviteCode }), "NOT_FOUND", "SQUAD_INVITE_INVALID");
    expect((await a.squad.mine()).items).toEqual([]);
  });
});

describe("phone.* (D111)", () => {
  beforeEach(async () => {
    await flags({ phone_verification: true });
  });

  it("PHONE_REQUIRED cho nội dung công khai (tuổi xét trước) → xác thực → đăng được; không bao giờ trả số đầy đủ", async () => {
    const a = await caller(alice, "203.0.113.5");
    const post = { body: "Hôm nay tập nút thòng lọng" };
    const tip = { skillId: skill.id, title: "Giữ dây căng", body: "Giữ dây căng khi siết nút để nút không bị lỏng." };
    await expectError(a.post.create(post), "FORBIDDEN", "PHONE_REQUIRED");
    await expectError(a.tip.create(tip), "FORBIDDEN", "PHONE_REQUIRED");
    await expectError((await caller(kid)).post.create(post), "FORBIDDEN", "AGE_RESTRICTED");
    const noAge = await viewer((await fx.user(db, { ageBand: null })).id);
    await expectError((await caller(noAge)).post.create(post), "FORBIDDEN", "AGE_REQUIRED");
    // Việc riêng tư vẫn chạy.
    await expect(a.milestone.check({ skillLevelId: skill.levels.get(1)!.levelId })).resolves.toBeTruthy();

    await expectError(a.phone.start({ phone: "+1 202 555 0100" }), "BAD_REQUEST");
    await expectError((await caller(null)).phone.start({ phone: "0912345678" }), "UNAUTHORIZED");
    const started = await a.phone.start({ phone: "0912 345 678" });
    expect(started.maskedPhone).toBe("•••• ••• 678");
    expect(JSON.stringify(started)).not.toContain("912345");
    expect(sent).toEqual([{ to: "+84912345678", code: expect.stringMatching(/^\d{6}$/) }]);
    const status = await a.phone.status();
    expect(status).toMatchObject({ required: true, verified: false, pending: { maskedPhone: "•••• ••• 678", attemptsLeft: 5 } });
    expect(JSON.stringify(status)).not.toContain("912345");
    await expectError(a.phone.start({ phone: "0912345678" }), "TOO_MANY_REQUESTS", "RATE_LIMITED");

    const code = sent[0]!.code!;
    await expectError(a.phone.verify({ code: "12345" }), "BAD_REQUEST");
    await expectError(a.phone.verify({ code: code === "000000" ? "000001" : "000000" }), "BAD_REQUEST", "PHONE_CODE_INVALID");
    const done = await a.phone.verify({ code });
    expect(done).toMatchObject({ verified: true, maskedPhone: "•••• ••• 678" });
    expect(await a.phone.status()).toMatchObject({ required: true, verified: true, maskedPhone: "•••• ••• 678", pending: null });
    await expectError(a.phone.start({ phone: "0987654321" }), "CONFLICT", "PHONE_ALREADY_VERIFIED");
    await expect(a.post.create(post)).resolves.toBeTruthy();
    await expect(a.tip.create(tip)).resolves.toBeTruthy();

    // `me`, hồ sơ công khai và hồ sơ của chính mình không chứa số điện thoại dưới bất kỳ dạng nào.
    for (const out of [await a.me(), await a.profile.me(), await (await caller(bob)).profile.byHandle({ handle: "alice" })]) {
      expect(JSON.stringify(out)).not.toMatch(/phone|912345|•/i);
    }

    // Số đã có chủ: bob chỉ biết điều đó sau khi nhập đúng mã gửi tới chính số ấy.
    const b = await caller(bob, "203.0.113.6");
    await expect(b.phone.start({ phone: "84912345678" })).resolves.toBeTruthy();
    await expectError(b.phone.verify({ code: sent[1]!.code! }), "CONFLICT", "PHONE_TAKEN");
    await expectError(b.post.create(post), "FORBIDDEN", "PHONE_REQUIRED");

    // Xóa tài khoản → số được gỡ khỏi tài khoản cũ và dùng lại được.
    await createAuthAdapter(db).deleteUser!(alice.id);
    const gone = await db.user.findUniqueOrThrow({ where: { id: alice.id } });
    expect([gone.phoneHash, gone.phoneE164Enc, gone.phoneVerifiedAt]).toEqual([null, null, null]);
  });

  it("chưa cấu hình nhà cung cấp SMS → SMS_FAILED, không tạo lượt chờ", async () => {
    const noSms = createCaller(await createContext({ db, user: alice, storage, push: null, sms: null, phoneSecret: "test-only-phone-secret-0123456789" }));
    await expectError(noSms.phone.start({ phone: "0912345678" }), "PRECONDITION_FAILED", "SMS_FAILED");
    expect(await db.phoneVerification.count()).toBe(0);
  });
});

describe("kênh SMS (D112)", () => {
  it("smsFromEnv: console khi dev, TẮT trên production nếu không chọn, http cần URL", () => {
    expect(smsFromEnv({ NODE_ENV: "development" })?.name).toBe("console");
    expect(smsFromEnv({ NODE_ENV: "production" })).toBeNull();
    expect(smsFromEnv({ NODE_ENV: "production", SMS_PROVIDER: "console" })?.name).toBe("console");
    expect(smsFromEnv({ NODE_ENV: "production", SMS_PROVIDER: "http" })).toBeNull();
    expect(smsFromEnv({ NODE_ENV: "production", SMS_PROVIDER: "http", SMS_HTTP_URL: "https://sms.example/send" })?.name).toBe("http");
    expect(smsFromEnv({ SMS_PROVIDER: "twilio" })).toBeNull();
    expect(() => smsFromEnv({ SMS_PROVIDER: "http", SMS_HTTP_URL: "https://sms.example/send", SMS_HTTP_HEADERS: "khong-phai-json" })).toThrow();
  });

  it("http: thay chỗ giữ chỗ có escape JSON, gửi header xác thực, 2xx + okPattern mới là thành công", async () => {
    expect(JSON.parse(renderSmsBody('{"phone":"{{to_local}}","intl":"{{to_plain}}","e164":"{{to}}","otp":"{{code}}","ttl":"{{ttl}}","msg":"{{text}}","x":"{{la}}"}', {
      to: "+84912345678",
      text: 'Ma "123456"\nhet han',
      code: "123456",
      ttl: 5,
    }))).toEqual({ phone: "0912345678", intl: "84912345678", e164: "+84912345678", otp: "123456", ttl: "5", msg: 'Ma "123456"\nhet han', x: "{{la}}" });

    const calls: { url: string; init: RequestInit }[] = [];
    let reply = new Response('{"error":0}', { status: 200 });
    const http = createHttpSms({
      url: "https://sms.example/send",
      auth: "Bearer k",
      headers: { "x-brand": "SkillVerse" },
      bodyTemplate: '{"to":"{{to_plain}}","template_data":{"otp":"{{code}}"}}',
      okPattern: '"error"\\s*:\\s*0',
      fetchImpl: async (url, init) => {
        calls.push({ url, init: init! });
        return reply;
      },
    });
    await http.send("+84912345678", "Ma 123456", { code: "123456", ttlMinutes: 5 });
    expect(calls[0]!.url).toBe("https://sms.example/send");
    expect(calls[0]!.init.headers).toMatchObject({ Authorization: "Bearer k", "x-brand": "SkillVerse", "Content-Type": "application/json" });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ to: "84912345678", template_data: { otp: "123456" } });
    reply = new Response('{"error":-124,"message":"token invalid"}', { status: 200 });
    await expect(http.send("+84912345678", "Ma 123456")).rejects.toThrow(/SMS_HTTP_OK_PATTERN/);
    reply = new Response("no", { status: 500 });
    const err = await http.send("+84912345678", "Ma 123456").catch((e: Error) => e);
    expect((err as Error).message).toBe("HTTP 500");
    expect((err as Error).message).not.toContain("912345678");
  });
});

describe("đăng nhập Zalo / Facebook (D113, D114)", () => {
  it("bật / tắt theo cặp khóa môi trường; phương thức login_complete", () => {
    expect(loginProviderFlags({})).toEqual({ google: false, facebook: false, zalo: false });
    expect(loginProviderFlags({ AUTH_ZALO_ID: "a" })).toMatchObject({ zalo: false });
    expect(loginProviderFlags({ AUTH_ZALO_ID: "a", AUTH_ZALO_SECRET: "b", AUTH_FACEBOOK_ID: "c", AUTH_FACEBOOK_SECRET: "d" })).toEqual({
      google: false,
      facebook: true,
      zalo: true,
    });
    expect(zaloProvider({})).toBeNull();
    expect(zaloProvider({ AUTH_ZALO_ID: "a" })).toBeNull();
    expect(facebookProviderOptions({ AUTH_FACEBOOK_SECRET: "d" })).toBeNull();
    expect(["google", "facebook", "zalo", "nodemailer", undefined].map(loginMethodForProvider)).toEqual(["google", "facebook", "zalo", "email", "email"]);
  });

  it("Zalo: cấu hình OAuth + PKCE, không email / ảnh; đổi mã lấy token theo kiểu Zalo rồi dịch về chuẩn OAuth", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    let reply: Response = new Response(JSON.stringify({ access_token: "AT", refresh_token: "RT", expires_in: "3600" }), { status: 200 });
    const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return reply.clone();
    };
    const p = zaloProvider({ AUTH_ZALO_ID: "app-1", AUTH_ZALO_SECRET: "sec-1" }, fetchImpl)!;
    expect(p).toMatchObject({ id: "zalo", type: "oauth", clientId: "app-1", checks: ["pkce", "state"] });
    expect(p.authorization).toMatchObject({ url: "https://oauth.zaloapp.com/v4/permission", params: { app_id: "app-1" } });

    const tokenFetch = createZaloTokenFetch({ appId: "app-1", appSecret: "sec-1", fetchImpl });
    const ok = await tokenFetch(ZALO_TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "authorization_code", code: "CODE", code_verifier: "VER", redirect_uri: "https://x/cb", client_id: "app-1", client_secret: "sec-1" }),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ access_token: "AT", token_type: "bearer", expires_in: 3600 });
    const sentBody = calls[0]!.init!.body as URLSearchParams;
    expect(Object.fromEntries(sentBody)).toEqual({ app_id: "app-1", grant_type: "authorization_code", code: "CODE", code_verifier: "VER" });
    expect(calls[0]!.init!.headers).toMatchObject({ secret_key: "sec-1" });
    // Khóa bí mật KHÔNG nằm trong thân request gửi tới Zalo.
    expect(sentBody.toString()).not.toContain("sec-1");

    // Zalo báo lỗi bằng HTTP 200 + error → thành 400 chuẩn OAuth để Auth.js dừng đăng nhập.
    reply = new Response(JSON.stringify({ error: -14003, error_name: "invalid_code", error_description: "Invalid authorized code" }), { status: 200 });
    const bad = await tokenFetch(ZALO_TOKEN_URL, { method: "POST", body: "code=X" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: "invalid_grant" });
    // Request khác đi thẳng.
    reply = new Response("{}", { status: 200 });
    await tokenFetch("https://example.com/other");
    expect(calls.at(-1)!.url).toBe("https://example.com/other");

    reply = new Response(JSON.stringify({ id: "8490123", name: " Minh Hoàng ", picture: { data: { url: "https://s120.zadn.vn/a.jpg" } }, error: 0 }), { status: 200 });
    const raw = await fetchZaloProfile({ accessToken: "AT", appSecret: "sec-1", fetchImpl });
    expect(calls.at(-1)!.url).toBe(ZALO_USERINFO_URL);
    expect(calls.at(-1)!.init!.headers).toMatchObject({ access_token: "AT", appsecret_proof: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(zaloProfile(raw)).toEqual({ id: "8490123", name: "Minh Hoàng", email: null, image: null });
    expect(() => zaloProfile({ error: -201, message: "Access token is invalid" })).toThrow();
    expect(() => zaloProfile({ name: "Không có id" })).toThrow();
  });

  it("Facebook: chỉ xin public_profile, hồ sơ không mang email / ảnh", () => {
    const o = facebookProviderOptions({ AUTH_FACEBOOK_ID: "f", AUTH_FACEBOOK_SECRET: "s" })!;
    expect(o.authorization).toEqual({ params: { scope: "public_profile" } });
    expect((o.userinfo as { url: string }).url).not.toContain("email");
    expect(facebookProfile({ id: "1001", name: "Lan Phương", email: "lan@example.com", picture: { data: { url: "https://x" } } } as never)).toEqual({
      id: "1001",
      name: "Lan Phương",
      email: null,
      image: null,
    });
  });

  it("tài khoản không email qua adapter: tạo được nhiều tài khoản, không lưu token, không tự liên kết theo email, đăng nhập lại đúng tài khoản", async () => {
    const adapter = createAuthAdapter(db);
    // Auth.js gọi createUser với đúng hồ sơ của provider (email null).
    const z1 = await adapter.createUser!({ id: "", email: null as unknown as string, emailVerified: null, name: "Minh Hoàng", image: null });
    const z2 = await adapter.createUser!({ id: "", email: null as unknown as string, emailVerified: null, name: "Minh Hoàng", image: null });
    const f1 = await adapter.createUser!({ id: "", email: undefined as unknown as string, emailVerified: null, name: null, image: null });
    expect([z1.email, z2.email, f1.email]).toEqual([null, null, null]);
    const rows = await db.user.findMany({ where: { id: { in: [z1.id, z2.id, f1.id] } }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.email)).toEqual([null, null, null]);
    expect(rows[0]!.handle).toBe("minh_hoang");
    expect(rows[1]!.handle).toMatch(/^minh_hoang_\d{4}$/);
    expect(rows[2]!.handle).toMatch(/^nguoidung/);
    expect(rows[2]!.displayName).toBe("Người dùng mới");

    await adapter.linkAccount!({ userId: z1.id, type: "oauth", provider: "zalo", providerAccountId: "8490123", access_token: "AT", refresh_token: "RT", expires_at: 123 });
    const acc = await db.authAccount.findFirstOrThrow({ where: { provider: "zalo" } });
    expect([acc.accessToken, acc.refreshToken, acc.expiresAt]).toEqual([null, null, null]);
    expect((await adapter.getUserByAccount!({ provider: "zalo", providerAccountId: "8490123" }))?.id).toBe(z1.id);
    expect(await adapter.getUserByAccount!({ provider: "facebook", providerAccountId: "8490123" })).toBeNull();
    // Không có email nào để khớp: tra theo email rỗng không bao giờ trả tài khoản không email.
    expect(await adapter.getUserByEmail!("")).toBeNull();
    expect(await adapter.getUserByEmail!(null as unknown as string)).toBeNull();

    const login = await startSession(db, { userId: z1.id, method: "zalo", isNewUser: true });
    expect(login?.user).toMatchObject({ handle: "minh_hoang", onboarded: false, ageBand: null });
    expect((await adapter.getSessionAndUser!(login!.sessionToken))?.user.id).toBe(z1.id);
    const ev = await db.event.findMany({ where: { name: "login_complete", userId: z1.id } });
    expect(ev.map((e) => e.props)).toEqual([{ method: "zalo", isNewUser: true }]);
    // Tài khoản không email dùng ứng dụng bình thường (me không có trường email).
    const me = await (await caller(login!.user)).me();
    expect(me).toMatchObject({ handle: "minh_hoang" });
    expect(JSON.stringify(me)).not.toContain("email");
  });

  it("Zalo qua lõi Auth.js thật (Zalo giả lập): URL xin quyền có app_id + PKCE, callback tạo tài khoản không email + phiên DB", async () => {
    const calls: { url: string; headers?: unknown; body?: string }[] = [];
    const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, headers: init?.headers, body: init?.body?.toString() });
      if (url.startsWith(ZALO_TOKEN_URL)) return new Response(JSON.stringify({ access_token: "AT", refresh_token: "RT", expires_in: "3600" }));
      if (url.startsWith("https://graph.zalo.me/")) return new Response(JSON.stringify({ id: "777000111", name: "Người Dùng Zalo", error: 0 }));
      throw new Error(`Không mong đợi request tới ${url}`);
    };
    const config: AuthConfig = {
      adapter: createAuthAdapter(db),
      providers: [zaloProvider({ AUTH_ZALO_ID: "app-1", AUTH_ZALO_SECRET: "sec-1" }, fetchImpl)!],
      secret: "x".repeat(40),
      trustHost: true,
      session: { strategy: "database" },
      basePath: "/api/auth",
      skipCSRFCheck,
      logger: { error: () => {}, warn: () => {}, debug: () => {} },
    };
    const start = await Auth(
      new Request("https://sv.test/api/auth/signin/zalo", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "callbackUrl=%2F",
      }),
      config,
    );
    const authz = new URL(start.headers.get("location")!);
    expect(authz.origin + authz.pathname).toBe("https://oauth.zaloapp.com/v4/permission");
    expect(authz.searchParams.get("app_id")).toBe("app-1");
    expect(authz.searchParams.get("redirect_uri")).toBe("https://sv.test/api/auth/callback/zalo");
    expect(authz.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(authz.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authz.searchParams.get("state")).toBeTruthy();
    expect(authz.toString()).not.toContain("sec-1");

    const cookie = start.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const cb = new URL("https://sv.test/api/auth/callback/zalo");
    cb.searchParams.set("code", "CODE1");
    cb.searchParams.set("state", authz.searchParams.get("state")!);
    const done = await Auth(new Request(cb, { headers: { cookie } }), config);
    expect(done.status).toBe(302);
    expect(done.headers.get("location")).toBe("https://sv.test/");
    expect(done.headers.getSetCookie().some((c) => c.includes("authjs.session-token="))).toBe(true);

    const token = calls.find((c) => c.url.startsWith(ZALO_TOKEN_URL))!;
    expect(token.headers).toMatchObject({ secret_key: "sec-1" });
    expect(Object.fromEntries(new URLSearchParams(token.body))).toMatchObject({ app_id: "app-1", code: "CODE1", grant_type: "authorization_code" });
    expect(new URLSearchParams(token.body).get("code_verifier")).toBeTruthy();

    const acc = await db.authAccount.findFirstOrThrow({ where: { provider: "zalo", providerAccountId: "777000111" }, include: { user: true } });
    expect(acc.user).toMatchObject({ email: null, emailVerified: null, displayName: "Người Dùng Zalo", avatarUrl: null, handle: "nguoi_dung_zalo" });
    expect([acc.accessToken, acc.refreshToken]).toEqual([null, null]);
    expect(await db.authSession.count({ where: { userId: acc.userId } })).toBe(1);

    // Đăng nhập lần hai: đúng tài khoản cũ, không tạo thêm người dùng.
    const again = await Auth(
      new Request("https://sv.test/api/auth/signin/zalo", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "callbackUrl=%2F" }),
      config,
    );
    const authz2 = new URL(again.headers.get("location")!);
    const cb2 = new URL("https://sv.test/api/auth/callback/zalo");
    cb2.searchParams.set("code", "CODE2");
    cb2.searchParams.set("state", authz2.searchParams.get("state")!);
    await Auth(new Request(cb2, { headers: { cookie: again.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") } }), config);
    expect(await db.authAccount.count({ where: { provider: "zalo" } })).toBe(1);
    expect(await db.authSession.count({ where: { userId: acc.userId } })).toBe(2);
  });
});
