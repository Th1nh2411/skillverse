/**
 * POST /api/auth/one-tap — Google One Tap (D81). Thân JSON `{ credential }` = ID token do Google Identity Services trả.
 * Server xác minh chữ ký (JWKS của Google), audience = AUTH_GOOGLE_ID, issuer, hạn, email đã xác minh; rồi đăng nhập
 * qua cùng adapter / auth_accounts(google, sub) với Google OAuth của Auth.js.
 *   200 `{ ok: true, user: { handle, onboarded, ageBand }, isNewUser }` + Set-Cookie phiên
 *   4xx `{ ok: false, code, error }`:
 *     404 DISABLED (chưa cấu hình AUTH_GOOGLE_ID) · 400 BAD_REQUEST · 401 INVALID_TOKEN · 429 RATE_LIMITED
 *     409 ACCOUNT_NOT_LINKED (email đã đăng ký bằng cách khác) · 403 ACCOUNT_BLOCKED · 403 FORBIDDEN (khác nguồn)
 */
import { NextResponse, type NextRequest } from "next/server";
import { allowOneTap, GoogleTokenError, googleOneTapClientId, signInWithGoogleIdentity, verifyGoogleIdToken } from "@skillverse/api";
import { getPrisma } from "@skillverse/db";
import { googleOneTapInput } from "@skillverse/validation";
import { clientIp, sameOrigin, setSessionCookie } from "@/lib/server/request";

export const dynamic = "force-dynamic";

function fail(status: number, code: string, error: string) {
  return NextResponse.json({ ok: false, code, error }, { status, headers: { "cache-control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const clientId = googleOneTapClientId();
  if (!clientId) return fail(404, "DISABLED", "Đăng nhập Google chưa được bật.");
  if (!sameOrigin(req)) return fail(403, "FORBIDDEN", "Yêu cầu không hợp lệ.");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "BAD_REQUEST", "Dữ liệu không hợp lệ.");
  }
  const parsed = googleOneTapInput.safeParse(body);
  if (!parsed.success) return fail(400, "BAD_REQUEST", "Dữ liệu không hợp lệ.");

  const db = getPrisma();
  if (!(await allowOneTap(db, { ip: clientIp(req) }))) return fail(429, "RATE_LIMITED", "Thử lại sau ít phút nhé.");

  let identity;
  try {
    identity = await verifyGoogleIdToken(parsed.data.credential, { audience: clientId });
  } catch (e) {
    if (e instanceof GoogleTokenError) return fail(401, "INVALID_TOKEN", "Không xác minh được tài khoản Google. Thử lại nhé.");
    throw e;
  }
  const login = await signInWithGoogleIdentity(db, identity);
  if (!login.ok) {
    return login.error === "ACCOUNT_NOT_LINKED"
      ? fail(409, "ACCOUNT_NOT_LINKED", "Email này đã đăng ký bằng cách khác. Hãy đăng nhập bằng email.")
      : fail(403, "ACCOUNT_BLOCKED", "Tài khoản này hiện không đăng nhập được.");
  }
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
