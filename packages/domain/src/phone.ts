/**
 * Xác thực số điện thoại ở lần đăng công khai đầu tiên (D111) — sau cờ `features.phone_verification`, MẶC ĐỊNH TẮT.
 * - Chỉ số di động Việt Nam (+84). Một số chỉ gắn với MỘT tài khoản.
 * - Không lưu số dạng thô: `phone_e164_enc` (AES-256-GCM) chỉ để hiện bản che cho chính chủ, `phone_hash` (HMAC có khóa)
 *   để chống trùng. Mã 6 số chỉ lưu HMAC, hạn `code_ttl_minutes`, sai quá `max_attempts` lần phải xin mã mới.
 * - Gửi mã qua `SmsProvider` do tầng api truyền vào (console khi dev, HTTP khi có hợp đồng với nhà cung cấp).
 * - "Số này đã thuộc tài khoản khác" chỉ được tiết lộ SAU khi người gọi nhập đúng mã (đã chứng minh giữ số đó) —
 *   `phone.start` không cho dò xem một số có đăng ký hay chưa.
 * Khóa dẫn xuất từ một bí mật do tầng api cấp (PHONE_ENC_KEY, dự phòng AUTH_SECRET) — domain không đọc biến môi trường.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Prisma } from "@skillverse/db";
import { maskPhone, normalizeVnPhone, PHONE_CODE_LENGTH } from "@skillverse/validation";
import { getConfig } from "./config";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";
import { assertFeature, isFeatureOn } from "./features";
import { hitRateLimit, rateLimitKey } from "./rateLimit";

/** app_config.phone_rules (migration 0019). */
export type PhoneRules = {
  code_ttl_minutes: number;
  max_attempts: number;
  /** Xin lại mã sau ngần này giây. */
  resend_seconds: number;
  start_per_user_per_hour: number;
  start_per_user_per_day: number;
  start_per_phone_per_day: number;
  start_per_ip_per_hour: number;
  verify_per_user_per_10min: number;
};

export function getPhoneRules(db: Db): Promise<PhoneRules> {
  return getConfig<PhoneRules>(db, "phone_rules");
}

/**
 * Kênh gửi mã. `meta` cho nhà cung cấp gửi theo mẫu (Zalo ZNS, SMS brandname có template) — họ cần mã rời, không cần câu chữ.
 * Ném lỗi khi gửi không thành công.
 */
export type SmsProvider = {
  readonly name: string;
  send(toE164: string, text: string, meta?: { code: string; ttlMinutes: number }): Promise<void>;
};

// ---------------------------------------------------------------------------
// Khóa, băm, mã hóa (hàm thuần)
// ---------------------------------------------------------------------------

export type PhoneKeys = { enc: Buffer; mac: Buffer };

/** Hai khóa độc lập (mã hóa / HMAC) dẫn xuất bằng HKDF từ một bí mật. Bí mật quá ngắn → lỗi cấu hình. */
export function derivePhoneKeys(secret: string): PhoneKeys {
  if (!secret || secret.length < 16) throw new Error("Thiếu PHONE_ENC_KEY / AUTH_SECRET (tối thiểu 16 ký tự) cho xác thực số điện thoại");
  const salt = "skillverse:phone:v1";
  return {
    enc: Buffer.from(hkdfSync("sha256", secret, salt, "enc", 32)),
    mac: Buffer.from(hkdfSync("sha256", secret, salt, "mac", 32)),
  };
}

/** HMAC của số E.164 — khóa bí mật nên không dò ngược được bằng cách băm thử toàn bộ dải số. */
export function hashPhone(keys: PhoneKeys, e164: string): string {
  return createHmac("sha256", keys.mac).update(`phone\n${e164}`).digest("hex");
}

/** HMAC của mã, gắn với người dùng (mã của người này vô dụng với người khác). */
export function hashPhoneCode(keys: PhoneKeys, userId: string, code: string): string {
  return createHmac("sha256", keys.mac).update(`code\n${userId}\n${code}`).digest("hex");
}

export function encryptPhone(keys: PhoneKeys, e164: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keys.enc, iv);
  const ct = Buffer.concat([c.update(e164, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), ct.toString("base64url"), c.getAuthTag().toString("base64url")].join(".");
}

