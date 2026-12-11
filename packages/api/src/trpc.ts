import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import { DomainError } from "@skillverse/domain";
import type { Context } from "./context";
import { publicReadLimiter } from "./publicRateLimit";

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError: error.cause instanceof ZodError ? error.cause.flatten() : null,
        /** Mã máy ổn định của DomainError (vd. AGE_REQUIRED, AGE_RESTRICTED, RATE_LIMITED) — null nếu không có. */
        reason: error.cause instanceof DomainError ? error.cause.reason : null,
        /** Số liệu kèm lỗi (D119), vd. PHONE_CODE_INVALID → `{ attemptsLeft }` — null nếu không có. */
        details: error.cause instanceof DomainError ? error.cause.details : null,
      },
    };
  },
});

/** Map DomainError → TRPCError để UI nhận thông điệp tiếng Việt. */
const domainErrors = t.middleware(async ({ next }) => {
  const res = await next();
  if (!res.ok && res.error.cause instanceof DomainError) {
    const e = res.error.cause;
    throw new TRPCError({ code: e.code, message: e.message, cause: e });
  }
  return res;
});

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;
const baseProcedure = t.procedure.use(domainErrors);

/**
 * Thủ tục công khai (khách gọi được): giới hạn tần suất theo IP (D87) — rộng rãi, đếm trong bộ nhớ instance, không
 * ghi DB mỗi request (xem publicRateLimit.ts). Vượt → TOO_MANY_REQUESTS, `data.reason = RATE_LIMITED`.
 * Thủ tục cần đăng nhập không qua chốt này (đã gắn với tài khoản, có giới hạn nghiệp vụ riêng).
 */
export const publicProcedure = baseProcedure.use(async ({ ctx, next }) => {
  const d = await publicReadLimiter.check(ctx.db, ctx.ip);
  if (!d.allowed) {
    const message = "Bạn thao tác hơi nhanh, chờ một chút rồi thử lại nhé.";
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message, cause: new DomainError("TOO_MANY_REQUESTS", message, "RATE_LIMITED") });
  }
  return next();
});

export const protectedProcedure = baseProcedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: "Bạn cần đăng nhập." });
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const editorProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!ctx.user.isEditor) throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ biên tập viên được thực hiện." });
  return next();
});
