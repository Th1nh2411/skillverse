/** Đọc lỗi tRPC phía trình duyệt: mã `reason` của DomainError và lỗi Zod theo trường (xem errorFormatter ở packages/api). */
type Loose = {
  message?: unknown;
  data?: { reason?: unknown; details?: unknown; zodError?: { formErrors?: string[]; fieldErrors?: Record<string, string[] | undefined> } | null } | null;
};

/** Mã máy ổn định: AGE_REQUIRED, TIP_DAILY_LIMIT, TIP_MEDIA_INVALID, RATE_LIMITED, FEEDBACK_REQUIRED… */
export function reasonOf(e: unknown): string | null {
  const r = (e as Loose | null)?.data?.reason;
  return typeof r === "string" ? r : null;
}

/** Số liệu kèm lỗi (`data.details`, D119) — ví dụ `{ attemptsLeft }` khi nhập sai mã. Không có → null. */
export function detailNumber(e: unknown, key: string): number | null {
  const d = (e as Loose | null)?.data?.details;
  const v = d && typeof d === "object" ? (d as Record<string, unknown>)[key] : null;
  return typeof v === "number" ? v : null;
}

/** Lỗi Zod theo trường (thông điệp đầu tiên của mỗi trường); {} nếu không phải lỗi Zod. */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  const z = (e as Loose | null)?.data?.zodError;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(z?.fieldErrors ?? {})) if (v?.[0]) out[k] = v[0];
  return out;
}

/** Một câu cho người dùng: lỗi Zod đầu tiên, hoặc thông điệp tiếng Việt của máy chủ, hoặc `fallback`. */
export function errorText(e: unknown, fallback: string): string {
  const z = (e as Loose | null)?.data?.zodError;
  if (z) return Object.values(z.fieldErrors ?? {}).find((v) => v?.[0])?.[0] ?? z.formErrors?.[0] ?? fallback;
  const m = (e as Loose | null)?.message;
  return typeof m === "string" && m && !m.startsWith("[") && !m.startsWith("{") ? m : fallback;
}
