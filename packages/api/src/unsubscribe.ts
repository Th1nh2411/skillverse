/**
 * D89: token hủy nhận email một chạm. Mờ và có chữ ký: base64url(16 byte id người dùng + 1 byte loại email + 16 byte
 * HMAC-SHA256). Khóa HMAC được DẪN XUẤT từ AUTH_SECRET (không dùng thẳng secret của phiên), nên link không chứa email,
 * handle hay bất kỳ dữ liệu cá nhân đọc được nào, không cần đăng nhập, và không thể sửa để hủy nhận hộ người khác.
 * Không có hạn dùng: link hủy nhận trong email cũ phải luôn hoạt động.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { UnsubscribeKind } from "@skillverse/domain";

const KINDS: UnsubscribeKind[] = ["activity", "digest"];
const MAC_BYTES = 16;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function key(secret: string): Buffer {
  return createHmac("sha256", secret).update("skillverse:email-unsubscribe:v1").digest();
}

function mac(secret: string, body: Buffer): Buffer {
  return createHmac("sha256", key(secret)).update(body).digest().subarray(0, MAC_BYTES);
}

function requireSecret(secret: string | undefined): string {
  if (!secret) throw new Error("Thiếu AUTH_SECRET (cần để ký link hủy nhận email)");
  return secret;
}

export function signUnsubscribeToken(p: { userId: string; kind: UnsubscribeKind }, secret = process.env.AUTH_SECRET): string {
  if (!UUID_RE.test(p.userId)) throw new Error("userId không hợp lệ");
  const body = Buffer.concat([Buffer.from(p.userId.replace(/-/g, ""), "hex"), Buffer.from([KINDS.indexOf(p.kind)])]);
  return Buffer.concat([body, mac(requireSecret(secret), body)]).toString("base64url");
}

/** Trả `{ userId, kind }` nếu token hợp lệ, `null` nếu sai dạng / bị sửa / ký bằng khóa khác. */
export function verifyUnsubscribeToken(token: string, secret = process.env.AUTH_SECRET): { userId: string; kind: UnsubscribeKind } | null {
  if (!secret || !/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  const raw = Buffer.from(token, "base64url");
  if (raw.length !== 17 + MAC_BYTES) return null;
  const body = raw.subarray(0, 17);
  if (!timingSafeEqual(raw.subarray(17), mac(secret, body))) return null;
  const kind = KINDS[body[16]!];
  if (!kind) return null;
  const h = body.subarray(0, 16).toString("hex");
  return { userId: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`, kind };
}

/** URL gốc của ứng dụng (không có "/" cuối) cho link trong email. */
export function appBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.NEXT_PUBLIC_APP_URL || env.AUTH_URL || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : "http://localhost:3000");
  return raw.replace(/\/+$/, "");
}

/** Link hủy nhận: `<app>/api/email/unsubscribe?t=<token>` — GET mở trang xác nhận, POST hủy ngay (RFC 8058). */
export function unsubscribeUrl(userId: string, kind: UnsubscribeKind, env: NodeJS.ProcessEnv = process.env): string {
  return `${appBaseUrl(env)}/api/email/unsubscribe?t=${signUnsubscribeToken({ userId, kind }, env.AUTH_SECRET)}`;
}
