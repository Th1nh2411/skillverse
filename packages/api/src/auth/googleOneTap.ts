/**
 * Google One Tap (D81): client Google Identity Services trả một ID token (JWT `credential`); server xác minh chữ ký
 * bằng JWKS của Google + audience (AUTH_GOOGLE_ID) + issuer + hạn, rồi đăng nhập qua CÙNG adapter / bảng tài khoản
 * với Google OAuth của Auth.js (provider "google", providerAccountId = `sub`) — một người, một tài khoản.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type CryptoKey, type KeyObject, type JWK } from "jose";
import type { PrismaClient } from "@skillverse/db";
import { getConfig, hitRateLimit, rateLimitKey, type RateLimits } from "@skillverse/domain";
import { createAuthAdapter } from "./adapter";
import { startSession, type LoginSuccess } from "./login";

export const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

type Keys = JWTVerifyGetKey | CryptoKey | KeyObject | JWK | Uint8Array;
let remoteKeys: JWTVerifyGetKey | undefined;

/** One Tap chỉ bật khi có AUTH_GOOGLE_ID (không cần client secret: chỉ xác minh ID token). */
export function googleOneTapClientId(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.AUTH_GOOGLE_ID?.trim() || null;
}

export type GoogleIdentity = { sub: string; email: string; name: string | null; picture: string | null };

export class GoogleTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleTokenError";
  }
}

/**
 * Xác minh ID token của Google. Ném GoogleTokenError khi chữ ký / audience / issuer / hạn sai,
 * hoặc email chưa được Google xác minh. `keys` chỉ để test (mặc định: JWKS từ xa của Google, có cache).
 */
export async function verifyGoogleIdToken(
  credential: string,
  o: { audience: string; keys?: Keys; now?: Date },
): Promise<GoogleIdentity> {
  const keys = o.keys ?? (remoteKeys ??= createRemoteJWKSet(new URL(GOOGLE_JWKS_URL)));
  let payload;
  try {
    ({ payload } = await jwtVerify(credential, keys as JWTVerifyGetKey, {
      issuer: GOOGLE_ISSUERS,
      audience: o.audience,
      algorithms: ["RS256"],
      clockTolerance: 5,
      requiredClaims: ["sub", "exp", "iat"],
      ...(o.now ? { currentDate: o.now } : {}),
    }));
  } catch (e) {
    throw new GoogleTokenError(e instanceof Error ? e.message : "ID token không hợp lệ");
  }
  const { sub, email, email_verified: verified, name, picture } = payload as Record<string, unknown>;
  if (typeof sub !== "string" || !sub) throw new GoogleTokenError("Thiếu sub");
  if (typeof email !== "string" || !email.includes("@")) throw new GoogleTokenError("Thiếu email");
  if (verified !== true && verified !== "true") throw new GoogleTokenError("Email chưa được Google xác minh");
  return {
    sub,
    email: email.trim().toLowerCase(),
    name: typeof name === "string" && name.trim() ? name.trim() : null,
    picture: typeof picture === "string" && picture.startsWith("https://") ? picture : null,
  };
}

/** Giới hạn số lần gửi credential theo IP (chống dò). */
export async function allowOneTap(db: PrismaClient, p: { ip?: string | null; now?: Date }): Promise<boolean> {
  const limits = await getConfig<RateLimits>(db, "rate_limits");
  const rl = await hitRateLimit(db, {
    key: rateLimitKey("one-tap", p.ip ?? "unknown"),
    limit: limits.one_tap_per_10min,
    windowSeconds: 600,
    now: p.now,
  });
  return rl.allowed;
}

export type GoogleSignInResult = LoginSuccess | { ok: false; error: "ACCOUNT_NOT_LINKED" | "ACCOUNT_BLOCKED" };

/**
 * Đăng nhập bằng danh tính Google đã xác minh:
 * - đã có auth_accounts(google, sub) → đăng nhập đúng tài khoản đó (dù email Google đã đổi);
 * - chưa có, email trùng tài khoản khác → ACCOUNT_NOT_LINKED (giống Google OAuth với allowDangerousEmailAccountLinking = false);
 * - chưa có gì → tạo người dùng + liên kết tài khoản Google (type "oidc" như provider Google của Auth.js).
 */
export async function signInWithGoogleIdentity(db: PrismaClient, id: GoogleIdentity): Promise<GoogleSignInResult> {
  const adapter = createAuthAdapter(db);
  const account = { provider: "google", providerAccountId: id.sub };
  const linked = await adapter.getUserByAccount!(account);
  let userId = linked?.id;
  let isNewUser = false;
  if (!userId) {
    if (await adapter.getUserByEmail!(id.email)) return { ok: false, error: "ACCOUNT_NOT_LINKED" };
    const created = await adapter.createUser!({ id: "", email: id.email, emailVerified: new Date(), name: id.name, image: id.picture });
    await adapter.linkAccount!({ ...account, userId: created.id, type: "oidc" });
    userId = created.id;
    isNewUser = true;
  }
  const session = await startSession(db, { userId, method: "one_tap", isNewUser });
  return session ?? { ok: false, error: "ACCOUNT_BLOCKED" };
}
