/**
 * D89–D94 — router + hạ tầng gửi: tùy chọn thông báo, token hủy nhận (hợp lệ / bị sửa), web push với sender giả,
 * cron gom + gửi email và push, sự kiện chỉ server được ghi, số liệu admin.
 */
import { TRPCError } from "@trpc/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setEmailSubscription, type OutgoingEmail, type PushSender } from "@skillverse/domain";
import { closeTestDb, fx, getTestDb, resetDb } from "@skillverse/domain/testing";
import {
  appBaseUrl,
  appRouter,
  createCallerFactory,
  createContext,
  createSessionFor,
  flushPushNow,
  getSessionUser,
  runCron,
  shouldFlushPushAfter,
  signUnsubscribeToken,
  unsubscribeUrl,
  vapidFromEnv,
  verifyUnsubscribeToken,
  type SessionUser,
} from "../src";
import { MemoryStorage } from "./helpers";

const db = getTestDb();
const storage = new MemoryStorage();
const createCaller = createCallerFactory(appRouter);

const pushed: { endpoint: string; payload: { title: string; body: string; url: string; tag: string } }[] = [];
const gone = new Set<string>();
const pushSender: PushSender = async (target, payload) => {
  if (gone.has(target.endpoint)) return { ok: false, gone: true, error: "HTTP 410" };
  pushed.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
  return { ok: true };
};
const caller = async (user: SessionUser | null, push: PushSender | null = pushSender) => createCaller(await createContext({ db, user, storage, push }));

let alice: SessionUser;
let bob: SessionUser;
let editor: SessionUser;
const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/alice-phone", keys: { p256dh: "B".repeat(87), auth: "c".repeat(22) }, ua: "Vitest" };

async function viewer(userId: string): Promise<SessionUser> {
  return (await getSessionUser(db, (await createSessionFor(db, userId)).sessionToken))!;
}
async function expectCode(p: Promise<unknown>, code: TRPCError["code"], reason?: string) {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    if (!(e instanceof TRPCError) || e.code !== code) return false;
    return reason === undefined || (e.cause as { reason?: string } | undefined)?.reason === reason;
  });
}

beforeAll(async () => {
  await resetDb(db);
  alice = await viewer((await fx.user(db, { handle: "alice" })).id);
  bob = await viewer((await fx.user(db, { handle: "bob" })).id);
  editor = await viewer((await fx.user(db, { handle: "bientap", isEditor: true })).id);
});

afterAll(async () => {
  await closeTestDb();
});

describe("user.notificationPrefs / updateNotificationPrefs", () => {
  it("cần đăng nhập; đọc mặc định; chỉ đổi trường được truyền; từ chối input rỗng / giờ sai", async () => {
    await expectCode((await caller(null)).user.notificationPrefs(), "UNAUTHORIZED");
    const a = await caller(alice);
    expect(await a.user.notificationPrefs()).toMatchObject({ emailActivity: true, emailDigest: true, pushEnabled: true, quietHours: null });
    expect(await a.user.updateNotificationPrefs({ emailDigest: false })).toMatchObject({ emailActivity: true, emailDigest: false });
    expect(await a.user.updateNotificationPrefs({ quietHours: { startHour: 23, endHour: 6 } })).toMatchObject({
      emailDigest: false,
      quietHours: { startHour: 23, endHour: 6 },
    });
    expect((await a.user.updateNotificationPrefs({ quietHours: null, emailDigest: true })).quietHours).toBeNull();
    await expectCode(a.user.updateNotificationPrefs({}), "BAD_REQUEST");
    await expectCode(a.user.updateNotificationPrefs({ quietHours: { startHour: 24, endHour: 6 } }), "BAD_REQUEST");
    // Tùy chọn của người khác không bị ảnh hưởng.
    expect((await (await caller(bob)).user.notificationPrefs()).emailDigest).toBe(true);
  });
});

