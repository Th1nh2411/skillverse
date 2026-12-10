/** Giai đoạn tăng trưởng: analytics tự lưu, nhóm tuổi, khách xem, đồng bộ mốc của khách, đăng nhập bằng mã. */
import { z } from "zod";
import { SERVER_ONLY_EVENTS } from "./notify";

// ---------------------------------------------------------------------------
// Analytics (D80)
// ---------------------------------------------------------------------------

/** Tên sự kiện được phép — mọi tên khác bị từ chối. */
export const ANALYTICS_EVENTS = [
  "guest_landing",
  "skill_view",
  "guest_tick",
  "signup_wall_shown",
  "login_start",
  "login_complete",
  "onboarding_complete",
  "milestone_check",
  "proof_submit",
  "resubmit_after_fail",
  "save",
  "share",
  "inapp_browser_detected",
  "inapp_escape_click",
  "install_prompt",
  // D82: mẹo nhanh — tip_create / tip_save do server ghi, tip_view do client gửi.
  "tip_create",
  "tip_view",
  "tip_save",
  // D92–D94: vòng quay lại. push_prompt_shown / push_granted / push_denied do client gửi; bốn sự kiện còn lại chỉ
  // server ghi (SERVER_ONLY_EVENTS trong notify.ts — analytics.track từ chối).
  "push_prompt_shown",
  "push_granted",
  "push_denied",
  "email_sent",
  "email_unsubscribe",
  "push_sent",
  "reaction_received",
  // D95–D97: nhịp tuần + tổng kết — đều do server ghi (recap_view của thẻ chia sẻ công khai do client gửi).
  "practice_checkin",
  "rhythm_week_done",
  "recap_view",
  "recap_share",
  // D101 / D102: companion_choose do server ghi (lần đầu chọn / đổi loài), character_view do client gửi.
  "companion_choose",
  "character_view",
  // D109: tổ đội — cả bốn đều do server ghi.
  "squad_create",
  "squad_join",
  "squad_cheer",
  "squad_week_done",
] as const;
export const analyticsEventName = z.enum(ANALYTICS_EVENTS);
export type AnalyticsEventName = z.infer<typeof analyticsEventName>;

/** Id ẩn danh do client sinh ngẫu nhiên (vd. crypto.randomUUID()), lưu ở localStorage. Không gắn danh tính. */
export const anonId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "anonId không hợp lệ");

export const ANALYTICS_PROPS_MAX_BYTES = 1024;
const PROP_KEY = /^[a-z][a-zA-Z0-9_]{0,39}$/;
const MAX_PROP_KEYS = 20;
const MAX_PROP_STRING = 200;
/** Khóa thường mang dữ liệu cá nhân — luôn bị bỏ. */
const DENIED_KEYS = new Set([
  "email",
  "handle",
  "username",
  "name",
  "displayname",
  "display_name",
  "fullname",
  "full_name",
  "phone",
  "userid",
  "user_id",
  "token",
  "password",
  "birthyear",
  "birth_year",
  "address",
  "ip",
]);
const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const HANDLE_LIKE = /(^|\s)@[A-Za-z0-9_]{2,}/;
const PHONE_LIKE = /(?:\+?\d[\s.-]?){9,}/;

/**
 * Lọc props: chỉ giữ giá trị nguyên thủy (chuỗi ngắn / số / boolean / null) với khóa hợp lệ;
 * BỎ khóa nhạy cảm và mọi chuỗi trông như email, @handle hay số điện thoại.
 */
export function sanitizeEventProps(raw: Record<string, unknown>): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (n >= MAX_PROP_KEYS) break;
    if (!PROP_KEY.test(k) || DENIED_KEYS.has(k.toLowerCase())) continue;
    if (typeof v === "string") {
      if (v.length > MAX_PROP_STRING || EMAIL_LIKE.test(v) || HANDLE_LIKE.test(v) || PHONE_LIKE.test(v)) continue;
      out[k] = v;
    } else if (typeof v === "number") {
      if (!Number.isFinite(v)) continue;
      out[k] = v;
    } else if (typeof v === "boolean" || v === null) {
      out[k] = v;
    } else continue;
    n += 1;
  }
  return out;
}

