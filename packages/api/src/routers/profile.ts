import { getProfile, listUserSkills } from "@skillverse/domain";
import { profileByHandleInput } from "@skillverse/validation";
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
});
