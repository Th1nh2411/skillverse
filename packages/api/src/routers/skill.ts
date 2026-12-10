import { getSkillDetail, getSkillTree, listCategories, listSkills, searchSkills } from "@skillverse/domain";
import { skillDetailInput, skillListInput, skillSearchInput, skillTreeInput } from "@skillverse/validation";
import { publicProcedure, router } from "../trpc";

/**
 * Đọc công khai (D79): khách xem được; các trường theo người xem (level, selfLevel, saved, pendingProof...)
 * rỗng khi chưa đăng nhập.
 */

export const skillRouter = router({
  /** Cây kỹ năng một danh mục, trạng thái nút theo người xem. */
  tree: publicProcedure
    .input(skillTreeInput)
    .query(({ ctx, input }) => getSkillTree(ctx.db, { userId: ctx.user?.id ?? null, categorySlug: input.categorySlug })),

  /** Danh mục + số kỹ năng đang hoạt động. */
  categories: publicProcedure.query(({ ctx }) => listCategories(ctx.db)),

  /** Danh sách kỹ năng đang hoạt động (theo danh mục nếu có), nhiều người đạt trước. Trả { items, nextCursor }. */
  list: publicProcedure
    .input(skillListInput)
    .query(({ ctx, input }) => listSkills(ctx.db, { categorySlug: input.categorySlug, cursor: input.cursor, limit: input.limit })),

  /** Chi tiết kỹ năng: 5 cấp + tiêu chí phiên bản hiện tại, thống kê, đề xuất sửa tiêu chí. */
  detail: publicProcedure
    .input(skillDetailInput)
    .query(({ ctx, input }) => getSkillDetail(ctx.db, { slug: input.slug, userId: ctx.user?.id ?? null })),

  /** Tìm kỹ năng theo tên/slug. */
  search: publicProcedure.input(skillSearchInput).query(({ ctx, input }) => searchSkills(ctx.db, input)),
});
