/** Giai đoạn 3 — vòng quay lại: ghi nhanh buổi luyện (D95), tổng kết tháng / năm + thẻ chia sẻ (D97). */
import { z } from "zod";

/** Ghi chú buổi luyện — hằng số form trùng CHECK trong SQL (như D45). */
export const PRACTICE_NOTE_MAX = 140;

/** practice.checkIn — "hôm nay mình có luyện". Ghi chú riêng tư, tùy chọn. */
export const practiceCheckInInput = z.object({
  skillId: z.uuid(),
  note: z.string().trim().max(PRACTICE_NOTE_MAX, `Ghi chú tối đa ${PRACTICE_NOTE_MAX} ký tự`).optional(),
});
export type PracticeCheckInInput = z.infer<typeof practiceCheckInInput>;

/** practice.recent — các buổi luyện gần đây của chính mình. */
export const practiceRecentInput = z.object({ limit: z.number().int().min(1).max(30).default(20) }).default({ limit: 20 });
export type PracticeRecentInput = z.infer<typeof practiceRecentInput>;

/** recap.month / recap.createShare / recap.revokeShare — `month` bỏ trống hoặc null = tổng kết cả năm. */
export const recapPeriodInput = z.object({
  year: z.number().int().min(2020).max(2200),
  month: z.number().int().min(1).max(12).nullish(),
});
export type RecapPeriodInput = z.infer<typeof recapPeriodInput>;

/** recap.shareCard (công khai) — mã mờ do recap.createShare trả. */
export const recapShareCardInput = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/, "Mã chia sẻ không hợp lệ") });
export type RecapShareCardInput = z.infer<typeof recapShareCardInput>;
