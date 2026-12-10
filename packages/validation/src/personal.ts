import { z } from "zod";

/** milestone.check / milestone.uncheck — tự đánh dấu mốc (D73). */
export const milestoneCheckInput = z.object({ skillLevelId: z.uuid() });
export type MilestoneCheckInput = z.infer<typeof milestoneCheckInput>;

/** save.toggle — lưu bài viết / kỹ năng / bằng chứng (D74). */
export const saveTargetType = z.enum(["post", "skill", "proof"]);
export const saveToggleInput = z.object({ targetType: saveTargetType, targetId: z.uuid() });
export type SaveToggleInput = z.infer<typeof saveToggleInput>;

/** save.list — con trỏ mờ do server trả (gắn với bộ lọc đã dùng). */
export const savedListInput = z
  .object({
    cursor: z.string().max(500).optional(),
    limit: z.number().int().min(1).max(50).default(20),
    /** Chỉ mục thuộc một kỹ năng (bộ sưu tập theo kỹ năng, D82): chính kỹ năng đó + bài / mẹo / bằng chứng của nó. */
    skillSlug: z
      .string()
      .regex(/^[a-z0-9-]{2,80}$/, "Mã không hợp lệ")
      .optional(),
    /** Chỉ một loại mục. */
    targetType: saveTargetType.optional(),
  })
  .default({ limit: 20 });
export type SavedListInput = z.infer<typeof savedListInput>;