export const analyticsProps = z
  .record(z.string(), z.unknown())
  .refine((p) => new TextEncoder().encode(JSON.stringify(p)).length <= ANALYTICS_PROPS_MAX_BYTES, "props tối đa 1 KB")
  .transform(sanitizeEventProps);

/** analytics.track (công khai). */
export const analyticsTrackInput = z.object({
  name: analyticsEventName.refine((n) => !(SERVER_ONLY_EVENTS as readonly string[]).includes(n), "Sự kiện này chỉ server được ghi"),
  props: analyticsProps.optional(),
  anonId,
});
export type AnalyticsTrackInput = z.infer<typeof analyticsTrackInput>;

/** admin.metrics — số tuần ISO gần nhất (kể cả tuần hiện tại). */
export const adminMetricsInput = z.object({ weeks: z.number().int().min(1).max(26).default(8) }).default({ weeks: 8 });
export type AdminMetricsInput = z.infer<typeof adminMetricsInput>;

// ---------------------------------------------------------------------------
// Nhóm tuổi (D78)
// ---------------------------------------------------------------------------

export const AGE_BANDS = ["u16", "16_17", "18p"] as const;
export const ageBand = z.enum(AGE_BANDS);
export type AgeBand = z.infer<typeof ageBand>;

/** user.setBirthYear — server chỉ lưu nhóm tuổi, KHÔNG lưu năm sinh. Cận trên theo năm hiện tại kiểm ở domain. */
export const setBirthYearInput = z.object({
  year: z.number().int("Năm sinh không hợp lệ").min(1900, "Năm sinh không hợp lệ").max(2100, "Năm sinh không hợp lệ"),
});
export type SetBirthYearInput = z.infer<typeof setBirthYearInput>;

// ---------------------------------------------------------------------------
// Khách xem (D79)
// ---------------------------------------------------------------------------

const slugSchema = z.string().regex(/^[a-z0-9-]{2,80}$/, "Mã không hợp lệ");

/** skill.list — kỹ năng đang hoạt động (theo danh mục nếu có), nhiều người đạt trước. */
export const skillListInput = z
  .object({
    categorySlug: slugSchema.optional(),
    cursor: z.string().min(1).max(500).optional(),
    limit: z.number().int().min(1).max(50).default(30),
  })
  .default({ limit: 30 });
export type SkillListInput = z.infer<typeof skillListInput>;

/** feed.public — bài công khai mới nhất; con trỏ mờ do server trả. */
export const publicFeedInput = z
  .object({ cursor: z.string().min(1).max(500).optional(), limit: z.number().int().min(1).max(50).default(20) })
  .default({ limit: 20 });
export type PublicFeedInput = z.infer<typeof publicFeedInput>;

/**
 * milestone.syncGuest — các mốc khách đã tick trước khi đăng nhập (localStorage).
 * Tối đa 100 mốc mỗi lần gọi; server tự chia lô (domain GUEST_SYNC_CHUNK) nên client không cần chia.
 */
export const GUEST_SYNC_MAX = 100;
export const milestoneSyncGuestInput = z.object({
  skillLevelIds: z.array(z.uuid()).max(GUEST_SYNC_MAX, `Tối đa ${GUEST_SYNC_MAX} mốc`),
});
export type MilestoneSyncGuestInput = z.infer<typeof milestoneSyncGuestInput>;

// ---------------------------------------------------------------------------
// Đăng nhập (D81)
// ---------------------------------------------------------------------------

/** POST /api/auth/email-code */
export const emailCodeVerifyInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Email không hợp lệ").max(254)),
  code: z.string().trim().regex(/^\d{6}$/, "Mã gồm 6 chữ số"),
});
export type EmailCodeVerifyInput = z.infer<typeof emailCodeVerifyInput>;

/** POST /api/auth/google-one-tap — `credential` là ID token (JWT) do Google Identity Services trả. */
export const googleOneTapInput = z.object({
  credential: z.string().min(20).max(4096).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, "credential không hợp lệ"),
});
export type GoogleOneTapInput = z.infer<typeof googleOneTapInput>;
