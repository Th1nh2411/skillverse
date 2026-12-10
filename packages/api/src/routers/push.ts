/** D92: web push — khóa công khai VAPID, đăng ký / hủy thiết bị, gửi thử. */
import { TRPCError } from "@trpc/server";
import { sendTestPush, subscribePush, unsubscribePush } from "@skillverse/domain";
import { pushSubscribeInput, pushUnsubscribeInput } from "@skillverse/validation";
import { vapidFromEnv } from "../push";
import { protectedProcedure, publicProcedure, router } from "../trpc";

const disabled = () => new TRPCError({ code: "PRECONDITION_FAILED", message: "Thông báo đẩy chưa được bật trên máy chủ." });

export const pushRouter = router({
  /**
   * CÔNG KHAI. `{ enabled, publicKey }` — `publicKey` (base64url) dùng làm `applicationServerKey` cho
   * `pushManager.subscribe`. Máy chủ chưa cấu hình VAPID → `{ enabled: false, publicKey: null }`: UI ẩn lời mời bật thông báo.
   */
  publicKey: publicProcedure.query(() => {
    const vapid = vapidFromEnv();
    return { enabled: vapid !== null, publicKey: vapid?.publicKey ?? null };
  }),

  /**
   * Lưu đăng ký của trình duyệt hiện tại (truyền nguyên `subscription.toJSON()` + `ua` tùy chọn). Gọi lại với cùng
   * endpoint là an toàn (làm mới khóa, chuyển về người đang đăng nhập). Trả `{ ok, devices }`.
   * Lỗi: BAD_REQUEST nếu endpoint không thuộc máy chủ push được hỗ trợ; PRECONDITION_FAILED nếu máy chủ chưa bật push.
   */
  subscribe: protectedProcedure.input(pushSubscribeInput).mutation(({ ctx, input }) => {
    if (!ctx.push) throw disabled();
    return subscribePush(ctx.db, {
      userId: ctx.user.id,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      ua: input.ua ?? null,
    });
  }),

  /** Xóa đăng ký của thiết bị này (gọi khi người dùng tắt thông báo trên máy, hoặc trước khi đăng xuất). Trả `{ removed }`. */
  unsubscribe: protectedProcedure
    .input(pushUnsubscribeInput)
    .mutation(({ ctx, input }) => unsubscribePush(ctx.db, { userId: ctx.user.id, endpoint: input.endpoint })),

  /**
   * Gửi ngay một thông báo thử tới mọi thiết bị của chính mình. Trả `{ devices, sent, removedDevices }` —
   * `devices = 0` nghĩa là chưa có thiết bị nào đăng ký. Giới hạn `push_rules.test_per_hour` (reason RATE_LIMITED).
   */
  test: protectedProcedure.mutation(({ ctx }) => {
    if (!ctx.push) throw disabled();
    return sendTestPush(ctx.db, { userId: ctx.user.id, send: ctx.push });
  }),
});