/** null khi sai khóa / dữ liệu hỏng (vd. đổi PHONE_ENC_KEY) — người gọi hiện bản che không có số. */
export function decryptPhone(keys: PhoneKeys, enc: string | null | undefined): string | null {
  if (!enc) return null;
  const [v, iv, ct, tag] = enc.split(".");
  if (v !== "v1" || !iv || !ct || !tag) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", keys.enc, Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function generatePhoneCode(): string {
  return String(randomInt(0, 10 ** PHONE_CODE_LENGTH)).padStart(PHONE_CODE_LENGTH, "0");
}

/** Nội dung SMS không dấu (GSM-7, một tin) — nhà mạng tính tiền theo số tin. */
export function phoneCodeText(code: string, ttlMinutes: number): string {
  return `Ma xac thuc SkillVerse cua ban la ${code}. Ma het han sau ${ttlMinutes} phut. Khong chia se ma nay cho ai.`;
}

function masked(keys: PhoneKeys, enc: string | null | undefined): string | null {
  const e164 = decryptPhone(keys, enc);
  return e164 ? maskPhone(e164) : null;
}

// ---------------------------------------------------------------------------
// Chốt đăng công khai
// ---------------------------------------------------------------------------

/**
 * Cờ bật và chưa xác thực số → FORBIDDEN + PHONE_REQUIRED. Cờ tắt → không làm gì (không đổi hành vi).
 * Gọi SAU kiểm tra tuổi (AGE_* được báo trước: người dưới 16 tuổi không nên bị mời xác thực số).
 */
export async function assertPhoneAllowsPublic(db: Db, user: { phoneVerifiedAt: Date | null }): Promise<void> {
  if (user.phoneVerifiedAt) return;
  if (!(await isFeatureOn(db, "phone_verification"))) return;
  throw new DomainError("FORBIDDEN", "Xác thực số điện thoại trước khi đăng nội dung công khai nhé.", "PHONE_REQUIRED");
}

// ---------------------------------------------------------------------------
// phone.status
// ---------------------------------------------------------------------------

export type PhoneStatus = {
  /** Cờ phone_verification đang bật: đăng công khai cần số đã xác thực. */
  required: boolean;
  verified: boolean;
  verifiedAt: Date | null;
  /** `•••• ••• 123` — chỉ trả cho chính chủ; null khi chưa xác thực. */
  maskedPhone: string | null;
  /** Lượt xác thực đang chờ nhập mã (null khi không có / đã hết hạn). */
  pending: { maskedPhone: string | null; expiresAt: Date; resendAt: Date; attemptsLeft: number } | null;
};

export async function getPhoneStatus(db: Db, p: { userId: string; keys: PhoneKeys; now?: Date }): Promise<PhoneStatus> {
  const now = p.now ?? new Date();
  const [required, user] = await Promise.all([
    isFeatureOn(db, "phone_verification"),
    db.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { phoneE164Enc: true, phoneVerifiedAt: true } }),
  ]);
  if (!user) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  const verified = user.phoneVerifiedAt !== null;
  let pending: PhoneStatus["pending"] = null;
  if (!verified && required) {
    const [row, rules] = await Promise.all([db.phoneVerification.findUnique({ where: { userId: p.userId } }), getPhoneRules(db)]);
    if (row && row.expiresAt > now && row.attempts < rules.max_attempts) {
      pending = {
        maskedPhone: masked(p.keys, row.phoneE164Enc),
        expiresAt: row.expiresAt,
        resendAt: new Date(row.createdAt.getTime() + rules.resend_seconds * 1000),
        attemptsLeft: rules.max_attempts - row.attempts,
      };
    }
  }
  return {
    required,
    verified,
    verifiedAt: user.phoneVerifiedAt,
    maskedPhone: verified ? masked(p.keys, user.phoneE164Enc) : null,
    pending,
  };
}

// ---------------------------------------------------------------------------
// phone.start
// ---------------------------------------------------------------------------

const tooMany = (message: string) => new DomainError("TOO_MANY_REQUESTS", message, "RATE_LIMITED");

export type StartPhoneResult = { maskedPhone: string; expiresAt: Date; resendAt: Date };

