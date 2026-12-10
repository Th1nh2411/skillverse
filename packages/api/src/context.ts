import { getPrisma, type PrismaClient, type UserStatus } from "@skillverse/db";
import type { AgeBand } from "@skillverse/validation";
import { getSessionUser, sessionTokenFromHeaders } from "./auth/session";
import type { PushSender, SmsProvider } from "@skillverse/domain";
import { getPushSender } from "./push";
import { getStorage, type Storage } from "./storage";

export type SessionUser = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isEditor: boolean;
  status: UserStatus;
  onboarded: boolean;
  /** Nhóm tuổi (D78): null = chưa khai → UI hỏi năm sinh trước khi đăng nội dung công khai. */
  ageBand: AgeBand | null;
};

export type Context = {
  db: PrismaClient;
  user: SessionUser | null;
  /** Kho video (S3/R2/MinIO). Test truyền bản giả. */
  storage: Storage;
  /**
   * IP người gọi sau proxy — CHỈ dùng (đã băm) làm khóa giới hạn tần suất đọc công khai (D87), không lưu thô.
   * null / thiếu = không biết (server component gọi thẳng caller, test) → không giới hạn theo IP.
   */
  ip?: string | null;
  /** D92: sender web push; null / thiếu = tính năng tắt (chưa cấu hình VAPID). Test truyền bản giả. */
  push?: PushSender | null;
  /** D111: kênh gửi mã xác thực số điện thoại. Thiếu = theo biến SMS_* ; null = tắt. Test truyền bản giả. */
  sms?: SmsProvider | null;
  /** D111: bí mật dẫn xuất khóa số điện thoại. Thiếu / null = PHONE_ENC_KEY, dự phòng AUTH_SECRET. Test truyền chuỗi cố định. */
  phoneSecret?: string | null;
};

/** IP đầu tiên trong `x-forwarded-for` (Vercel tự đặt, client không giả được), dự phòng `x-real-ip`. */
export function clientIpFromHeaders(headers: Headers): string | null {
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  return first(headers.get("x-forwarded-for")) ?? first(headers.get("x-real-ip"));
}

/** Storage tạo lười: chỉ đọc biến môi trường S3 khi thật sự dùng. */
const lazyStorage: Storage = {
  presignPut: (...a) => getStorage().presignPut(...a),
  presignGet: (...a) => getStorage().presignGet(...a),
  head: (...a) => getStorage().head(...a),
  sha256: (...a) => getStorage().sha256(...a),
  delete: (...a) => getStorage().delete(...a),
};

/** Tạo context khi đã biết người dùng (test, server caller). */
export async function createContext(opts: {
  user: SessionUser | null;
  db?: PrismaClient;
  storage?: Storage;
  ip?: string | null;
  push?: PushSender | null;
  sms?: SmsProvider | null;
  phoneSecret?: string | null;
}): Promise<Context> {
  return {
    db: opts.db ?? getPrisma(),
    user: opts.user,
    storage: opts.storage ?? lazyStorage,
    ip: opts.ip ?? null,
    push: opts.push === undefined ? getPushSender() : opts.push,
    sms: opts.sms,
    phoneSecret: opts.phoneSecret ?? null,
  };
}

/**
 * Tạo context từ request HTTP: phân giải người dùng từ cookie phiên Auth.js (web)
 * HOẶC header `Authorization: Bearer <session_token>` (mobile). Cùng một session_token.
 */
export async function createContextFromHeaders(
  headers: Headers,
  db: PrismaClient = getPrisma(),
  storage: Storage = lazyStorage,
): Promise<Context> {
  const user = await getSessionUser(db, sessionTokenFromHeaders(headers));
  return { db, user, storage, ip: clientIpFromHeaders(headers), push: getPushSender() };
}
