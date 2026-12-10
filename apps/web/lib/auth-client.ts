"use client";
/**
 * Hai lời gọi đăng nhập phía trình duyệt (D81, route ở apps/web/app/api/auth/**):
 *  - POST /api/auth/email-code { email, code }: mã 6 số trong email (bên cạnh link đăng nhập),
 *  - POST /api/auth/one-tap { credential }: Google One Tap, ID token được máy chủ xác minh.
 * Thành công: 200 { ok: true } + cookie phiên. Lỗi: { ok: false, code, error } với `error` là thông điệp tiếng Việt.
 * Email và mã đi trong thân POST, không bao giờ nằm trên URL.
 */
export const EMAIL_CODE_ENDPOINT = "/api/auth/email-code";
export const ONE_TAP_ENDPOINT = "/api/auth/one-tap";

export type AuthResult = { ok: true } | { ok: false; message: string };

async function post(url: string, body: Record<string, string>, fallback: string): Promise<AuthResult> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
    const msg = typeof j?.error === "string" ? j.error : typeof j?.message === "string" ? j.message : fallback;
    return { ok: false, message: msg };
  } catch {
    return { ok: false, message: "Mất kết nối. Thử lại nhé." };
  }
}

export function verifyEmailCode(email: string, code: string): Promise<AuthResult> {
  return post(EMAIL_CODE_ENDPOINT, { email, code }, "Mã chưa đúng hoặc đã hết hạn.");
}

export function verifyGoogleCredential(credential: string): Promise<AuthResult> {
  return post(ONE_TAP_ENDPOINT, { credential }, "Không đăng nhập được bằng Google.");
}
