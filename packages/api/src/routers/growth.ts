/** Giai đoạn tăng trưởng: analytics tự lưu (D80), nhóm tuổi (D78), feed công khai cho khách (D79). */
import { getPublicFeed, setBirthYear, trackClientEvent } from "@skillverse/domain";
import { analyticsTrackInput, publicFeedInput, setBirthYearInput } from "@skillverse/validation";
import { protectedProcedure, publicProcedure, router } from "../trpc";

export const analyticsRouter = router({
  /**
   * Ghi một sự kiện (CÔNG KHAI — khách cũng gọi được). Tên phải thuộc danh sách cho phép; props ≤ 1 KB và đã lọc
   * dữ liệu cá nhân; gắn user id khi đã đăng nhập; giới hạn theo anonId (TOO_MANY_REQUESTS, reason RATE_LIMITED).
   */
  track: publicProcedure.input(analyticsTrackInput).mutation(({ ctx, input }) =>
    trackClientEvent(ctx.db, { name: input.name, anonId: input.anonId, props: input.props, userId: ctx.user?.id ?? null }),
  ),
});

export const userRouter = router({
  /**
   * Khai năm sinh một lần. Server tính nhóm tuổi theo năm hiện tại và CHỈ lưu nhóm (không lưu năm).
   * Trả { ageBand, canPostPublic }. Đã khai → CONFLICT (reason AGE_ALREADY_SET).
   */
  setBirthYear: protectedProcedure
    .input(setBirthYearInput)
    .mutation(({ ctx, input }) => setBirthYear(ctx.db, { userId: ctx.user.id, year: input.year })),
});

export const feedRouter = router({
  /** Bài công khai mới nhất (bài viết + lên mốc) cho khách; cùng kiểu item với home.feed. Trả { items, nextCursor }. */
  public: publicProcedure
    .input(publicFeedInput)
    .query(({ ctx, input }) => getPublicFeed(ctx.db, { viewerId: ctx.user?.id ?? null, cursor: input.cursor, limit: input.limit })),
});
