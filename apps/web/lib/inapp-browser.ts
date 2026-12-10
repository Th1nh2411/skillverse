/**
 * Nhận diện trình duyệt nhúng (webview trong ứng dụng) qua User-Agent.
 * Trong các webview này đăng nhập Google, quay video và cài lên màn hình chính hay hỏng,
 * nên các màn đó mời "Mở bằng trình duyệt". Xem nội dung thì vẫn bình thường.
 * Hàm thuần, không đụng `window` → kiểm thử được bằng chuỗi UA.
 */
export type InAppName = "facebook" | "messenger" | "instagram" | "zalo" | "tiktok" | "line";
export type InAppOs = "ios" | "android" | "other";
export type InAppInfo = { app: InAppName; os: InAppOs };

/** Thứ tự quan trọng: Messenger mang cả dấu hiệu của Facebook nên phải xét trước. */
const RULES: [InAppName, RegExp][] = [
  ["messenger", /\bFB_IAB\/(?:MESSENGER|Orca)|FBAN\/Messenger|MessengerForiOS|MessengerLiteForiOS|\bOrca-Android/i],
  ["instagram", /\bInstagram\b/i],
  ["facebook", /\bFBAN\/|\bFBAV\/|\bFB_IAB\/|\bFBIOS\b|\[FB/i],
  ["zalo", /\bZalo(?:Theme)?\b|\bzalo\//i],
  ["tiktok", /musical_ly|BytedanceWebview|\bTikTok\b|\btrill_\d|\bByteLocale\b/i],
  ["line", /\bLine\/\d/i],
];

export const IN_APP_LABEL: Record<InAppName, string> = {
  facebook: "Facebook",
  messenger: "Messenger",
  instagram: "Instagram",
  zalo: "Zalo",
  tiktok: "TikTok",
  line: "Line",
};

export function osOf(ua: string): InAppOs {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

export function detectInAppBrowser(ua: string | null | undefined): InAppInfo | null {
  if (!ua) return null;
  for (const [app, re] of RULES) if (re.test(ua)) return { app, os: osOf(ua) };
  return null;
}

/**
 * Liên kết thử thoát ra trình duyệt hệ thống. Chỉ nhận URL http(s).
 * - Android: `intent://…#Intent;scheme=https;end` (Facebook, Messenger, Instagram mở được).
 * - iOS: `x-safari-https://…` (chạy trên iOS mới ở một số ứng dụng; không chạy thì hiện hướng dẫn).
 * - Khác: null (chỉ còn cách sao chép link).
 */
export function escapeUrl(href: string, os: InAppOs): string | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const scheme = u.protocol.slice(0, -1);
  const rest = `${u.host}${u.pathname}${u.search}`;
  if (os === "android") return `intent://${rest}#Intent;scheme=${scheme};end`;
  if (os === "ios") return `x-safari-${scheme}://${rest}`;
  return null;
}