describe("token hủy nhận email", () => {
  const secret = "test-only-secret";
  it("ký → xác minh đúng người + loại; mờ, không chứa id dạng đọc được", () => {
    for (const kind of ["activity", "digest"] as const) {
      const t = signUnsubscribeToken({ userId: alice.id, kind }, secret);
      expect(t).toMatch(/^[A-Za-z0-9_-]{40,60}$/);
      expect(t).not.toContain(alice.id);
      expect(t).not.toContain("alice");
      expect(verifyUnsubscribeToken(t, secret)).toEqual({ userId: alice.id, kind });
    }
    expect(signUnsubscribeToken({ userId: alice.id, kind: "activity" }, secret)).not.toBe(signUnsubscribeToken({ userId: alice.id, kind: "digest" }, secret));
  });

  it("sửa bất kỳ ký tự nào, đổi khóa, cắt ngắn, hoặc rác → null", () => {
    const t = signUnsubscribeToken({ userId: alice.id, kind: "activity" }, secret);
    for (let i = 0; i < t.length; i++) {
      const flipped = t.slice(0, i) + (t[i] === "A" ? "B" : "A") + t.slice(i + 1);
      if (flipped === t) continue;
      // Ký tự cuối của base64url có bit thừa: chỉ tính các biến thể thật sự đổi byte.
      if (Buffer.from(flipped, "base64url").equals(Buffer.from(t, "base64url"))) continue;
      expect(verifyUnsubscribeToken(flipped, secret)).toBeNull();
    }
    expect(verifyUnsubscribeToken(t, "khoa-khac")).toBeNull();
    expect(verifyUnsubscribeToken(t.slice(0, -4), secret)).toBeNull();
    expect(verifyUnsubscribeToken("", secret)).toBeNull();
    expect(verifyUnsubscribeToken("../../etc/passwd", secret)).toBeNull();
    expect(verifyUnsubscribeToken(t, undefined as unknown as string)).not.toBeNull(); // mặc định: AUTH_SECRET của môi trường test
    // Không thể đổi loại / người nhận mà giữ chữ ký: token của bob không dùng được cho alice.
    const forBob = signUnsubscribeToken({ userId: bob.id, kind: "activity" }, secret);
    expect(verifyUnsubscribeToken(forBob, secret)?.userId).toBe(bob.id);
    expect(() => signUnsubscribeToken({ userId: "khong-phai-uuid", kind: "activity" }, secret)).toThrow();
  });

  it("URL chỉ mang token; hủy nhận qua token đặt đúng cờ", async () => {
    const env = { NEXT_PUBLIC_APP_URL: "https://skillverse.test/", AUTH_SECRET: secret } as unknown as NodeJS.ProcessEnv;
    expect(appBaseUrl(env)).toBe("https://skillverse.test");
    const url = new URL(unsubscribeUrl(bob.id, "digest", env));
    expect(url.origin + url.pathname).toBe("https://skillverse.test/api/email/unsubscribe");
    expect([...url.searchParams.keys()]).toEqual(["t"]);
    const v = verifyUnsubscribeToken(url.searchParams.get("t")!, secret)!;
    await setEmailSubscription(db, { userId: v.userId, kind: v.kind, subscribed: false, method: "one_click" });
    expect(await (await caller(bob)).user.notificationPrefs()).toMatchObject({ emailDigest: false, emailActivity: true });
  });
});