/**
 * Gửi mã 6 số tới một số di động Việt Nam. Ghi đè lượt đang chờ (nếu đã qua thời gian chờ gửi lại).
 * Giới hạn theo người / theo số / theo IP (`phone_rules`) — vượt → TOO_MANY_REQUESTS (RATE_LIMITED).
 * Gửi lỗi → xóa lượt vừa tạo, PRECONDITION_FAILED (SMS_FAILED).
 */
export async function startPhoneVerification(
  db: Db,
  p: { userId: string; phone: string; ip?: string | null; keys: PhoneKeys; sms: SmsProvider; now?: Date; code?: string },
): Promise<StartPhoneResult> {
  const now = p.now ?? new Date();
  await assertFeature(db, "phone_verification");
  const user = await db.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { status: true, phoneVerifiedAt: true } });
  if (!user) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  if (user.status === "banned") throw new DomainError("FORBIDDEN", "Tài khoản đã bị khóa.");
  if (user.phoneVerifiedAt) throw new DomainError("CONFLICT", "Bạn đã xác thực số điện thoại rồi.", "PHONE_ALREADY_VERIFIED");
  const e164 = normalizeVnPhone(p.phone);
  if (!e164) throw new DomainError("BAD_REQUEST", "Nhập số di động Việt Nam, ví dụ 0912 345 678.", "PHONE_INVALID");

  const rules = await getPhoneRules(db);
  const existing = await db.phoneVerification.findUnique({ where: { userId: p.userId }, select: { createdAt: true } });
  if (existing && existing.createdAt.getTime() + rules.resend_seconds * 1000 > now.getTime()) {
    throw tooMany("Mã vừa được gửi. Chờ một chút rồi xin lại nhé.");
  }
  const phoneHash = hashPhone(p.keys, e164);
  const limits: { key: string; limit: number; windowSeconds: number }[] = [
    { key: rateLimitKey("phone-start-user-h", p.userId), limit: rules.start_per_user_per_hour, windowSeconds: 3600 },
    { key: rateLimitKey("phone-start-user-d", p.userId), limit: rules.start_per_user_per_day, windowSeconds: 86_400 },
    { key: rateLimitKey("phone-start-phone-d", phoneHash), limit: rules.start_per_phone_per_day, windowSeconds: 86_400 },
    ...(p.ip ? [{ key: rateLimitKey("phone-start-ip-h", p.ip), limit: rules.start_per_ip_per_hour, windowSeconds: 3600 }] : []),
  ];
  for (const l of limits) {
    if (!(await hitRateLimit(db, { ...l, now })).allowed) throw tooMany("Bạn xin mã hơi nhiều lần. Thử lại sau nhé.");
  }

  const code = p.code ?? generatePhoneCode();
  const expiresAt = new Date(now.getTime() + rules.code_ttl_minutes * 60_000);
  const data = {
    phoneHash,
    phoneE164Enc: encryptPhone(p.keys, e164),
    codeHash: hashPhoneCode(p.keys, p.userId, code),
    expiresAt,
    attempts: 0,
    createdAt: now,
  };
  await db.phoneVerification.upsert({ where: { userId: p.userId }, update: data, create: { userId: p.userId, ...data } });
  try {
    await p.sms.send(e164, phoneCodeText(code, rules.code_ttl_minutes), { code, ttlMinutes: rules.code_ttl_minutes });
  } catch (e) {
    // Không ghi số điện thoại vào log; chỉ tên nhà cung cấp + thông điệp lỗi.
    console.error(`[sms:${p.sms.name}] gửi mã thất bại:`, e instanceof Error ? e.message : String(e));
    await db.phoneVerification.deleteMany({ where: { userId: p.userId } });
    throw new DomainError("PRECONDITION_FAILED", "Chưa gửi được mã. Thử lại sau ít phút nhé.", "SMS_FAILED");
  }
  return { maskedPhone: maskPhone(e164), expiresAt, resendAt: new Date(now.getTime() + rules.resend_seconds * 1000) };
}

// ---------------------------------------------------------------------------
// phone.verify
// ---------------------------------------------------------------------------

export type VerifyPhoneResult = { verified: true; maskedPhone: string | null; verifiedAt: Date };

