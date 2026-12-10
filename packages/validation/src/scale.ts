/**
 * Giai đoạn 4 (D108–D115): cờ tính năng, tổ đội 2–5 người, xác thực số điện thoại.
 * Mọi thứ ở đây nằm sau cờ `app_config.features` — tắt cờ thì không thủ tục nào đổi hành vi.
 */
import { z } from "zod";
import { cleanTipLine } from "./tips";

// ---------------------------------------------------------------------------
// Cờ tính năng (D108)
// ---------------------------------------------------------------------------

/** Cờ biên tập viên bật / tắt được (lưu ở app_config.features). */
export const EDITABLE_FEATURES = ["groups", "phone_verification"] as const;
export const editableFeature = z.enum(EDITABLE_FEATURES);
export type EditableFeature = z.infer<typeof editableFeature>;

/** Cờ hiệu lực trả cho UI (`app.features`). Hai cờ đăng nhập tự bật khi có khóa môi trường — không sửa qua API. */
export type FeatureFlags = {
  groups: boolean;
  phone_verification: boolean;
  zalo_login: boolean;
  facebook_login: boolean;
};

/** admin.setFeature */
export const setFeatureInput = z.object({ key: editableFeature, value: z.boolean() });
export type SetFeatureInput = z.infer<typeof setFeatureInput>;

// ---------------------------------------------------------------------------
// Tổ đội (D109)
// ---------------------------------------------------------------------------

export const SQUAD_NAME_MAX = 30;

/** Gộp khoảng trắng, bỏ ký tự vô hình / điều khiển, chuẩn hóa NFC (cùng bộ lọc với tiêu đề mẹo). */
export function normalizeSquadName(raw: string): string {
  return cleanTipLine(raw);
}

/**
 * Tên tổ: 1–30 ký tự, chỉ chữ (mọi ngôn ngữ), số, khoảng trắng, gạch nối, nháy đơn, chấm than, dấu &.
 * Không nhận dấu chấm / gạch chéo / ngoặc nhọn / @ nên không thể chứa liên kết, HTML hay địa chỉ email.
 */
export const squadName = z
  .string()
  .max(120)
  .transform(normalizeSquadName)
  .pipe(
    z
      .string()
      .min(1, "Tên tổ cần ít nhất 1 ký tự")
      .max(SQUAD_NAME_MAX, `Tên tổ tối đa ${SQUAD_NAME_MAX} ký tự`)
      .regex(/^[\p{L}\p{M}\p{N} '!&-]+$/u, "Tên tổ chỉ gồm chữ, số, khoảng trắng và gạch nối")
      .refine((s) => /[\p{L}\p{N}]/u.test(s), "Tên tổ cần có chữ hoặc số"),
  );

/** Mã mời mờ (base64url của 18 byte ngẫu nhiên). Liên kết mời CHỈ chứa mã này. */
export const squadInviteCode = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "Mã mời không hợp lệ");

export const SQUAD_CHEER_KINDS = ["cheer", "nudge"] as const;
export const squadCheerKind = z.enum(SQUAD_CHEER_KINDS);
export type SquadCheerKind = z.infer<typeof squadCheerKind>;

export const squadCreateInput = z.object({ skillId: z.uuid(), name: squadName });
export const squadJoinInput = z.object({ inviteCode: squadInviteCode });
export const squadIdInput = z.object({ squadId: z.uuid() });
/** squad.get — theo đề bài nhận `{ id }`. */
export const squadGetInput = z.object({ id: z.uuid() });
export const squadRenameInput = z.object({ squadId: z.uuid(), name: squadName });
export const squadCheerInput = z.object({ squadId: z.uuid(), toUserId: z.uuid(), kind: squadCheerKind });
export type SquadCreateInput = z.infer<typeof squadCreateInput>;
export type SquadCheerInput = z.infer<typeof squadCheerInput>;

// ---------------------------------------------------------------------------
// Số điện thoại (D111)
// ---------------------------------------------------------------------------

/**
 * Chuẩn hóa số DI ĐỘNG Việt Nam về E.164 (`+84xxxxxxxxx`). Nhận `0xxxxxxxxx`, `84xxxxxxxxx`, `+84xxxxxxxxx`, kèm khoảng
 * trắng / chấm / gạch / ngoặc. Sau mã nước phải là 9 chữ số bắt đầu bằng 3, 5, 7, 8 hoặc 9 (đầu số di động hiện hành).
 * Số nước ngoài, số bàn, số thiếu / thừa chữ số → null.
 */
export function normalizeVnPhone(raw: string): string | null {
  const s = raw.trim().replace(/[\s.\-()]/g, "");
  let national: string;
  if (s.startsWith("+84")) national = s.slice(3);
  else if (s.startsWith("84") && s.length === 11) national = s.slice(2);
  else if (s.startsWith("0")) national = s.slice(1);
  else return null;
  return /^[35789]\d{8}$/.test(national) ? `+84${national}` : null;
}

/** Bản che để hiện cho CHÍNH CHỦ: chỉ lộ 3 số cuối — `•••• ••• 123`. */
export function maskPhone(e164: string): string {
  return `•••• ••• ${e164.slice(-3)}`;
}

export const PHONE_CODE_LENGTH = 6;

/** phone.start — số được chuẩn hóa ngay ở schema; số không hợp lệ → lỗi Zod (BAD_REQUEST). */
export const phoneStartInput = z.object({
  phone: z
    .string()
    .max(24)
    .transform((v, ctx) => {
      const n = normalizeVnPhone(v);
      if (!n) {
        ctx.addIssue({ code: "custom", message: "Nhập số di động Việt Nam, ví dụ 0912 345 678." });
        return z.NEVER;
      }
      return n;
    }),
});
export type PhoneStartInput = z.infer<typeof phoneStartInput>;

/** phone.verify — đúng 6 chữ số (bỏ khoảng trắng người dùng dán kèm). */
export const phoneVerifyInput = z.object({
  code: z
    .string()
    .max(16)
    .transform((v) => v.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Mã gồm 6 chữ số")),
});
export type PhoneVerifyInput = z.infer<typeof phoneVerifyInput>;