describe("push router", () => {
  it("publicKey công khai: tắt khi thiếu biến VAPID, bật khi đủ (subject phải là mailto: / https:)", async () => {
    const guest = await caller(null);
    const saved = { ...process.env };
    try {
      delete process.env.VAPID_PUBLIC_KEY;
      delete process.env.VAPID_PRIVATE_KEY;
      delete process.env.VAPID_SUBJECT;
      expect(await guest.push.publicKey()).toEqual({ enabled: false, publicKey: null });
      process.env.VAPID_PUBLIC_KEY = "BPublicKeyForTests";
      process.env.VAPID_PRIVATE_KEY = "private";
      expect(await guest.push.publicKey()).toEqual({ enabled: false, publicKey: null });
      process.env.VAPID_SUBJECT = "admin@example.com";
      expect(vapidFromEnv()).toBeNull();
      process.env.VAPID_SUBJECT = "mailto:admin@example.com";
      expect(await guest.push.publicKey()).toEqual({ enabled: true, publicKey: "BPublicKeyForTests" });
    } finally {
      process.env = saved;
    }
  });

  it("subscribe / test / unsubscribe với sender giả; máy chủ chưa bật push → PRECONDITION_FAILED", async () => {
    await expectCode((await caller(null)).push.subscribe(SUB), "UNAUTHORIZED");
    await expectCode((await caller(alice, null)).push.subscribe(SUB), "PRECONDITION_FAILED");
    await expectCode((await caller(alice, null)).push.test(), "PRECONDITION_FAILED");
    const a = await caller(alice);
    await expectCode(a.push.subscribe({ ...SUB, endpoint: "https://attacker.example/hook" }), "BAD_REQUEST");
    await expectCode(a.push.subscribe({ ...SUB, endpoint: "http://fcm.googleapis.com/x" }), "BAD_REQUEST");
    await expectCode(a.push.subscribe({ ...SUB, keys: { p256dh: "có dấu", auth: "x" } }), "BAD_REQUEST");
    expect(await a.push.subscribe(SUB)).toEqual({ ok: true, devices: 1 });
    expect(await a.push.subscribe(SUB)).toEqual({ ok: true, devices: 1 });
    expect(await a.push.test()).toEqual({ devices: 1, sent: 1, removedDevices: 0 });
    expect(pushed.at(-1)).toMatchObject({ endpoint: SUB.endpoint, payload: { tag: "test", url: "/notifications?src=push" } });
    // Người khác không xóa được đăng ký của alice.
    expect(await (await caller(bob)).push.unsubscribe({ endpoint: SUB.endpoint })).toEqual({ removed: 0 });
    expect(await a.push.unsubscribe({ endpoint: SUB.endpoint })).toEqual({ removed: 1 });
    expect(await a.push.test()).toMatchObject({ devices: 0, sent: 0 });
  });

  it("máy chủ push báo 410 khi gửi thử → đăng ký bị xóa", async () => {
    const a = await caller(alice);
    await a.push.subscribe(SUB);
    gone.add(SUB.endpoint);
    expect(await a.push.test()).toEqual({ devices: 1, sent: 0, removedDevices: 1 });
    gone.clear();
    expect(await db.pushSubscription.count({ where: { userId: alice.id } })).toBe(0);
  });
});