/**
 * Kiểm mã. Mỗi lần thử (đúng hay sai) đều tăng `attempts` TRƯỚC khi so mã bằng một câu UPDATE có điều kiện, nên hai
 * request song song không thể thử quá `max_attempts` lần. Đúng mã → ghi số (đã mã hóa + băm) lên tài khoản.
 */
export async function verifyPhoneCode(
  db: Db,
  p: { userId: string; code: string; keys: PhoneKeys; now?: Date },
): Promise<VerifyPhoneResult> {
  const now = p.now ?? new Date();
  await assertFeature(db, "phone_verification");
  const rules = await getPhoneRules(db);
  const rl = await hitRateLimit(db, {
    key: rateLimitKey("phone-verify-user", p.userId),
    limit: rules.verify_per_user_per_10min,
    windowSeconds: 600,
    now,
  });
  if (!rl.allowed) throw tooMany("Bạn thử hơi nhiều lần. Chờ một chút rồi thử lại nhé.");

  const row = await db.phoneVerification.findUnique({ where: { userId: p.userId } });
  if (!row || row.expiresAt <= now) {
    if (row) await db.phoneVerification.deleteMany({ where: { userId: p.userId } });
    throw new DomainError("BAD_REQUEST", "Mã đã hết hạn. Xin mã mới nhé.", "PHONE_CODE_EXPIRED");
  }
  const bumped = await db.phoneVerification.updateMany({
    where: { userId: p.userId, codeHash: row.codeHash, attempts: { lt: rules.max_attempts } },
    data: { attempts: { increment: 1 } },
  });
  if (bumped.count === 0) {
    await db.phoneVerification.deleteMany({ where: { userId: p.userId, codeHash: row.codeHash } });
    throw new DomainError("TOO_MANY_REQUESTS", "Bạn nhập sai quá nhiều lần. Xin mã mới nhé.", "PHONE_TOO_MANY_ATTEMPTS");
  }
  const given = Buffer.from(hashPhoneCode(p.keys, p.userId, p.code), "hex");
  const want = Buffer.from(row.codeHash, "hex");
  if (given.length !== want.length || !timingSafeEqual(given, want)) {
    const left = Math.max(0, rules.max_attempts - row.attempts - 1);
    throw new DomainError(
      "BAD_REQUEST",
      left > 0 ? `Mã chưa đúng. Bạn còn ${left} lần thử.` : "Mã chưa đúng. Xin mã mới nhé.",
      "PHONE_CODE_INVALID",
      { attemptsLeft: left },
    );
  }

  const taken = () => new DomainError("CONFLICT", "Số này đã được dùng cho một tài khoản khác.", "PHONE_TAKEN");
  try {
    return await withTx(db, async (tx) => {
      // Mã đúng thì lượt chờ nào cũng kết thúc ở đây (kể cả khi số đã thuộc người khác).
      await tx.phoneVerification.deleteMany({ where: { userId: p.userId } });
      const other = await tx.user.findFirst({ where: { phoneHash: row.phoneHash, id: { not: p.userId } }, select: { id: true } });
      if (other) return null;
      const r = await tx.user.updateMany({
        where: { id: p.userId, deletedAt: null, phoneVerifiedAt: null },
        data: { phoneE164Enc: row.phoneE164Enc, phoneHash: row.phoneHash, phoneVerifiedAt: now },
      });
      if (r.count === 0) throw new DomainError("CONFLICT", "Bạn đã xác thực số điện thoại rồi.", "PHONE_ALREADY_VERIFIED");
      return { verified: true as const, maskedPhone: masked(p.keys, row.phoneE164Enc), verifiedAt: now };
    }).then((res) => {
      if (!res) throw taken();
      return res;
    });
  } catch (e) {
    // Hai tài khoản xác thực cùng một số trong cùng tích tắc: ràng buộc UNIQUE(phone_hash) chặn người đến sau.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      await db.phoneVerification.deleteMany({ where: { userId: p.userId } });
      throw taken();
    }
    throw e;
  }
}

/** Cron (cleanupTransient): xóa lượt xác thực đã hết hạn. */
export async function cleanupPhoneVerifications(db: Db, p: { now?: Date } = {}): Promise<{ deleted: number }> {
  const r = await db.phoneVerification.deleteMany({ where: { expiresAt: { lt: p.now ?? new Date() } } });
  return { deleted: r.count };
}
