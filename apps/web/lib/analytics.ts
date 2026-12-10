"use client";
/**
 * Đo lường phễu tối thiểu. Gửi rồi quên: không chờ, không ném lỗi, không chặn giao diện.
 * - `anonId`: mã ngẫu nhiên lưu localStorage (try/catch); không lưu được thì dùng mã của phiên.
 * - KHÔNG gửi dữ liệu cá nhân: chỉ tên sự kiện + vài thuộc tính ngắn (slug kỹ năng, phương thức, tên ứng dụng nhúng).
 * - Dùng `sendBeacon` để sự kiện không mất khi trang đang chuyển hướng (đăng nhập, thoát webview);
 *   không có thì `fetch(..., { keepalive: true })`.
 */
export type AnalyticsEvent =
  | "guest_landing"
  | "skill_view"
  | "guest_tick"
  | "signup_wall_shown"
  | "login_start"
  | "login_complete"
  | "onboarding_complete"
  | "milestone_check"
  | "proof_submit"
  | "save"
  | "share"
  | "tip_view"
  | "inapp_browser_detected"
  | "inapp_escape_click"
  | "install_prompt"
  // Vòng quay lại (D94, D99): lời mời bật thông báo và lượt xem thẻ tổng kết công khai. Các sự kiện practice_checkin,
  // recap_view (của chính chủ), recap_share do máy chủ ghi — client KHÔNG gửi lại.
  | "push_prompt_shown"
  | "push_granted"
  | "push_denied"
  | "recap_view"
  // Lớp trò chơi (D106): lượt xem thẻ nhân vật do client gửi; companion_choose do máy chủ ghi.
  | "character_view";

type Props = Record<string, string | number | boolean>;

const ANON_KEY = "sv.anon.v1";
const ENDPOINT = "/api/trpc/analytics.track";
let sessionAnon: string | null = null;

function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function anonId(): string {
  if (sessionAnon) return sessionAnon;
  try {
    const saved = window.localStorage.getItem(ANON_KEY);
    if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved)) return (sessionAnon = saved);
    const id = newId();
    window.localStorage.setItem(ANON_KEY, id);
    return (sessionAnon = id);
  } catch {
    return (sessionAnon = newId());
  }
}

/** Giữ thuộc tính gọn: tối đa 8 khóa, chuỗi cắt 64 ký tự. */
function clean(props?: Props): Props | undefined {
  if (!props) return undefined;
  const out: Props = {};
  for (const [k, v] of Object.entries(props).slice(0, 8)) out[k] = typeof v === "string" ? v.slice(0, 64) : v;
  return out;
}

export function track(name: AnalyticsEvent, props?: Props): void {
  if (typeof window === "undefined") return;
  try {
    // tRPC + superjson: thân POST của một mutation đơn là { json: input }.
    const body = JSON.stringify({ json: { name, anonId: anonId(), props: clean(props) } });
    if (typeof navigator.sendBeacon === "function") {
      if (navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "application/json" }))) return;
    }
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => undefined);
  } catch {
    // Đo lường không bao giờ được làm hỏng thao tác của người dùng.
  }
}

/** Gửi một sự kiện tối đa một lần mỗi phiên trình duyệt (vd. guest_landing, inapp_browser_detected). */
export function trackOnce(name: AnalyticsEvent, props?: Props, scope = ""): void {
  if (typeof window === "undefined") return;
  const key = `sv.ev.${name}${scope ? `.${scope}` : ""}`;
  try {
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Không có sessionStorage: chấp nhận gửi lặp.
  }
  track(name, props);
}

/**
 * Ghi nhận bắt đầu đăng nhập theo phương thức. `login_complete` do máy chủ tự ghi khi tạo phiên
 * (email, email_code, google, one_tap) nên phía trình duyệt không gửi lại.
 *
 * MỘT lần đăng nhập = MỘT `login_start`:
 * - Google / One Tap / dev: gửi khi người dùng bấm.
 * - Email: gửi một lần lúc bấm "Gửi mã" (`markEmailLoginStart`). Nhập mã (kể cả nhập sai rồi nhập lại) KHÔNG gửi thêm,
 *   vì đó vẫn là cùng một lần thử. Phương thức ghi theo lối người dùng sẽ thấy tiếp theo: màn nhập mã → `email_code`;
 *   không lưu được email vào sessionStorage (chỉ còn cách bấm link) → `email`.
 */
export type LoginMethod = "google" | "one_tap" | "email" | "email_code" | "facebook" | "zalo" | "dev";

export function markLoginStart(method: LoginMethod): void {
  track("login_start", { method });
}

/** Bắt đầu đăng nhập bằng email. `codeStep` = màn nhập mã 6 số sẽ hiện ngay sau đó (đã lưu được email cho tab này). */
export function markEmailLoginStart(codeStep: boolean): void {
  markLoginStart(codeStep ? "email_code" : "email");
}
