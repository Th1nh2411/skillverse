/**
 * "Mẹo nhanh" (D82). Đọc CÔNG KHAI (khách xem được, cờ theo người xem = false khi chưa đăng nhập);
 * đăng / sửa / xóa cần đăng nhập, đủ tuổi (reason AGE_REQUIRED / AGE_RESTRICTED) và không bị cấm đăng.
 * Media trả về là URL GET đã ký (`media: { kind, url, posterUrl, expiresAt }`), không bao giờ là khóa object.
 */
import { createTip, deleteTip, getTip, listTipsBySkill, listTipsByUser, listTipsForSitemap, updateTip } from "@skillverse/domain";
import {
  tipCreateInput,
  tipIdInput,
  tipListBySkillInput,
  tipListByUserInput,
  tipPresignMediaInput,
  tipSitemapInput,
  tipUpdateInput,
  TIP_BODY_MAX,
  TIP_MAX_STEPS,
  TIP_STEP_MAX,
  TIP_TITLE_MAX,
} from "@skillverse/validation";
import { createTipUpload, getTipComposerLimits, signTip, signTipList, verifyUploadedTipMedia } from "../tipMedia";
import { protectedProcedure, publicProcedure, router } from "../trpc";

export const tipRouter = router({
  /** Giới hạn cho màn soạn mẹo: độ dài chữ (hằng số form) + giới hạn media / tần suất từ app_config. */
  limits: publicProcedure.query(async ({ ctx }) => ({
    titleMax: TIP_TITLE_MAX,
    bodyMax: TIP_BODY_MAX,
    maxSteps: TIP_MAX_STEPS,
    stepMax: TIP_STEP_MAX,
    ...(await getTipComposerLimits(ctx.db)),
  })),

  /** Bước 1 (tùy chọn): xin URL PUT cho ảnh / clip / ảnh bìa clip. Trả { key, uploadUrl, method, headers, expiresAt, maxBytes, maxSeconds }. */
  presignMedia: protectedProcedure.input(tipPresignMediaInput).mutation(({ ctx, input }) => createTipUpload(ctx, input)),

  /** Bước 2: đăng mẹo. Media (nếu có) phải đã PUT xong — server xác minh object. Trả { tipId }. */
  create: protectedProcedure.input(tipCreateInput).mutation(async ({ ctx, input }) => {
    const media = input.media ? await verifyUploadedTipMedia(ctx, input.media) : null;
    return createTip(ctx.db, {
      userId: ctx.user.id,
      skillId: input.skillId,
      skillLevelId: input.skillLevelId ?? null,
      title: input.title,
      body: input.body,
      steps: input.steps ?? null,
      media,
    });
  }),

  /** Tác giả sửa chữ / mốc trong thời hạn sửa (reason TIP_EDIT_WINDOW_CLOSED khi quá hạn). */
  update: protectedProcedure.input(tipUpdateInput).mutation(({ ctx, input }) =>
    updateTip(ctx.db, {
      tipId: input.id,
      userId: ctx.user.id,
      title: input.title,
      body: input.body,
      steps: input.steps,
      skillLevelId: input.skillLevelId,
    }),
  ),

  /** Tác giả hoặc biên tập viên ẩn mẹo (không xóa bản ghi). */
  delete: protectedProcedure.input(tipIdInput).mutation(({ ctx, input }) => deleteTip(ctx.db, { tipId: input.id, userId: ctx.user.id })),

  /** Một mẹo đang hiển thị — cho trang chia sẻ. Mẹo đã ẩn → NOT_FOUND. */
  get: publicProcedure
    .input(tipIdInput)
    .query(async ({ ctx, input }) => signTip(ctx.storage, await getTip(ctx.db, { tipId: input.id, viewerId: ctx.user?.id ?? null }))),

  /**
   * CÔNG KHAI, cho sitemap: mọi mẹo đang hiển thị của MỌI kỹ năng trong một truy vấn, mới nhất trước.
   * Input { limit? } (1–2000, mặc định 2000). Trả { items: [{ id, skillSlug, updatedAt }] } (`updatedAt` = lúc sửa gần nhất,
   * chưa sửa thì lúc đăng).
   */
  sitemap: publicProcedure.input(tipSitemapInput).query(({ ctx, input }) => listTipsForSitemap(ctx.db, { limit: input.limit })),

  /** Mẹo của một kỹ năng (lọc theo mốc nếu có); sort "top" (mặc định) hoặc "new". Trả { items, nextCursor }. */
  listBySkill: publicProcedure.input(tipListBySkillInput).query(async ({ ctx, input }) =>
    signTipList(
      ctx.storage,
      await listTipsBySkill(ctx.db, {
        skillSlug: input.skillSlug,
        skillLevelId: input.skillLevelId ?? null,
        sort: input.sort,
        cursor: input.cursor,
        limit: input.limit,
        viewerId: ctx.user?.id ?? null,
      }),
    ),
  ),

  /** Mẹo của một người, mới nhất trước (tác giả dưới 16 tuổi → rỗng). Trả { items, nextCursor }. */
  listByUser: publicProcedure.input(tipListByUserInput).query(async ({ ctx, input }) =>
    signTipList(
      ctx.storage,
      await listTipsByUser(ctx.db, { handle: input.handle, cursor: input.cursor, limit: input.limit, viewerId: ctx.user?.id ?? null }),
    ),
  ),
});
