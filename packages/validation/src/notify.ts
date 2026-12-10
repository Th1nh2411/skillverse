/** D89–D94: tùy chọn thông báo, web push, hủy nhận email. */
import { z } from "zod";

const hour = z.number().int().min(0).max(23);

/** Giờ yên lặng theo giờ Việt Nam; startHour = endHour → không có giờ yên lặng. */
export const quietHoursInput = z.object({ startHour: hour, endHour: hour });

/**
 * user.updateNotificationPrefs — chỉ đổi trường được truyền (ít nhất một trường).
 * `quietHours: null` = quay về giờ yên lặng mặc định của hệ thống.
 */
export const updateNotificationPrefsInput = z
  .object({
    emailActivity: z.boolean().optional(),
    emailDigest: z.boolean().optional(),
    pushEnabled: z.boolean().optional(),
    quietHours: quietHoursInput.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Chưa có thay đổi nào");
export type UpdateNotificationPrefsInput = z.infer<typeof updateNotificationPrefsInput>;

/** Khóa base64url của PushSubscription (p256dh ≈ 87 ký tự, auth ≈ 22 ký tự). */
const b64url = (min: number, max: number) => z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/, "Khóa không hợp lệ").min(min).max(max);
const pushEndpoint = z
  .string()
  .max(2048)
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "Endpoint không hợp lệ");

/** push.subscribe — đúng dạng `PushSubscription.toJSON()` của trình duyệt (bỏ qua expirationTime). */
export const pushSubscribeInput = z.object({
  endpoint: pushEndpoint,
  keys: z.object({ p256dh: b64url(40, 200), auth: b64url(8, 100) }),
  /** navigator.userAgent (cắt còn 200 ký tự) — chỉ để người dùng nhận ra thiết bị. */
  ua: z.string().max(400).optional(),
});
export type PushSubscribeInput = z.infer<typeof pushSubscribeInput>;

/** push.unsubscribe */
export const pushUnsubscribeInput = z.object({ endpoint: pushEndpoint });
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeInput>;

/** Token hủy nhận trong `/api/email/unsubscribe?t=…` (mờ, đã ký). */
export const unsubscribeToken = z.string().regex(/^[A-Za-z0-9_-]{20,200}$/);

/**
 * Sự kiện analytics chỉ server được ghi — `analytics.track` từ chối (client không thể giả số email / push đã gửi).
 */
export const SERVER_ONLY_EVENTS = [
  "email_sent",
  "email_unsubscribe",
  "push_sent",
  "reaction_received",
  "squad_create",
  "squad_join",
  "squad_cheer",
  "squad_week_done",
] as const;
