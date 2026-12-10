import { fileAppeal, getLevelUpSummary, getProofStatus, getShareCard, submitProof } from "@skillverse/domain";
import { fileAppealInput, proofCreateUploadInput, proofIdInput, submitProofInput } from "@skillverse/validation";
import { createProofUpload, getMediaLimits, proofMediaUrl, verifyUploadedProofMedia } from "../media";
import { protectedProcedure, publicProcedure, router } from "../trpc";

/** Dự phòng khi app_config.media_limits chưa có `recorder` (DB chưa chạy migration 0008). */
const DEFAULT_RECORDER = { height: 480, video_bits_per_second: 1_500_000 };

export const proofRouter = router({
  /** Giới hạn video từ app_config.media_limits (cần trước khi quay: tự dừng ở maxSeconds). */
  limits: protectedProcedure.query(async ({ ctx }) => {
    const l = await getMediaLimits(ctx.db);
    return {
      maxMb: l.max_mb,
      maxBytes: l.max_mb * 1024 * 1024,
      maxSeconds: l.max_seconds,
      allowedTypes: l.allowed_types,
      /** Gợi ý máy quay (D75): chiều cao khung hình và bitrate cho MediaRecorder. */
      recorder: {
        height: l.recorder?.height ?? DEFAULT_RECORDER.height,
        videoBitsPerSecond: l.recorder?.video_bits_per_second ?? DEFAULT_RECORDER.video_bits_per_second,
      },
    };
  }),

  /** Bước 1: xin URL PUT có thời hạn để tải video thẳng lên kho. */
  createUpload: protectedProcedure
    .input(proofCreateUploadInput)
    .mutation(({ ctx, input }) => createProofUpload(ctx, input)),

  /** Bước 2: sau khi PUT xong, nộp bằng chứng. Server tự tính SHA-256 của file (D20). */
  submit: protectedProcedure.input(submitProofInput).mutation(async ({ ctx, input }) => {
    const media = await verifyUploadedProofMedia(ctx, input.mediaKey);
    const r = await submitProof(ctx.db, {
      userId: ctx.user.id,
      skillId: input.skillId,
      targetLevel: input.targetLevel,
      mediaUrl: input.mediaKey,
      mediaHash: media.mediaHash,
      contentType: media.contentType,
      sizeBytes: media.sizeBytes,
      durationS: input.durationS ?? null,
      capturedAt: input.capturedAt ?? null,
      caption: input.caption ?? null,
      safetyAck: input.safetyAck,
    });
    // Không trả danh tính người duyệt cho người nộp.
    return { proofId: r.proofId, status: r.status, duplicate: r.duplicate, reviewersAssigned: r.assignedReviewerIds.length };
  }),

  /** Trạng thái bằng chứng của tôi (hoặc biên tập viên), kèm URL xem video có thời hạn. */
  status: protectedProcedure.input(proofIdInput).query(async ({ ctx, input }) => {
    const { mediaKey: _mediaKey, ...view } = await getProofStatus(ctx.db, {
      proofId: input.proofId,
      userId: ctx.user.id,
      isEditor: ctx.user.isEditor,
    });
    return { ...view, video: await proofMediaUrl(ctx, input.proofId) };
  }),

  /** URL xem video có thời hạn: người nộp, người được phân công, biên tập viên, hoặc bằng chứng đã đạt. */
  videoUrl: protectedProcedure.input(proofIdInput).query(({ ctx, input }) => proofMediaUrl(ctx, input.proofId)),

  /** Kháng nghị một lần cho bằng chứng bị trượt. */
  appeal: protectedProcedure
    .input(fileAppealInput)
    .mutation(({ ctx, input }) => fileAppeal(ctx.db, { proofId: input.proofId, userId: ctx.user.id, reason: input.reason })),
});

export const levelUpRouter = router({
  /**
   * Màn Lên cấp của một bằng chứng ĐÃ ĐẠT. Công khai (D79): chủ bằng chứng nhận `isOwner = true`;
   * người khác / khách chỉ xem được thành tích đã đạt của tài khoản còn hoạt động (ngược lại NOT_FOUND).
   */
  summary: publicProcedure
    .input(proofIdInput)
    .query(({ ctx, input }) => getLevelUpSummary(ctx.db, { proofId: input.proofId, userId: ctx.user?.id ?? null })),
});

export const shareRouter = router({
  /** Dữ liệu công khai cho trang /share/[proofId] (không cần đăng nhập; chỉ bằng chứng đã đạt). */
  card: publicProcedure
    .input(proofIdInput)
    .query(({ ctx, input }) => getShareCard(ctx.db, { proofId: input.proofId, viewerId: ctx.user?.id ?? null })),
});
