/**
 * Đăng nhập ngoài luồng chuyển hướng của Auth.js (mã email 6 số, Google One Tap) — D81.
 * Dùng CHUNG adapter + bảng auth_sessions với Auth.js: phiên tạo ra ở đây giống hệt phiên của magic link / Google OAuth
 * (cookie phiên = session_token; Bearer cho mobile).
 */
import type { PrismaClient } from "@skillverse/db";
import { recordEvent } from "@skillverse/domain";
import type { SessionUser } from "../context";
import { createAuthAdapter } from "./adapter";
import { createSessionFor, getSessionUser } from "./session";

/** Giá trị `props.method` của sự kiện login_complete (admin.metrics gom theo đây). */
export type LoginMethod = "email_code" | "email" | "google" | "one_tap" | "facebook" | "zalo";

export type LoginSuccess = {
  ok: true;
  sessionToken: string;
  expires: Date;
  user: SessionUser;
  isNewUser: boolean;
};

/** Tạo phiên cho người dùng đã xác minh + ghi login_complete. null khi tài khoản bị khóa / đã xóa. */
export async function startSession(
  db: PrismaClient,
  p: { userId: string; method: LoginMethod; isNewUser: boolean },
): Promise<LoginSuccess | null> {
  const s = await createSessionFor(db, p.userId);
  const user = await getSessionUser(db, s.sessionToken);
  if (!user) {
    await db.authSession.deleteMany({ where: { sessionToken: s.sessionToken } });
    return null;
  }
  await recordLoginComplete(db, { userId: p.userId, method: p.method, isNewUser: p.isNewUser });
  return { ok: true, ...s, user, isNewUser: p.isNewUser };
}

/** login_complete phía server (cũng gọi từ events.signIn của Auth.js cho magic link / Google OAuth). Không bao giờ ném lỗi. */
export async function recordLoginComplete(
  db: PrismaClient,
  p: { userId: string; method: LoginMethod; isNewUser?: boolean },
): Promise<void> {
  try {
    await recordEvent(db, { name: "login_complete", userId: p.userId, props: { method: p.method, isNewUser: p.isNewUser ?? false } });
  } catch (e) {
    console.error("[analytics] không ghi được login_complete:", e);
  }
}

/**
 * Đăng nhập / đăng ký bằng email ĐÃ được xác minh (đúng mã 6 số) — cùng đường với callback email của Auth.js:
 * có tài khoản → cập nhật email_verified; chưa có → createUser của adapter (tự sinh handle).
 */
export async function signInWithVerifiedEmail(
  db: PrismaClient,
  p: { email: string; method: LoginMethod },
): Promise<LoginSuccess | null> {
  const adapter = createAuthAdapter(db);
  const email = p.email.trim().toLowerCase();
  const existing = await db.user.findUnique({ where: { email }, select: { id: true, status: true, deletedAt: true } });
  if (existing && (existing.status === "banned" || existing.deletedAt)) return null;
  const now = new Date();
  let userId: string;
  if (existing) {
    await adapter.updateUser!({ id: existing.id, emailVerified: now });
    userId = existing.id;
  } else {
    const created = await adapter.createUser!({ id: "", email, emailVerified: now });
    userId = created.id;
  }
  return startSession(db, { userId, method: p.method, isNewUser: !existing });
}
