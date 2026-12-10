/**
 * Nhóm tuổi (chỉ lưu nhóm, không lưu năm sinh) và lỗi tuổi từ máy chủ.
 * - `AGE_REQUIRED`: chưa có nhóm tuổi → hỏi năm sinh ngay tại chỗ.
 * - `AGE_RESTRICTED`: dưới 16 tuổi → giải thích nhẹ nhàng (vẫn học, đánh dấu mốc, lưu được).
 */
export type AgeBand = "u16" | "16_17" | "18p" | null;

export function asAgeBand(v: unknown): AgeBand {
  return v === "u16" || v === "16_17" || v === "18p" ? v : null;
}

/** Danh sách năm sinh cho ô chọn: mới nhất trước, lùi 100 năm. Không đánh dấu ngưỡng nào. */
export function birthYears(currentYear: number): number[] {
  return Array.from({ length: 100 }, (_, i) => currentYear - 5 - i);
}

type Loose = { message?: unknown; data?: Record<string, unknown> | null; shape?: { data?: Record<string, unknown> | null } | null };

/** Đọc mã lỗi miền từ lỗi tRPC (data.domainCode / data.reason / data.code) hoặc từ chính thông điệp. */
export function ageErrorOf(e: unknown): "required" | "restricted" | null {
  if (!e || typeof e !== "object") return null;
  const err = e as Loose;
  const data = err.data ?? err.shape?.data ?? null;
  const candidates = [data?.domainCode, data?.reason, data?.code, data?.appCode, err.message];
  for (const c of candidates) {
    if (typeof c !== "string") continue;
    if (c.includes("AGE_REQUIRED")) return "required";
    if (c.includes("AGE_RESTRICTED")) return "restricted";
  }
  return null;
}
