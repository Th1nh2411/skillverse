/**
 * "Sổ tay thám hiểm" — lớp trò chơi nhẹ (D101–D106): bạn đồng hành, thẻ nhân vật, áo khoác huy hiệu, bản đồ đường mòn.
 * Danh sách loài / phụ kiện / tâm trạng định nghĩa MỘT lần ở đây; UI vẽ SVG theo khóa.
 */
import { z } from "zod";

const handleSchema = z.string().regex(/^[a-z0-9_]{3,30}$/, "Tên người dùng không hợp lệ");

// ---------------------------------------------------------------------------
// Bạn đồng hành (D101)
// ---------------------------------------------------------------------------

/** Loài bạn đồng hành — khớp CHECK companions.species (migration 0018). */
export const COMPANION_SPECIES = ["tac_ke", "cu_meo", "soc", "rua", "chon", "ech"] as const;
export const companionSpecies = z.enum(COMPANION_SPECIES);
export type CompanionSpecies = z.infer<typeof companionSpecies>;

export const COMPANION_SPECIES_NAMES: Record<CompanionSpecies, string> = {
  tac_ke: "Tắc kè",
  cu_meo: "Cú mèo",
  soc: "Sóc",
  rua: "Rùa",
  chon: "Chồn",
  ech: "Ếch",
};

/** Tâm trạng — KHÔNG có tâm trạng tiêu cực (không đói, không buồn, không "nhớ bạn"). */
export const COMPANION_MOODS = ["celebrating", "resting", "idle"] as const;
export type CompanionMood = (typeof COMPANION_MOODS)[number];

/** Số giai đoạn lớn lên (1..5). */
export const COMPANION_MAX_STAGE = 5;

/** Phụ kiện trang trí (suy ra từ thành tích, không mua bán). */
export const COMPANION_ACCESSORIES = ["khan_sang_lap", "la_ban", "tui_kim_chi", "mu_ao_thuat", "bang_tran"] as const;
export type CompanionAccessory = (typeof COMPANION_ACCESSORIES)[number];

export const COMPANION_ACCESSORY_NAMES: Record<CompanionAccessory, string> = {
  khan_sang_lap: "Khăn sáng lập",
  la_ban: "La bàn",
  tui_kim_chi: "Túi kim chỉ",
  mu_ao_thuat: "Mũ ảo thuật",
  bang_tran: "Băng trán",
};

export const COMPANION_NAME_MAX = 20;

/** Gộp khoảng trắng thừa, chuẩn hóa Unicode (NFC) để đếm ký tự tiếng Việt đúng. */
export function normalizeCompanionName(raw: string): string {
  return raw.normalize("NFC").replace(/\s+/g, " ").trim();
}

/**
 * Tên bạn đồng hành: 1–20 ký tự, chỉ chữ (mọi ngôn ngữ), số, khoảng trắng, gạch nối, nháy đơn. Vì không nhận dấu
 * chấm / gạch chéo / ngoặc nhọn / @ nên không thể chứa liên kết, HTML hay địa chỉ email.
 */
export const companionName = z
  .string()
  .max(100)
  .transform(normalizeCompanionName)
  .pipe(
    z
      .string()
      .min(1, "Tên cần ít nhất 1 ký tự")
      .max(COMPANION_NAME_MAX, `Tên tối đa ${COMPANION_NAME_MAX} ký tự`)
      .regex(/^[\p{L}\p{M}\p{N} '-]+$/u, "Tên chỉ gồm chữ, số, khoảng trắng và gạch nối")
      .refine((s) => /[\p{L}\p{N}]/u.test(s), "Tên cần có chữ hoặc số"),
  );

/** companion.choose — chọn / đổi loài. `name`: bỏ qua = giữ tên cũ; null hoặc "" = xóa tên. */
export const companionChooseInput = z.object({
  species: companionSpecies,
  name: z.union([companionName, z.literal(""), z.null()]).optional(),
});
export type CompanionChooseInput = z.infer<typeof companionChooseInput>;

/** companion.rename — null hoặc "" = xóa tên. */
export const companionRenameInput = z.object({ name: z.union([companionName, z.literal(""), z.null()]) });
export type CompanionRenameInput = z.infer<typeof companionRenameInput>;

// ---------------------------------------------------------------------------
// Áo khoác huy hiệu (D104)
// ---------------------------------------------------------------------------

export const PATCHES_PAGE_MAX = 30;
/** profile.patches — con trỏ mờ do server trả; mỗi trang tối đa 30 kỹ năng (mỗi kỹ năng ≤ 5 huy hiệu). */
export const profilePatchesInput = z.object({
  handle: handleSchema,
  cursor: z.string().max(300).optional(),
  limit: z.number().int().min(1).max(PATCHES_PAGE_MAX).default(12),
});
export type ProfilePatchesInput = z.infer<typeof profilePatchesInput>;

export const PATCH_STATES = ["verified", "self"] as const;
export type PatchState = (typeof PATCH_STATES)[number];
