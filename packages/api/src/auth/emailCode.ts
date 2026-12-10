/**
 * Mã 6 số đăng nhập email (D81) — gửi CÙNG email với magic link, cho người mở email ở thiết bị / trình duyệt khác
 * (vd. trình duyệt trong app). Chỉ lưu HMAC của mã; hết hạn sau `email_code.ttl_minutes`; tối đa `max_attempts`
 * lần thử mỗi mã; giới hạn tần suất theo email + IP. Mọi ngưỡng đọc từ app_config.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@skillverse/db";
import { getConfig, hitRateLimit, rateLimitKey, type EmailCodeConfig, type RateLimits } from "@skillverse/domain";

export const EMAIL_CODE_LENGTH = 6;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function authSecret(secret?: string): string {
  const s = secret ?? process.env.AUTH_SECRET;
  if (!s) throw new Error("Thiếu AUTH_SECRET");
  return s;
}

/** HMAC-SHA256(AUTH_SECRET, email:code) — mã chỉ đúng với đúng email. */
export function hashEmailCode(email: string, code: string, secret?: string): string {
  return createHmac("sha256", authSecret(secret)).update(`email-code:${normalizeEmail(email)}:${code}`).digest("hex");
}

export function generateEmailCode(): string {
  return String(randomInt(0, 10 ** EMAIL_CODE_LENGTH)).padStart(EMAIL_CODE_LENGTH, "0");
}

/**
 * Giới hạn số email đăng nhập gửi đi (magic link + mã): theo email và theo IP, mỗi giờ.
 * Trả false khi vượt — người gọi KHÔNG gửi email.
 */
export async function allowLoginEmail(
  db: PrismaClient,
  p: { email: string; ip?: string | null; now?: Date },
): Promise<boolean> {
  const limits = await getConfig<RateLimits>(db, "rate_limits");
  const byEmail = await hitRateLimit(db, {
    key: rateLimitKey("email-send", normalizeEmail(p.email)),
    limit: limits.email_send_per_hour,
    windowSeconds: 3600,
    now: p.now,
  });
  if (!byEmail.allowed) return false;
  if (!p.ip) return true;
  // Một IP (quán net, mạng trường) có thể có nhiều người → rộng hơn giới hạn theo email.
  const byIp = await hitRateLimit(db, {
    key: rateLimitKey("email-send-ip", p.ip),
    limit: limits.email_send_per_hour * 4,
    windowSeconds: 3600,
    now: p.now,
  });
  return byIp.allowed;
}

/** Sinh mã mới cho email (thay mã cũ nếu có) và trả mã THÔ để đưa vào email. Không lưu mã thô. */
export async function issueEmailCode(
  db: PrismaClient,
  p: { email: string; now?: Date; secret?: string },
): Promise<{ code: string; expires: Date; ttlMinutes: number }> {
  const now = p.now ?? new Date();
  const email = normalizeEmail(p.email);
  const cfg = await getConfig<EmailCodeConfig>(db, "email_code");
  const code = generateEmailCode();
  const expires = new Date(now.getTime() + cfg.ttl_minutes * 60_000);
  const data = { codeHash: hashEmailCode(email, code, p.secret), expires, attempts: 0, createdAt: now };
  await db.authEmailCode.upsert({ where: { email }, update: data, create: { email, ...data } });
  return { code, expires, ttlMinutes: cfg.ttl_minutes };
}

export type EmailCodeError = "INVALID_CODE" | "EXPIRED" | "TOO_MANY_ATTEMPTS" | "RATE_LIMITED";
export type VerifyEmailCodeResult = { ok: true; email: string } | { ok: false; error: EmailCodeError; attemptsLeft?: number };

/**
 * Kiểm tra mã. Đúng → xóa mã (dùng một lần) và mọi magic link còn treo của email đó.
 * Sai → tăng bộ đếm (nguyên tử, nên thử song song cũng không vượt max_attempts). Email chưa xin mã → INVALID_CODE
 * (không tiết lộ email có tồn tại hay không).
 */
export async function verifyEmailCode(
  db: PrismaClient,
  p: { email: string; code: string; ip?: string | null; now?: Date; secret?: string },
): Promise<VerifyEmailCodeResult> {
  const now = p.now ?? new Date();
  const email = normalizeEmail(p.email);
  const limits = await getConfig<RateLimits>(db, "rate_limits");
  const cfg = await getConfig<EmailCodeConfig>(db, "email_code");
  const rl = await hitRateLimit(db, {
    key: rateLimitKey("email-code", email, p.ip ?? ""),
    limit: limits.email_code_verify_per_10min,
    windowSeconds: 600,
    now,
  });
  if (!rl.allowed) return { ok: false, error: "RATE_LIMITED" };

  // Ghi nhận lượt thử TRƯỚC khi so mã; chỉ thành công khi còn lượt và mã còn hạn.
  const rows = await db.$queryRaw<{ code_hash: string; attempts: number }[]>`
    UPDATE auth_email_codes SET attempts = attempts + 1
    WHERE email = ${email} AND expires > ${now} AND attempts < ${cfg.max_attempts}
    RETURNING code_hash, attempts`;
  const row = rows[0];
  if (!row) {
    const existing = await db.authEmailCode.findUnique({ where: { email }, select: { expires: true, attempts: true } });
    if (!existing) return { ok: false, error: "INVALID_CODE" };
    if (existing.expires.getTime() <= now.getTime()) return { ok: false, error: "EXPIRED" };
    return { ok: false, error: "TOO_MANY_ATTEMPTS", attemptsLeft: 0 };
  }
  const given = Buffer.from(hashEmailCode(email, p.code, p.secret), "hex");
  const expected = Buffer.from(row.code_hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, error: "INVALID_CODE", attemptsLeft: Math.max(0, cfg.max_attempts - Number(row.attempts)) };
  }
  await db.$transaction([
    db.authEmailCode.deleteMany({ where: { email } }),
    db.authVerificationToken.deleteMany({ where: { identifier: email } }),
  ]);
  return { ok: true, email };
}
