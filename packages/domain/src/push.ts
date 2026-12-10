/**
 * D92: web push. Thiết bị đăng ký ở `push_subscriptions`; mọi lần đẩy đi qua hộp thư đi `push_outbox`
 * (không bao giờ gửi trong request gốc). Nguồn sự kiện là bảng `notifications`: `collectPushFromNotifications`
 * xếp hàng cho thông báo mới thuộc `push_rules.kinds`; module khác (vd. nhắc chuỗi tuần) gọi thẳng `enqueuePush`.
 * `flushPushOutbox` gửi qua một `PushSender` được truyền vào (tầng api dùng thư viện web-push; test dùng bản giả).
 *
 * "Giữ kênh sạch": một thông báo = tối đa một lần đẩy (thông báo gộp không đẩy lại khi có thêm lượt thích),
 * cùng `tag` đang chờ thì chỉ gửi bản mới nhất, trần `max_per_day` mỗi người, giờ yên lặng thì dời sang sáng,
 * đã đọc trong ứng dụng thì thôi không đẩy.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@skillverse/db";
import { recordEvent } from "./analytics";
import { getConfig } from "./config";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { inQuietHours, loadPushPrefs, nextAllowedTime, parseQuietHours, type QuietHours } from "./notifyPrefs";
import { hitRateLimit, rateLimitKey } from "./rateLimit";

export type PushRules = {
  /** Loại thông báo (notifications.kind) được đẩy. */
  kinds: string[];
  quiet_hours: QuietHours;
  /** Trần số lần đẩy mỗi người trong 24 giờ. */
  max_per_day: number;
  max_devices: number;
  send_batch: number;
  max_attempts: number;
  retry_minutes: number;
  /** Chỉ xếp hàng cho thông báo tạo trong khoảng này (đủ rộng để bù lượt cron bị lỡ). */
  scan_minutes: number;
  /** Quá hạn này mà chưa gửi được thì bỏ (tin cũ không còn giá trị). */
  expire_hours: number;
  ttl_seconds: number;
  test_per_hour: number;
  /** Máy chủ push được phép (khớp đúng tên hoặc hậu tố bắt đầu bằng dấu chấm) — chặn endpoint tùy ý (SSRF). */
  endpoint_hosts: string[];
};

export function getPushRules(db: Db): Promise<PushRules> {
  return getConfig<PushRules>(db, "push_rules");
}

/** Nội dung một lần đẩy. Ngắn, không chứa dữ liệu cá nhân ngoài chính câu thông báo. */
export type PushMessage = {
  title: string;
  body: string;
  /** Đường dẫn cùng origin (bắt đầu bằng "/"). */
  url: string;
  /** Thông báo cùng tag thay thế nhau trên thiết bị và được gộp trong hộp thư đi. */
  tag: string;
};

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushSendResult = { ok: true } | { ok: false; gone: boolean; error: string };
/** Gửi một payload tới một thiết bị. `gone` = máy chủ push trả 404 / 410 → xóa đăng ký. Không được ném lỗi. */
export type PushSender = (target: PushTarget, payload: string, opts: { ttl: number }) => Promise<PushSendResult>;

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const MAX_TITLE = 60;
const MAX_BODY = 160;

// ---------------------------------------------------------------------------
// Đăng ký thiết bị
// ---------------------------------------------------------------------------

function hostAllowed(host: string, allowed: string[]): boolean {
  const h = host.toLowerCase();
  return allowed.some((a) => (a.startsWith(".") ? h.endsWith(a) : h === a));
}

/**
 * push.subscribe — lưu (hoặc làm mới) đăng ký của trình duyệt hiện tại. Endpoint phải là https và thuộc một máy chủ
 * push đã biết. Cùng endpoint đăng ký lại → chuyển về người đang đăng nhập (đổi tài khoản trên cùng máy). Giữ tối đa
 * `max_devices` thiết bị mới nhất mỗi người.
 */
