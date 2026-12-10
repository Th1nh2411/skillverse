/** Giai đoạn tăng trưởng: analytics tự lưu (D80), nhóm tuổi (D78), feed công khai cho khách (D79). */
import { ackRules, getPublicFeed, setBirthYear, trackClientEvent, updatePrivacy } from "@skillverse/domain";
import { analyticsTrackInput, publicFeedInput, setBirthYearInput, updatePrivacyInput } from "@skillverse/validation";
import { signFeed } from "../tipMedia";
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

  /**
   * Quyền riêng tư (D83): `showInLearners = false` → không xuất hiện trong danh sách "Đang học kỹ năng này"
   * (số đếm trên trang kỹ năng cập nhật trong tối đa 1 phút). Trả { showInLearners }. Giá trị hiện tại: profile.me.
   */
  updatePrivacy: protectedProcedure
    .input(updatePrivacyInput)
    .mutation(({ ctx, input }) => updatePrivacy(ctx.db, { userId: ctx.user.id, showInLearners: input.showInLearners })),

  /** Đã đọc quy tắc cộng đồng (D86). Idempotent — giữ mốc thời gian lần đầu. Trả { rulesAckAt }. */
  ackRules: protectedProcedure.mutation(({ ctx }) => ackRules(ctx.db, { userId: ctx.user.id })),
});

export const feedRouter = router({
  /**
   * Bài công khai mới nhất (bài viết + lên mốc + mẹo nhanh) cho khách; cùng kiểu item với home.feed.
   * Item kind = "tip" có `tip: { title, steps, milestone, media (URL ký), saveCount, editedAt }` (D82). Trả { items, nextCursor }.
   */
  public: publicProcedure
    .input(publicFeedInput)
    .query(async ({ ctx, input }) =>
      signFeed(ctx.storage, await getPublicFeed(ctx.db, { viewerId: ctx.user?.id ?? null, cursor: input.cursor, limit: input.limit })),
    ),
});