describe("gửi sau response + cron", () => {
  it("shouldFlushPushAfter: chỉ mutation, bỏ lô chỉ có analytics", () => {
    expect(shouldFlushPushAfter("GET", "/api/trpc/home.feed")).toBe(false);
    expect(shouldFlushPushAfter("POST", "/api/trpc/analytics.track")).toBe(false);
    expect(shouldFlushPushAfter("POST", "/api/trpc/analytics.track,analytics.track")).toBe(false);
    expect(shouldFlushPushAfter("POST", "/api/trpc/post.react")).toBe(true);
    expect(shouldFlushPushAfter("POST", "/api/trpc/analytics.track%2Cpost.react")).toBe(true);
  });

  it("flushPushNow: tắt khi không có sender; có sender → đẩy thông báo vừa tạo, không gửi hai lần", async () => {
    const a = await caller(alice);
    await a.push.subscribe(SUB);
    // 10:00 giờ Việt Nam — ngoài giờ yên lặng.
    const now = new Date("2026-12-02T03:00:00Z");
    await db.notification.create({ data: { userId: alice.id, kind: "message", refType: "thread", refId: null, createdAt: now } });
    expect(await flushPushNow(db, { sender: null, now })).toEqual({ enabled: false });
    const before = pushed.length;
    expect(await flushPushNow(db, { sender: pushSender, now })).toMatchObject({ enabled: true, enqueued: 1, sent: 1 });
    expect(pushed.slice(before).map((p) => p.payload.title)).toEqual(["Tin nhắn mới"]);
    expect(await flushPushNow(db, { sender: pushSender, now })).toMatchObject({ enabled: true, enqueued: 0, sent: 0 });
    expect(pushed).toHaveLength(before + 1);
  });

  it("runCron: emailOutbox gom + gửi một email gộp, pushOutbox gửi phần còn lại; không có sender email → disabled", async () => {
    const now = new Date();
    await db.notification.createMany({
      data: [
        { userId: bob.id, kind: "post_comment", createdAt: new Date(now.getTime() - 3_600_000) },
        { userId: bob.id, kind: "proof_expired", createdAt: new Date(now.getTime() - 3_600_000) },
      ],
    });
    const noSender = await runCron(db, { due: null, storage, push: null });
    expect(noSender.emailOutbox).toEqual({ ok: true, result: { disabled: true } });
    expect(noSender.pushOutbox).toEqual({ ok: true, result: { enabled: false } });

    const mails: OutgoingEmail[] = [];
    const report = await runCron(db, { storage, push: pushSender, email: { send: async (m) => void mails.push(m) } });
    expect(report.emailOutbox).toMatchObject({ ok: true, result: { activity: { queued: 1 }, drain: { sent: 1 } } });
    expect(report.pushOutbox?.ok).toBe(true);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe("Bạn có 2 điều mới trên SkillVerse");
    const unsub = /<(.+)>/.exec(mails[0]!.headers["List-Unsubscribe"]!)![1]!;
    expect(verifyUnsubscribeToken(new URL(unsub).searchParams.get("t")!)).toEqual({ userId: bob.id, kind: "activity" });
    expect(mails[0]!.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    // Lượt cron kế tiếp: không còn gì để gửi → tác vụ được bỏ qua từ câu hỏi "có việc không?".
    const again = await runCron(db, { storage, push: pushSender, email: { send: async (m) => void mails.push(m) } });
    expect(again.emailOutbox).toEqual({ ok: true, skipped: true });
    expect(mails).toHaveLength(1);
  });
});

describe("analytics", () => {
  it("client gửi được push_prompt_shown / push_granted / push_denied nhưng KHÔNG giả được sự kiện của server", async () => {
    const guest = await caller(null);
    const anonId = "anon_0123456789abcdef";
    for (const name of ["push_prompt_shown", "push_granted", "push_denied"] as const) {
      expect(await guest.analytics.track({ name, anonId })).toEqual({ ok: true });
    }
    for (const name of ["email_sent", "email_unsubscribe", "push_sent", "reaction_received"] as const) {
      await expectCode(guest.analytics.track({ name, anonId }), "BAD_REQUEST");
    }
  });

  it("admin.metrics có số email đã gửi / hủy nhận và push đã gửi theo tuần", async () => {
    const m = await (await caller(editor)).admin.metrics({ weeks: 26 });
    const w = m.weeks.at(-1)!;
    expect(w.delivery.emailSent).toMatchObject({ activity: 1, digest: 0, total: 1 });
    expect(w.delivery.emailUnsubscribes.total).toBeGreaterThanOrEqual(1);
    // Lần đẩy ở test trên dùng mốc thời gian cố định (2026-12-02) → nằm ở một tuần trước đó.
    expect(m.weeks.reduce((n, x) => n + x.delivery.pushSent, 0)).toBe(1);
    expect(w.firstWeekReaction).toEqual({ count: 0, rate: 0 });
    await expectCode((await caller(alice)).admin.metrics({ weeks: 1 }), "FORBIDDEN");
  });
});