export async function subscribePush(
  db: Db,
  p: { userId: string; endpoint: string; p256dh: string; auth: string; ua?: string | null; now?: Date },
): Promise<{ ok: true; devices: number }> {
  const now = p.now ?? new Date();
  const rules = await getPushRules(db);
  let url: URL;
  try {
    url = new URL(p.endpoint);
  } catch {
    throw new DomainError("BAD_REQUEST", "Đăng ký thông báo không hợp lệ.");
  }
  if (url.protocol !== "https:" || url.username || url.password || !hostAllowed(url.hostname, rules.endpoint_hosts)) {
    throw new DomainError("BAD_REQUEST", "Trình duyệt này chưa được hỗ trợ nhận thông báo.");
  }
  const ua = p.ua ? p.ua.slice(0, 200) : null;
  await db.pushSubscription.upsert({
    where: { endpoint: p.endpoint },
    update: { userId: p.userId, p256dh: p.p256dh, auth: p.auth, ua, failedAt: null },
    create: { userId: p.userId, endpoint: p.endpoint, p256dh: p.p256dh, auth: p.auth, ua, createdAt: now },
  });
  const mine = await db.pushSubscription.findMany({
    where: { userId: p.userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, endpoint: true },
  });
  const extra = mine.filter((s) => s.endpoint !== p.endpoint).slice(Math.max(0, rules.max_devices - 1));
  if (extra.length) await db.pushSubscription.deleteMany({ where: { id: { in: extra.map((s) => s.id) } } });
  return { ok: true, devices: mine.length - extra.length };
}

/** push.unsubscribe — xóa đăng ký của chính mình theo endpoint (idempotent). */
export async function unsubscribePush(db: Db, p: { userId: string; endpoint: string }): Promise<{ removed: number }> {
  const r = await db.pushSubscription.deleteMany({ where: { userId: p.userId, endpoint: p.endpoint } });
  return { removed: r.count };
}

// ---------------------------------------------------------------------------
// Xếp hàng
// ---------------------------------------------------------------------------

function cleanMessage(m: PushMessage): PushMessage {
  const url = m.url.startsWith("/") && !m.url.startsWith("//") ? m.url.slice(0, 300) : "/";
  return { title: m.title.slice(0, MAX_TITLE), body: m.body.slice(0, MAX_BODY), url, tag: m.tag.slice(0, 80) };
}

/**
 * Xếp một lần đẩy cho một người (dùng cho các nhắc nhở không đi qua bảng notifications, vd. nhắc chuỗi tuần).
 * Không gửi ngay: hộp thư đi được xả sau response và trong cron. Tôn trọng tùy chọn `pushEnabled` và giờ yên lặng
 * (dời tới lúc hết giờ yên lặng). `dedupeKey` (vd. `streak:<userId>:<tuần>`) giúp gọi lại không đẩy trùng.
 * Trả `enqueued = false` khi người nhận không có thiết bị, đã tắt push, hoặc khóa đã tồn tại.
 */
export async function enqueuePush(
  db: Db,
  userId: string,
  message: PushMessage,
  opts: { dedupeKey?: string; kind?: string; now?: Date } = {},
): Promise<{ enqueued: boolean }> {
  const now = opts.now ?? new Date();
  const devices = await db.pushSubscription.count({ where: { userId, failedAt: null } });
  if (devices === 0) return { enqueued: false };
  const rules = await getPushRules(db);
  const prefs = (await loadPushPrefs(db, [userId], rules.quiet_hours)).get(userId)!;
  if (!prefs.pushEnabled) return { enqueued: false };
  const msg = cleanMessage(message);
  const r = await db.pushOutbox.createMany({
    data: [
      {
        userId,
        dedupeKey: opts.dedupeKey ?? `m:${randomUUID()}`,
        kind: opts.kind ?? "custom",
        tag: msg.tag,
        payload: msg as Prisma.InputJsonValue,
        sendAfter: nextAllowedTime(now, prefs.quiet),
        createdAt: now,
      },
    ],
    skipDuplicates: true,
  });
  return { enqueued: r.count > 0 };
}

type Ref = { kind: string; refType: string | null; refId: string | null };

