/** Tiến độ cá nhân: tự đánh dấu mốc (D73) và mục đã lưu (D74). Chỉ thao tác trên dữ liệu của chính người dùng. */
import { checkMilestone, listSaveCollections, listSaved, syncGuestMilestones, toggleSave, uncheckMilestone } from "@skillverse/domain";
import { milestoneCheckInput, milestoneSyncGuestInput, savedListInput, saveToggleInput } from "@skillverse/validation";
import { signSaved } from "../tipMedia";
import { protectedProcedure, router } from "../trpc";

export const milestoneRouter = router({
  /** Tự đánh dấu xong một mốc (theo thứ tự; không XP; không đổi level đã xác thực). */
  check: protectedProcedure
    .input(milestoneCheckInput)
    .mutation(({ ctx, input }) => checkMilestone(ctx.db, { userId: ctx.user.id, skillLevelId: input.skillLevelId })),

  /** Bỏ đánh dấu mốc tự đánh dấu cao nhất (không bỏ được mốc đã xác thực). */
  uncheck: protectedProcedure
    .input(milestoneCheckInput)
    .mutation(({ ctx, input }) => uncheckMilestone(ctx.db, { userId: ctx.user.id, skillLevelId: input.skillLevelId })),

  /**
   * Sau khi đăng nhập: áp dụng các mốc khách đã tick (tối đa 20) theo thứ tự mốc; mốc không hợp lệ / sai thứ tự
   * bị bỏ qua lặng lẽ. Trả { applied } = số mốc mới được đánh dấu.
   */
  syncGuest: protectedProcedure
    .input(milestoneSyncGuestInput)
    .mutation(({ ctx, input }) => syncGuestMilestones(ctx.db, { userId: ctx.user.id, skillLevelIds: input.skillLevelIds })),
});

export const saveRouter = router({
  /** Bật/tắt lưu. Trả { saved } — với bài viết / mẹo kèm `saveCount` (số lượt lưu mới, D82). */
  toggle: protectedProcedure
    .input(saveToggleInput)
    .mutation(({ ctx, input }) => toggleSave(ctx.db, { userId: ctx.user.id, targetType: input.targetType, targetId: input.targetId })),

  /**
   * Mục đã lưu của tôi (mới nhất trước). Lọc tùy chọn `skillSlug` / `targetType`. Bài kind = "tip" có
   * `post.tip: { title, stepsCount, saveCount, milestone, thumb: { kind, url } | null }` (D82).
   */
  list: protectedProcedure.input(savedListInput).query(async ({ ctx, input }) =>
    signSaved(
      ctx.storage,
      await listSaved(ctx.db, {
        userId: ctx.user.id,
        cursor: input.cursor,
        limit: input.limit,
        skillSlug: input.skillSlug ?? null,
        targetType: input.targetType ?? null,
      }),
    ),
  ),

  /** "Bộ sưu tập theo kỹ năng" (D82): số mục đã lưu gom theo kỹ năng. Trả { collections, other, total }. */
  collections: protectedProcedure.query(({ ctx }) => listSaveCollections(ctx.db, { userId: ctx.user.id })),
});
