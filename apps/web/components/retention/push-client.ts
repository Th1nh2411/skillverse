/**
 * Web push phía trình duyệt (D92): kiểm tra hỗ trợ, đăng ký / hủy đăng ký thiết bị này.
 * Hàm thuần theo trình duyệt, không đụng tRPC — component gọi `push.subscribe / unsubscribe` với kết quả ở đây.
 */
import { detectInAppBrowser, osOf } from "@/lib/inapp-browser";

export type PushSupport =
  /** Hỏi quyền được. */
  | "ok"
  /** iPhone / iPad chưa cài lên màn hình chính: push chỉ chạy trong PWA đã cài → hướng dẫn cài. */
  | "ios-install"
  /** Trình duyệt nhúng (Facebook, Zalo…): không bao giờ mời. */
  | "inapp"
  | "unsupported";

export function isStandalone(): boolean {
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS tự xưng là Mac nhưng có màn cảm ứng.
  return osOf(ua) === "ios" || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  if (detectInAppBrowser(navigator.userAgent)) return "inapp";
  if (isIos() && !isStandalone()) return "ios-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ok";
}

export function permission(): NotificationPermission | "unsupported" {
  try {
    return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
  } catch {
    return "unsupported";
  }
}

/** Khóa VAPID base64url → bytes cho `applicationServerKey`. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Service worker đã sẵn sàng (đăng ký nếu chưa có — bản dev không tự đăng ký). */
async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

export type SubscriptionPayload = { endpoint: string; keys: { p256dh: string; auth: string }; ua: string };
export type EnableResult = { status: "granted"; sub: SubscriptionPayload } | { status: "denied" } | { status: "error" };

/** Hỏi quyền của trình duyệt rồi đăng ký push. Chỉ gọi sau một thao tác của người dùng. */
export async function requestAndSubscribe(publicKey: string): Promise<EnableResult> {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return { status: "denied" };
    const reg = await registration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return { status: "error" };
    return {
      status: "granted",
      sub: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, ua: navigator.userAgent.slice(0, 200) },
    };
  } catch {
    return { status: "error" };
  }
}

/** Dấu "tab này đã thử nối lại đăng ký" — xóa khi đăng xuất để lần đăng nhập kế tiếp thử lại. */
export const RESUB_KEY = "sv.push.resub.v1";

/**
 * Đăng ký lại KHÔNG hỏi (D122): chỉ chạy khi quyền thông báo của trình duyệt đã là "granted" — ví dụ người dùng đăng xuất
 * (đăng ký của máy bị hủy) rồi đăng nhập lại. Không bao giờ gọi `Notification.requestPermission()`.
 */
export async function subscribeSilently(publicKey: string): Promise<SubscriptionPayload | null> {
  try {
    if (pushSupport() !== "ok" || permission() !== "granted") return null;
    const reg = await registration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return null;
    return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, ua: navigator.userAgent.slice(0, 200) };
  } catch {
    return null;
  }
}

/** Endpoint đang đăng ký trên máy này (null nếu chưa). */
export async function currentEndpoint(): Promise<string | null> {
  try {
    if (!("serviceWorker" in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration("/");
    return (await reg?.pushManager?.getSubscription())?.endpoint ?? null;
  } catch {
    return null;
  }
}

/** Hủy đăng ký trên máy này; trả endpoint vừa hủy để báo máy chủ (`push.unsubscribe`). */
export async function dropLocalSubscription(): Promise<string | null> {
  try {
    if (!("serviceWorker" in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return null;
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => undefined);
    return endpoint;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Lời mời mềm: chỉ sau một khoảnh khắc có giá trị, tối đa một lần mỗi 14 ngày nếu bị từ chối.
// ---------------------------------------------------------------------------

export type ValueMoment = "milestone" | "verified" | "tip_saved";
export const VALUE_MOMENT_EVENT = "sv:value-moment";
const SNOOZE_KEY = "sv.push.snooze.v1";
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

/** Gọi ở nơi người dùng vừa đạt một điều đáng nhớ (đánh dấu mốc, video được xác nhận, lưu mẹo đầu tiên). */
export function valueMoment(kind: ValueMoment): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(VALUE_MOMENT_EVENT, { detail: kind }));
}

export function promptSnoozed(now = Date.now()): boolean {
  try {
    const at = Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0);
    return Number.isFinite(at) && at > 0 && now - at < SNOOZE_MS;
  } catch {
    // Không đọc được localStorage: coi như đã hoãn, thà không mời còn hơn mời lặp mỗi lần.
    return true;
  }
}

export function snoozePrompt(now = Date.now()): void {
  try {
    window.localStorage.setItem(SNOOZE_KEY, String(now));
  } catch {
    // Bỏ qua.
  }
}