/** Câu đẩy theo loại thông báo. Chung chung có chủ ý: màn hình khóa không lộ tên ai, nội dung gì. */
export function pushMessageFor(n: Ref): PushMessage {
  const tag = `${n.kind}:${n.refId ?? "-"}`;
  const withSrc = (path: string) => `${path}${path.includes("?") ? "&" : "?"}src=push`;
  const inbox = withSrc("/notifications");
  const proof = n.refType === "proof" && n.refId ? withSrc(`/proofs/${n.refId}`) : inbox;
  switch (n.kind) {
    case "proof_passed":
      return { title: "Xong mốc rồi!", body: "Video của bạn đã được duyệt. Vào xem thành tích nhé.", url: n.refId ? withSrc(`/level-up/${n.refId}`) : inbox, tag };
    case "proof_failed":
      return { title: "Video chưa qua mốc", body: "Có góp ý để bạn thử lại. Xem rồi quay lại nhé.", url: proof, tag };
    case "proof_expired":
      return { title: "Chưa kịp duyệt video", body: "Mốc vẫn được giữ là Tự đánh dấu. Bạn có thể gửi lại bất cứ lúc nào.", url: proof, tag };
    case "tip_saved":
      return { title: "Mẹo của bạn được lưu", body: "Có người vừa lưu mẹo bạn chia sẻ.", url: inbox, tag };
    case "tip_liked":
      return { title: "Mẹo của bạn được thích", body: "Có người vừa thích mẹo bạn chia sẻ.", url: inbox, tag };
    case "post_reaction":
      return { title: "Bạn vừa được cổ vũ", body: "Có người cổ vũ bài của bạn.", url: inbox, tag };
    case "post_comment":
      return { title: "Bình luận mới", body: "Có người bình luận bài của bạn.", url: inbox, tag };
    case "proposal_comment":
      return { title: "Bình luận mới", body: "Có bình luận trên đề xuất của bạn.", url: n.refId ? withSrc(`/proposals/${n.refId}`) : inbox, tag };
    case "message":
      return { title: "Tin nhắn mới", body: "Bạn có tin nhắn mới trên SkillVerse.", url: n.refId ? withSrc(`/messages/${n.refId}`) : inbox, tag };
    default:
      return { title: "SkillVerse", body: "Bạn có thông báo mới.", url: inbox, tag };
  }
}

/**
 * Xếp hàng đẩy cho thông báo mới (chưa đọc, thuộc `push_rules.kinds`, tạo trong `scan_minutes` gần đây) của người có
 * thiết bị và chưa tắt push. Khóa `n:<notification id>` → mỗi thông báo chỉ được đẩy một lần, kể cả khi thông báo
 * gộp được làm mới thời điểm. Chạy lại bao nhiêu lần cũng cho cùng kết quả.
 */
export async function collectPushFromNotifications(db: Db, p: { now?: Date } = {}): Promise<{ enqueued: number }> {
  const now = p.now ?? new Date();
  const rules = await getPushRules(db);
  if (rules.kinds.length === 0) return { enqueued: 0 };
  const since = new Date(now.getTime() - rules.scan_minutes * MIN_MS);
  const rows = await db.$queryRaw<{ id: string; user_id: string; kind: string; ref_type: string | null; ref_id: string | null }[]>`
    SELECT n.id, n.user_id, n.kind, n.ref_type, n.ref_id
    FROM notifications n
    WHERE n.created_at >= ${since} AND n.created_at <= ${now} AND n.read_at IS NULL
      AND n.kind = ANY(${rules.kinds}::text[])
      AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = n.user_id AND s.failed_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM notification_prefs np WHERE np.user_id = n.user_id AND np.push_enabled = false)
      AND NOT EXISTS (SELECT 1 FROM push_outbox o WHERE o.dedupe_key = 'n:' || n.id::text)
    ORDER BY n.created_at ASC
    LIMIT 500`;
  if (rows.length === 0) return { enqueued: 0 };
  const prefs = await loadPushPrefs(db, [...new Set(rows.map((r) => r.user_id))], rules.quiet_hours);
  const r = await db.pushOutbox.createMany({
    data: rows.map((n) => {
      const msg = pushMessageFor({ kind: n.kind, refType: n.ref_type, refId: n.ref_id });
      return {
        userId: n.user_id,
        dedupeKey: `n:${n.id}`,
        kind: n.kind,
        tag: msg.tag,
        payload: msg as Prisma.InputJsonValue,
        notificationId: n.id,
        sendAfter: nextAllowedTime(now, prefs.get(n.user_id)!.quiet),
        createdAt: now,
      };
    }),
    skipDuplicates: true,
  });
  return { enqueued: r.count };
}

