import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { after } from "next/server";
import { appRouter, createContextFromHeaders, flushPushNow, getPushSender, shouldFlushPushAfter } from "@skillverse/api";
import { getPrisma } from "@skillverse/db";

// web-push (gửi thông báo đẩy sau response) cần Node runtime.
export const runtime = "nodejs";

// Người dùng được phân giải từ cookie phiên Auth.js (web) HOẶC `Authorization: Bearer <session_token>` (mobile).
const handler = (req: Request) => {
  // D92: sau khi ĐÃ trả response của một request ghi dữ liệu (POST = mutation), xếp hàng + gửi web push cho thông báo
  // vừa tạo. Không chặn request; lỗi chỉ ghi log — cron mỗi giờ là lưới an toàn. Chưa cấu hình VAPID → không làm gì.
  if (shouldFlushPushAfter(req.method, new URL(req.url).pathname) && getPushSender()) {
    after(async () => {
      try {
        await flushPushNow(getPrisma());
      } catch (e) {
        console.error("[push] flush sau response lỗi:", e);
      }
    });
  }
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createContextFromHeaders(req.headers),
    onError:
      process.env.NODE_ENV === "development"
        ? ({ path, error }) => {
            if (error.code === "INTERNAL_SERVER_ERROR") console.error(`[trpc] ${path ?? "?"}:`, error);
          }
        : undefined,
  });
};

export { handler as GET, handler as POST };
