/**
 * POST /api/auth/email-code — đăng nhập bằng mã 6 số trong email (D81), thay cho việc bấm magic link.
 * Thân JSON `{ email, code }` (không bao giờ đặt email / mã lên URL).
 *   200 `{ ok: true, user: { handle, onboarded, ageBand }, isNewUser }` + Set-Cookie phiên (giống Auth.js)
 *   4xx `{ ok: false, code, error }` — `code` là mã máy, `error` là thông điệp tiếng Việt:
 *     400 BAD_REQUEST · 401 INVALID_CODE (kèm attemptsLeft) · 401 EXPIRED · 429 TOO_MANY_ATTEMPTS · 429 RATE_LIMITED
 *     403 FORBIDDEN (khác nguồn) · 403 ACCOUNT_BLOCKED
 * Mã được gửi cùng email magic link khi gọi signIn("nodemailer", { email }) của Auth.js.
 */
import { NextResponse, type NextRequest } from "next/server";
import { signInWithVerifiedEmail, verifyEmailCode, type EmailCodeError } from "@skillverse/api";
import { getPrisma } from "@skillverse/db";
import { emailCodeVerifyInput } from "@skillverse/validation";
import { clientIp, sameOrigin, setSessionCookie } from "@/lib/server/request";

export const dynamic = "force-dynamic";

const MESSAGES: Record<EmailCodeError, { status: number; error: string }> = {
  INVALID_CODE: { status: 401, error: "Mã chưa đúng. Kiểm tra lại email nhé." },
  EXPIRED: { status: 401, error: "Mã đã hết hạn. Hãy gửi lại mã mới." },
  TOO_MANY_ATTEMPTS: { status: 429, error: "Bạn đã thử quá nhiều lần. Hãy gửi lại mã mới." },
  RATE_LIMITED: { status: 429, error: "Thử lại sau ít phút nhé." },
};

function fail(status: number, code: string, error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, code, error, ...extra }, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return fail(403, "FORBIDDEN", "Yêu cầu không hợp lệ.");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "BAD_REQUEST", "Dữ liệu không hợp lệ.");
  }
  const parsed = emailCodeVerifyInput.safeParse(body);
  if (!parsed.success) return fail(400, "BAD_REQUEST", "Nhập email và mã gồm 6 chữ số.");

  const db = getPrisma();
  const result = await verifyEmailCode(db, { email: parsed.data.email, code: parsed.data.code, ip: clientIp(req) });
  if (!result.ok) {
    const m = MESSAGES[result.error];
    return fail(m.status, result.error, m.error, result.attemptsLeft === undefined ? {} : { attemptsLeft: result.attemptsLeft });
  }
  const login = await signInWithVerifiedEmail(db, { email: result.email, method: "email_code" });
  if (!login) return fail(403, "ACCOUNT_BLOCKED", "Tài khoản này hiện không đăng nhập được.");

  const res = NextResponse.json(
    {
      ok: true,
      user: { handle: login.user.handle, onboarded: login.user.onboarded, ageBand: login.user.ageBand },
      isNewUser: login.isNewUser,
    },
    { headers: { "cache-control": "no-store" } },
  );
  setSessionCookie(res, req, login);
  return res;
}