// ---------------------------------------------------------------------------
// Gửi
// ---------------------------------------------------------------------------

export type PushFlushResult = { sent: number; skipped: number; deferred: number; retried: number; failed: number; removedDevices: number };

type OutboxRow = {
  id: string;
  user_id: string;
  kind: string;
  tag: string;
  payload: unknown;
  notification_id: string | null;
  attempts: number;
  created_at: Date;
};

/** Gửi payload tới mọi thiết bị còn sống của một người; xóa thiết bị đã bị máy chủ push báo 404 / 410. */
async function deliver(
  db: Db,
  send: PushSender,
  userId: string,
  payload: string,
  ttl: number,
  now: Date,
): Promise<{ devices: number; ok: number; gone: number; lastError: string | null }> {
  const subs = await db.pushSubscription.findMany({ where: { userId, failedAt: null } });
  let ok = 0;
  let gone = 0;
  let lastError: string | null = null;
  for (const s of subs) {
    let res: PushSendResult;
    try {
      res = await send({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, payload, { ttl });
    } catch (e) {
      res = { ok: false, gone: false, error: e instanceof Error ? e.message : String(e) };
    }
    if (res.ok) {
      ok += 1;
      await db.pushSubscription.updateMany({ where: { id: s.id }, data: { lastOkAt: now } });
    } else if (res.gone) {
      gone += 1;
      await db.pushSubscription.deleteMany({ where: { id: s.id } });
    } else {
      lastError = res.error.slice(0, 300);
    }
  }
  return { devices: subs.length, ok, gone, lastError };
}

/**
 * Xả hộp thư đi push: nhận tối đa `send_batch` hàng đến hạn (giữ chỗ bằng cách dời `send_after` — hai lượt chạy song
 * song không gửi trùng; lượt chết giữa chừng thì hàng tự quay lại sau `retry_minutes`). Mỗi hàng: bỏ nếu đã cũ, đã đọc
 * trong ứng dụng, người nhận tắt push, hết thiết bị, hoặc vượt trần ngày; dời nếu đang giờ yên lặng; cùng người + tag
 * thì chỉ gửi bản mới nhất. Lỗi tạm thời → thử lại tối đa `max_attempts` lần.
 */
export async function flushPushOutbox(db: Db, p: { send: PushSender; now?: Date; limit?: number }): Promise<PushFlushResult> {
  const now = p.now ?? new Date();
  const rules = await getPushRules(db);
  const res: PushFlushResult = { sent: 0, skipped: 0, deferred: 0, retried: 0, failed: 0, removedDevices: 0 };
  const lease = new Date(now.getTime() + rules.retry_minutes * MIN_MS);
  const rows = await db.$queryRaw<OutboxRow[]>`
    UPDATE push_outbox SET attempts = attempts + 1, send_after = ${lease}
    WHERE id IN (
      SELECT id FROM push_outbox WHERE status = 'pending' AND send_after <= ${now}
      ORDER BY send_after ASC LIMIT ${Math.max(1, p.limit ?? rules.send_batch)} FOR UPDATE SKIP LOCKED
    )
    RETURNING id, user_id, kind, tag, payload, notification_id, attempts, created_at`;
  if (rows.length === 0) return res;

  const finish = (id: string, status: "sent" | "skipped" | "failed", error: string | null) =>
    db.pushOutbox.updateMany({ where: { id }, data: { status, error, ...(status === "sent" ? { sentAt: now } : {}) } });

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const prefs = await loadPushPrefs(db, userIds, parseQuietHours(rules.quiet_hours) ?? { start_hour: 0, end_hour: 0 });
  const dayAgo = new Date(now.getTime() - 24 * HOUR_MS);
  const sentRows = await db.pushOutbox.groupBy({
    by: ["userId"],
    where: { userId: { in: userIds }, status: "sent", sentAt: { gt: dayAgo } },
    _count: { _all: true },
  });
  const sentToday = new Map(sentRows.map((r) => [r.userId, r._count._all]));
  const noteIds = rows.map((r) => r.notification_id).filter((x): x is string => x !== null);
  const readNotes = new Set(
    noteIds.length
      ? (await db.notification.findMany({ where: { id: { in: noteIds }, readAt: { not: null } }, select: { id: true } })).map((n) => n.id)
      : [],
  );
  // Cùng người + tag: chỉ giữ hàng mới nhất của lô.
  const newest = new Map<string, OutboxRow>();
  for (const r of rows) {
    const k = `${r.user_id}\n${r.tag}`;
    const cur = newest.get(k);
    if (!cur || r.created_at.getTime() >= cur.created_at.getTime()) newest.set(k, r);
  }

  for (const r of rows) {
    const pref = prefs.get(r.user_id)!;
    const skip = async (reason: string) => {
      await finish(r.id, "skipped", reason);
      res.skipped += 1;
    };
    if (newest.get(`${r.user_id}\n${r.tag}`) !== r) await skip("coalesced");
    else if (r.created_at.getTime() < now.getTime() - rules.expire_hours * HOUR_MS) await skip("stale");
    else if (!pref.pushEnabled) await skip("push_disabled");
    else if (r.notification_id && readNotes.has(r.notification_id)) await skip("already_read");
    else if (inQuietHours(now, pref.quiet)) {
      // Giờ yên lặng đổi sau khi xếp hàng: dời tiếp, không tính là một lần thử.
      await db.pushOutbox.updateMany({ where: { id: r.id }, data: { sendAfter: nextAllowedTime(now, pref.quiet), attempts: { decrement: 1 } } });
      res.deferred += 1;
    } else if ((sentToday.get(r.user_id) ?? 0) >= rules.max_per_day) await skip("capped");
    else {
      const d = await deliver(db, p.send, r.user_id, JSON.stringify(r.payload), rules.ttl_seconds, now);
      res.removedDevices += d.gone;
      if (d.ok > 0) {
        await finish(r.id, "sent", null);
        await recordEvent(db, { name: "push_sent", userId: r.user_id, props: { kind: r.kind, devices: d.ok }, now });
        sentToday.set(r.user_id, (sentToday.get(r.user_id) ?? 0) + 1);
        res.sent += 1;
      } else if (d.devices === d.gone) {
        await skip("no_subscription");
      } else if (r.attempts >= rules.max_attempts) {
        await finish(r.id, "failed", d.lastError);
        res.failed += 1;
      } else {
        await db.pushOutbox.updateMany({ where: { id: r.id }, data: { error: d.lastError } });
        res.retried += 1;
      }
    }
  }
  return res;
}

/**
 * push.test — gửi ngay một thông báo thử tới thiết bị của chính mình (bỏ qua giờ yên lặng vì chính người dùng bấm).
 * Giới hạn `push_rules.test_per_hour` lần mỗi giờ.
 */
export async function sendTestPush(
  db: Db,
  p: { userId: string; send: PushSender; now?: Date },
): Promise<{ devices: number; sent: number; removedDevices: number }> {
  const now = p.now ?? new Date();
  const rules = await getPushRules(db);
  const rl = await hitRateLimit(db, { key: rateLimitKey("push_test", p.userId), limit: rules.test_per_hour, windowSeconds: 3600, now });
  if (!rl.allowed) throw new DomainError("TOO_MANY_REQUESTS", "Bạn thử hơi nhiều lần, chờ một lúc rồi thử lại nhé.", "RATE_LIMITED");
  const msg: PushMessage = {
    title: "SkillVerse",
    body: "Thông báo đã sẵn sàng. Có gì mới chúng mình sẽ báo bạn ở đây.",
    url: "/notifications?src=push",
    tag: "test",
  };
  const d = await deliver(db, p.send, p.userId, JSON.stringify(msg), 300, now);
  return { devices: d.devices, sent: d.ok, removedDevices: d.gone };
}

/** Có hàng push đến hạn không (một truy vấn trên index — cron dùng để bỏ qua khi không có việc). */
export async function pushOutboxDue(db: Db, p: { now?: Date } = {}): Promise<boolean> {
  const now = p.now ?? new Date();
  const rows = await db.$queryRaw<{ due: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM push_outbox WHERE status = 'pending' AND send_after <= ${now}) AS due`;
  return rows[0]?.due ?? false;
}
