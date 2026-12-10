/** Giai đoạn 2 — mật độ cộng đồng: người đang học (D83), thành viên sáng lập (D84), quy tắc tại chỗ đăng (D86). */
import { z } from "zod";

const slugSchema = z.string().regex(/^[a-z0-9-]{2,80}$/, "Mã không hợp lệ");
const handleSchema = z.string().regex(/^[a-z0-9_]{3,30}$/, "Tên người dùng không hợp lệ");

/** skill.learners — con trỏ mờ do server trả; tối đa 30 người mỗi trang. */
export const LEARNERS_PAGE_MAX = 30;
export const skillLearnersInput = z.object({
  skillSlug: slugSchema,
  cursor: z.string().max(300).optional(),
  limit: z.number().int().min(1).max(LEARNERS_PAGE_MAX).default(20),
});
export type SkillLearnersInput = z.infer<typeof skillLearnersInput>;

/** user.updatePrivacy */
export const updatePrivacyInput = z.object({ showInLearners: z.boolean() });
export type UpdatePrivacyInput = z.infer<typeof updatePrivacyInput>;

/** admin.setFounding — chỉ định bằng userId HOẶC handle (đúng một trong hai). */
export const setFoundingInput = z
  .object({ userId: z.uuid().optional(), handle: handleSchema.optional(), value: z.boolean() })
  .refine((v) => (v.userId === undefined) !== (v.handle === undefined), {
    message: "Chọn người dùng bằng userId hoặc handle",
    path: ["handle"],
  });
export type SetFoundingInput = z.infer<typeof setFoundingInput>;

/** community.rules — nơi sắp đăng nội dung. */
export const RULES_CONTEXTS = ["comment", "video", "review", "tip", "message"] as const;
export const rulesContext = z.enum(RULES_CONTEXTS);
export type RulesContext = z.infer<typeof rulesContext>;
export const communityRulesInput = z.object({ context: rulesContext });
export type CommunityRulesInput = z.infer<typeof communityRulesInput>;
