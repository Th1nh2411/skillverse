import { getProfile, getProfilePatches, listUserSkills } from "@skillverse/domain";
import { profileByHandleInput, profilePatchesInput } from "@skillverse/validation";
import { protectedProcedure, publicProcedure, router } from "../trpc";

export const profileRouter = router({
  /** Hồ sơ của tôi. */
  me: protectedProcedure.query(({ ctx }) => getProfile(ctx.db, { userId: ctx.user.id, viewerId: ctx.user.id })),

  /**
   * Hồ sơ công khai theo handle (D79: khách xem được). Không email; bằng chứng đang chờ và nhóm tuổi chỉ chủ hồ sơ thấy;
   * hồ sơ người dưới 16 tuổi → NOT_FOUND với mọi người trừ chính họ và biên tập viên (D78).
   */
  byHandle: publicProcedure
    .input(profileByHandleInput)
    .query(({ ctx, input }) => getProfile(ctx.db, { handle: input.handle, viewerId: ctx.user?.id ?? null })),

  /** Toàn bộ kỹ năng cấp ≥ 1 của một người (đề nghị trao đổi "Bạn dạy / Họ dạy"). */
  skills: protectedProcedure
    .input(profileByHandleInput)
    .query(({ ctx, input }) => listUserSkills(ctx.db, { handle: input.handle, viewerId: ctx.user.id })),

  /**
   * Áo khoác huy hiệu (D104) — CÔNG KHAI: mọi mốc người này đã làm, gom theo kỹ năng, nhóm có huy hiệu mới nhất trước.
   * Trả { items: [{ skill: { slug, name, category, rarity, maxLevel }, verifiedCount, latestAt,
   * patches: [{ level, title, state: "verified" | "self", at }] }], nextCursor, totals: { skills, patches, verified } }.
   * Quyền xem như profile.byHandle (hồ sơ người dưới 16 tuổi → NOT_FOUND); bằng chứng đang chờ không bao giờ lộ ở đây.
   */
  patches: publicProcedure.input(profilePatchesInput).query(({ ctx, input }) =>
    getProfilePatches(ctx.db, { handle: input.handle, viewerId: ctx.user?.id ?? null, cursor: input.cursor, limit: input.limit }),
  ),
});
