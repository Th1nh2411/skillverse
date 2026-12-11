/**
 * Header bảo mật cho mọi response (dùng trong `headers()` của next.config.ts — không import gì
 * để next.config nạp được). CSP "vừa đủ":
 * - script/style 'unsafe-inline' vì App Router chèn script inline (không dùng nonce để giữ trang tĩnh được);
 * - kho video (MinIO/R2) cho upload presigned PUT (connect-src), xem video presigned GET (media-src) và ảnh của mẹo (img-src);
 * - font tự host qua next/font (font-src 'self'), ảnh đại diện Google (googleusercontent);
 * - form-action gồm accounts.google.com vì Chrome áp form-action cho chuyển hướng sau POST đăng nhập;
 * - Google One Tap (Google Identity Services, D81): script + khung + gọi mạng + stylesheet từ accounts.google.com/gsi/.
 *   One Tap dùng FedCM / postMessage nên COOP là "same-origin-allow-popups" (theo hướng dẫn GIS) thay vì "same-origin".
 * - D113: đăng nhập Facebook / Zalo là chuyển hướng cả trang sau POST /api/auth/signin/<provider> nên chỉ cần thêm
 *   nguồn của họ vào form-action (và chỉ khi đã cấu hình khóa). Không nạp script, ảnh hay khung nào từ hai bên này.
 */
export type HeaderKV = { key: string; value: string };

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** Nguồn của Google Identity Services (One Tap). Chỉ đường dẫn /gsi/, không mở cả accounts.google.com cho script. */
const GSI = "https://accounts.google.com/gsi/";

/** Trang đăng nhập của Facebook / Zalo mà trình duyệt được chuyển tới sau form đăng nhập (D113). */
function socialLoginFormTargets(env: Record<string, string | undefined>): string[] {
  const out: string[] = [];
  if (env.AUTH_FACEBOOK_ID && env.AUTH_FACEBOOK_SECRET) out.push("https://www.facebook.com", "https://m.facebook.com");
  if (env.AUTH_ZALO_ID && env.AUTH_ZALO_SECRET) out.push("https://oauth.zaloapp.com", "https://id.zalo.me");
  return out;
}

/**
 * Production phục vụ qua http (bản build chạy trong mạng LAN để demo, vd. http://192.168.x.x:3000) thì không được
 * ép https: trình duyệt sẽ nâng mọi tài nguyên lên https và trang hỏng. Chỉ coi là http khi URL app ghi rõ http://.
 */
function servedOverPlainHttp(env: Record<string, string | undefined>): boolean {
  const url = env.NEXT_PUBLIC_APP_URL || env.AUTH_URL || "";
  return url.startsWith("http://");
}

export function buildCsp(env: Record<string, string | undefined> = process.env): string {
  const isDev = env.NODE_ENV !== "production";
  // Chỉ nới CSP cho Google khi đã cấu hình đăng nhập Google.
  const google = Boolean(env.AUTH_GOOGLE_ID || env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);
  const g = (suffix = "") => (google ? ` ${GSI}${suffix}` : "");
  const storage = [...new Set([origin(env.S3_PUBLIC_ENDPOINT), origin(env.S3_ENDPOINT)].filter(Boolean))].join(" ");
  const directives: Record<string, string> = {
    "default-src": "'self'",
    "script-src": `'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${g("client")}`,
    "style-src": `'self' 'unsafe-inline'${g("style")}`,
    // Ảnh và ảnh bìa clip của mẹo (D82) là URL GET đã ký từ kho private → cho phép origin của kho.
    "img-src": `'self' data: blob: https://*.googleusercontent.com ${storage}`.trim(),
    "font-src": "'self' data:",
    "media-src": `'self' blob: ${storage}`.trim(),
    "connect-src": `'self' ${storage}`.trim() + g(),
    ...(google ? { "frame-src": `'self' ${GSI}` } : {}),
    "worker-src": "'self' blob:",
    "manifest-src": "'self'",
    "object-src": "'none'",
    "base-uri": "'self'",
    "form-action": ["'self'", "https://accounts.google.com", ...socialLoginFormTargets(env)].join(" "),
    "frame-ancestors": "'none'",
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v}`);
  // Chỉ production: local dùng MinIO http://localhost:9000, nâng lên https sẽ hỏng upload.
  if (!isDev && !servedOverPlainHttp(env)) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export function securityHeaders(env: Record<string, string | undefined> = process.env): HeaderKV[] {
  const headers: HeaderKV[] = [
    { key: "Content-Security-Policy", value: buildCsp(env) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    // Quay video trong app (MediaRecorder) cần camera + micro; vị trí cho "gần bạn".
    { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()" },
    {
      key: "Cross-Origin-Opener-Policy",
      value: env.AUTH_GOOGLE_ID || env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? "same-origin-allow-popups" : "same-origin",
    },
  ];
  if (env.NODE_ENV === "production" && !servedOverPlainHttp(env)) {
    headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  }
  return headers;
}
