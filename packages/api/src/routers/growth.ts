/** Giai đoạn tăng trưởng: analytics tự lưu (D80), nhóm tuổi (D78), feed công khai cho khách (D79). */
import {
  ackRules,
  getNotificationPrefs,
  getPublicFeed,
  setBirthYear,
  trackClientEvent,
  updateNotificationPrefs,
  updatePrivacy,
} from "@skillverse/domain";
import {
  analyticsTrackInput,
  publicFeedInput,
  setBirthYearInput,
  updateNotificationPrefsInput,
  updatePrivacyInput,
} from "@skillverse/validation";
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

  /**
   * Tùy chọn thông báo của tôi (D89): `{ emailActivity, emailDigest, pushEnabled, quietHours, defaultQuietHours, timezone }`.
   * `quietHours = null` → đang dùng `defaultQuietHours` (22:00–07:00 giờ Việt Nam). Chưa từng chỉnh → mọi thứ bật.
   */
  notificationPrefs: protectedProcedure.query(({ ctx }) => getNotificationPrefs(ctx.db, { userId: ctx.user.id })),

  /**
   * Đổi tùy chọn thông báo — chỉ các trường được truyền. `quietHours: { startHour, endHour }` (0–23, giờ Việt Nam;
   * bằng nhau = không có giờ yên lặng) hoặc `null` để dùng mặc định. Trả tùy chọn sau khi đổi (cùng dạng notificationPrefs).
   * `pushEnabled` là công tắc phía server cho MỌI thiết bị; quyền của trình duyệt trên từng máy đi qua push.subscribe / unsubscribe.
   */
  updateNotificationPrefs: protectedProcedure
    .input(updateNotificationPrefsInput)
    .mutation(({ ctx, input }) => updateNotificationPrefs(ctx.db, { userId: ctx.user.id, ...input })),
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
