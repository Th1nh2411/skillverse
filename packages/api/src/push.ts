/**
 * D92: gửi web push bằng thư viện `web-push` (VAPID, không qua dịch vụ trả phí). Chỉ chạy trên Node runtime
 * (thư viện dùng node:crypto + node:https) — route gọi tới đây phải đặt `export const runtime = "nodejs"`.
 * Tính năng TẮT khi thiếu một trong ba biến VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT: `push.publicKey`
 * trả `enabled: false`, không gì được gửi, hộp thư đi không được xếp thêm từ thông báo.
 */
import type { PrismaClient } from "@skillverse/db";
import {
  collectPushFromNotifications,
  flushPushOutbox,
  getReengagementDue,
  type PushFlushResult,
  type PushSender,
} from "@skillverse/domain";

export type VapidConfig = { publicKey: string; privateKey: string; subject: string };

/** Khóa VAPID từ biến môi trường; `null` khi chưa cấu hình đủ (tính năng tắt). */
export function vapidFromEnv(env: NodeJS.ProcessEnv = process.env): VapidConfig | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  // VAPID yêu cầu subject là mailto: hoặc https: — sai dạng thì máy chủ push từ chối mọi yêu cầu.
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

/** Sender thật: mỗi lần gửi là một yêu cầu HTTPS tới máy chủ push của trình duyệt. Không bao giờ ném lỗi. */
export function createWebPushSender(vapid: VapidConfig): PushSender {
  return async (target, payload, opts) => {
    try {
      const webpush = (await import("web-push")).default;
      await webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, payload, {
        TTL: opts.ttl,
        vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
        timeout: 8000,
      });
      return { ok: true };
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // 404 / 410: đăng ký đã hết hạn hoặc người dùng thu hồi quyền → xóa.
      return { ok: false, gone: status === 404 || status === 410, error: status ? `HTTP ${status}` : e instanceof Error ? e.message : String(e) };
    }
  };
}

const NOTHING: PushFlushResult = { sent: 0, skipped: 0, deferred: 0, retried: 0, failed: 0, removedDevices: 0 };

/**
 * Request tRPC này có đáng để xả push sau response không: chỉ POST (mutation), và bỏ qua lô chỉ gồm sự kiện analytics
 * (gọi rất thường xuyên, không bao giờ tạo thông báo).
 */
export function shouldFlushPushAfter(method: string, pathname: string): boolean {
  if (method !== "POST") return false;
  const procs = decodeURIComponent(pathname.split("/").pop() ?? "").split(",");
  return procs.some((p) => p !== "analytics.track");
}

let cached: { key: string; sender: PushSender } | undefined;

/** Sender theo biến môi trường hiện tại (tạo một lần mỗi instance); `null` khi tính năng tắt. */
export function getPushSender(env: NodeJS.ProcessEnv = process.env): PushSender | null {
  const vapid = vapidFromEnv(env);
  if (!vapid) return null;
  const key = `${vapid.publicKey}\n${vapid.subject}`;
  if (cached?.key !== key) cached = { key, sender: createWebPushSender(vapid) };
  return cached.sender;
}

/**
 * Xếp hàng push cho thông báo mới rồi gửi ngay các hàng đến hạn. Gọi SAU khi đã trả response (Next `after()`) cho các
 * request ghi dữ liệu, và trong cron làm lưới an toàn. Tính năng tắt → không chạm DB. Không ném lỗi ra ngoài.
 */
export async function flushPushNow(
  db: PrismaClient,
  opts: { sender?: PushSender | null; now?: Date; force?: boolean } = {},
): Promise<({ enabled: true; enqueued: number } & PushFlushResult) | { enabled: false }> {
  const sender = opts.sender === undefined ? getPushSender() : opts.sender;
  if (!sender) return { enabled: false };
  // Một truy vấn EXISTS trước: phần lớn request không tạo thông báo nào cần đẩy.
  if (!opts.force && !(await getReengagementDue(db, { now: opts.now })).push) return { enabled: true, enqueued: 0, ...NOTHING };
  const { enqueued } = await collectPushFromNotifications(db, { now: opts.now });
  const flushed = await flushPushOutbox(db, { send: sender, now: opts.now });
  return { enabled: true, enqueued, ...flushed };
}
