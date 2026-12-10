/**
 * "Sổ tay thám hiểm" — lớp trò chơi nhẹ: bạn đồng hành (D101) và thẻ nhân vật (D102).
 * Dữ liệu áo khoác huy hiệu ở profile.patches (D104), bản đồ đường mòn ở skill.map (D105).
 */
import { chooseCompanion, getMyCharacter, getMyCompanion, renameCompanion } from "@skillverse/domain";
import { companionChooseInput, companionRenameInput } from "@skillverse/validation";
import { protectedProcedure, router } from "../trpc";

export const companionRouter = router({
  /**
   * Bạn đồng hành của tôi, null khi chưa chọn. Trả { species, speciesName, name, stage (1–5), mood, accessories[],
   * milestonesDone, nextStageAt, chosenAt }. `stage` / `mood` / `accessories` đều suy ra từ mốc đã làm — không lưu,
   * không có tâm trạng tiêu cực. Bản gọn { species, name, stage, mood, accessories } cũng có ở profile.me / byHandle.
   */
  me: protectedProcedure.query(({ ctx }) => getMyCompanion(ctx.db, { userId: ctx.user.id })),

  /**
   * Chọn hoặc đổi bạn đồng hành (đổi thoải mái, không mất gì). `species` ∈ COMPANION_SPECIES; `name` ≤ 20 ký tự
   * (chữ, số, khoảng trắng, gạch nối): bỏ qua = giữ tên cũ, null / "" = xóa tên. Trả như companion.me.
   */
  choose: protectedProcedure
    .input(companionChooseInput)
    .mutation(({ ctx, input }) => chooseCompanion(ctx.db, { userId: ctx.user.id, species: input.species, name: input.name })),

  /** Đặt lại / xóa tên (null hoặc ""). Chưa chọn bạn đồng hành → PRECONDITION_FAILED. Trả như companion.me. */
  rename: protectedProcedure
    .input(companionRenameInput)
    .mutation(({ ctx, input }) => renameCompanion(ctx.db, { userId: ctx.user.id, name: input.name })),
});

export const characterRouter = router({
  /**
   * Thẻ nhân vật của tôi: { stats: [{ categorySlug, categoryName, done, verified, total, score 0–100 }],
   * class: { key, title, primaryCategory, secondaryCategory }, journey: { skillsStarted, milestonesDone, verifiedCount,
   * weeksPracticed } }. Cùng dữ liệu nằm ở `character` của profile.me / profile.byHandle. Không xếp hạng với người khác.
   */
  me: protectedProcedure.query(({ ctx }) => getMyCharacter(ctx.db, { userId: ctx.user.id })),
});
