import { getSkillDetail, getSkillMap, getSkillTree, listCategories, listLearners, listSkills, searchSkills } from "@skillverse/domain";
import { skillDetailInput, skillLearnersInput, skillListInput, skillSearchInput, skillTreeInput } from "@skillverse/validation";
import { signSkillDetail } from "../tipMedia";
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

  /**
   * Bản đồ đường mòn (D105) — CÔNG KHAI: mọi danh mục thành "vùng" { slug, name, skills, trails, unlockedCount, totalCount };
   * mỗi kỹ năng { slug, name, rarity, x, y (0–1, tất định theo slug + cạnh), depth, prerequisites, selfLevel,
   * verifiedLevel, maxLevel, state, unlocked }. Trạng thái theo người xem lấy từ cùng logic với skill.tree; khách nhận
   * selfLevel = verifiedLevel = 0 (bản của khách được giữ 60 giây).
   */
  map: publicProcedure.query(({ ctx }) => getSkillMap(ctx.db, { userId: ctx.user?.id ?? null })),

  /** Danh mục + số kỹ năng đang hoạt động. */
  categories: publicProcedure.query(({ ctx }) => listCategories(ctx.db)),

  /** Danh sách kỹ năng đang hoạt động (theo danh mục nếu có), nhiều người đạt trước. Trả { items, nextCursor }. */
  list: publicProcedure
    .input(skillListInput)
    .query(({ ctx, input }) => listSkills(ctx.db, { categorySlug: input.categorySlug, cursor: input.cursor, limit: input.limit })),

  /** Chi tiết kỹ năng: 5 cấp + tiêu chí phiên bản hiện tại, thống kê, đề xuất sửa tiêu chí. */
  detail: publicProcedure
    .input(skillDetailInput)
    .query(async ({ ctx, input }) =>
      // D82: kèm tipCount, levels[].tipCount và topTips (tối đa 3 mẹo, media là URL ký).
      signSkillDetail(ctx.storage, await getSkillDetail(ctx.db, { slug: input.slug, userId: ctx.user?.id ?? null })),
    ),

  /**
   * "Đang học kỹ năng này" (D83): người đang theo / luyện kỹ năng, hoạt động gần nhất trước. CÔNG KHAI.
   * Trả { items: [{ handle, displayName, avatarUrl, isFounding, selfLevel, selfLevelTitle, verifiedCount, followedByMe, isMe }],
   * nextCursor, total }. Không liệt kê người dưới 16 tuổi, người đã tắt hiển thị, tài khoản bị xóa / hạn chế / xử phạt.
   * Theo dõi một người trong danh sách: social.follow({ handle }).
   */
  learners: publicProcedure.input(skillLearnersInput).query(({ ctx, input }) =>
    listLearners(ctx.db, {
      skillSlug: input.skillSlug,
      viewerId: ctx.user?.id ?? null,
      cursor: input.cursor,
      limit: input.limit,
    }),
  ),

  /** Tìm kỹ năng theo tên/slug. */
  search: publicProcedure.input(skillSearchInput).query(({ ctx, input }) => searchSkills(ctx.db, input)),
});
