/**
 * Tiện ích cho route handler đăng nhập (app/api/auth/**, app/api/dev/**): IP người gọi, kiểm tra cùng nguồn,
 * đặt cookie phiên Auth.js. Chỉ dùng phía server.
 */
import type { NextRequest, NextResponse } from "next/server";
import { SECURE_SESSION_COOKIE, SESSION_COOKIE } from "@skillverse/api";

function first(v: string | null): string | null {
  const s = v?.split(",")[0]?.trim();
  return s ? s : null;
}

/** IP người gọi sau proxy (Vercel đặt x-forwarded-for). Chỉ dùng làm khóa giới hạn tần suất (đã băm) — không lưu thô. */
export function clientIp(req: NextRequest): string | null {
  return first(req.headers.get("x-forwarded-for")) ?? first(req.headers.get("x-real-ip"));
}

/** Request đến qua https? (sau proxy đọc x-forwarded-proto, giống cách Auth.js chọn cookie __Secure-). */
export function isHttps(req: NextRequest): boolean {
  const proto = first(req.headers.get("x-forwarded-proto")) ?? req.nextUrl.protocol.replace(/:$/, "");
  return proto === "https";
}

/**
 * Chống CSRF cho POST JSON đặt cookie: nếu trình duyệt gửi Origin thì phải trùng host của chính ứng dụng.
 * (Client không phải trình duyệt — app di động, curl — không gửi Origin và cũng không mang cookie của ai.)
 */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = first(req.headers.get("x-forwarded-host")) ?? req.headers.get("host") ?? req.nextUrl.host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Đặt cookie phiên giống Auth.js (httpOnly, SameSite=Lax; tên __Secure- khi https). */
export function setSessionCookie(res: NextResponse, req: NextRequest, s: { sessionToken: string; expires: Date }): void {
  const secure = isHttps(req);
  res.cookies.set(secure ? SECURE_SESSION_COOKIE : SESSION_COOKIE, s.sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    expires: s.expires,
  });
}
