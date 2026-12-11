/**
 * Giai đoạn 3 — vòng quay lại: nhịp tuần "Tuần này có luyện" (D95), ghi nhanh buổi luyện, tổng kết tháng / năm (D97).
 * Vui, dễ tha thứ: không có trạng thái "mất chuỗi", không XP, không bảng xếp hạng.
 */
import {
  createRecapShare,
  getRecap,
  getRecapAvailability,
  getRecapShareCard,
  getRhythm,
  listPracticeLogs,
  practiceCheckIn,
  revokeRecapShare,
} from "@skillverse/domain";
import { practiceCheckInInput, practiceRecentInput, recapPeriodInput, recapShareCardInput } from "@skillverse/validation";
import { protectedProcedure, publicProcedure, router } from "../trpc";

export const rhythmRouter = router({
  /**
   * Nhịp tuần của tôi: { currentWeeks, bestWeeks, thisWeekDone, restWeekUsed, weeks: 8 tuần gần nhất
   * [{ weekStart (thứ Hai, YYYY-MM-DD), state: done | rest | none | current }] }. Tuần tính theo giờ Việt Nam.
   */
  me: protectedProcedure.query(({ ctx }) => getRhythm(ctx.db, { userId: ctx.user.id })),
});

export const practiceRouter = router({
  /**
   * "Hôm nay mình có luyện": ghi một buổi luyện cho một kỹ năng, ghi chú riêng tư ≤ 140 ký tự. Mỗi ngày chỉ buổi đầu
   * được tính vào nhịp tuần; cùng kỹ năng trong ngày → idempotent. Trả { logId, counted, alreadyToday, rhythm }.
   */
  checkIn: protectedProcedure
    .input(practiceCheckInInput)
    .mutation(({ ctx, input }) => practiceCheckIn(ctx.db, { userId: ctx.user.id, skillId: input.skillId, note: input.note })),

  /** Các buổi luyện gần đây của tôi (ghi chú chỉ mình tôi thấy). Trả { items: [{ id, skill, note, createdAt }] }. */
  recent: protectedProcedure
    .input(practiceRecentInput)
    .query(({ ctx, input }) => listPracticeLogs(ctx.db, { userId: ctx.user.id, limit: input.limit })),
});

export const recapRouter = router({
  /**
   * Tổng kết của tôi cho một tháng (`month` 1..12) hoặc cả năm (`month` null / bỏ trống). Kỳ đang chạy tính trực tiếp
   * (`complete = false`), kỳ đã khép là ảnh chụp cố định. Kèm `shareToken` đang hiệu lực (nếu có).
   */
  month: protectedProcedure
    .input(recapPeriodInput)
    .query(({ ctx, input }) => getRecap(ctx.db, { userId: ctx.user.id, year: input.year, month: input.month })),

  /**
   * Kỳ này có gì để xem không — rẻ, KHÔNG ghi `recap_view`, không tính / lưu tổng kết. Cùng input với recap.month.
   * Trả { available, complete }. Kỳ chưa bắt đầu → { available: false, complete: false } (không lỗi).
   */
  available: protectedProcedure
    .input(recapPeriodInput)
    .query(({ ctx, input }) => getRecapAvailability(ctx.db, { userId: ctx.user.id, year: input.year, month: input.month })),

  /**
   * Tạo mã chia sẻ thẻ tổng kết của một kỳ ĐÃ KHÉP (kỳ đang chạy → PRECONDITION_FAILED). Idempotent — trả lại mã
   * đang hiệu lực. Cần đủ tuổi đăng công khai (reason AGE_REQUIRED / AGE_RESTRICTED). Trả { token, created }.
   */
  createShare: protectedProcedure
    .input(recapPeriodInput)
    .mutation(({ ctx, input }) => createRecapShare(ctx.db, { userId: ctx.user.id, year: input.year, month: input.month })),

  /** Thu hồi mã chia sẻ của một kỳ — thẻ công khai lập tức NOT_FOUND. Trả { revoked }. */
  revokeShare: protectedProcedure
    .input(recapPeriodInput)
    .mutation(({ ctx, input }) => revokeRecapShare(ctx.db, { userId: ctx.user.id, year: input.year, month: input.month })),

  /**
   * Thẻ tổng kết CÔNG KHAI theo mã mờ: các con số + `user` (tóm tắt hồ sơ công khai). Mã sai / đã thu hồi → NOT_FOUND.
   * Không ghi DB; client tự gửi `recap_view` qua analytics.track nếu muốn đo lượt xem thẻ.
   */
  shareCard: publicProcedure.input(recapShareCardInput).query(({ ctx, input }) => getRecapShareCard(ctx.db, { token: input.token })),
});
