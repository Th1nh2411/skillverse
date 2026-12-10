/** Quy tắc cộng đồng ngay tại chỗ đăng (D86). */
import { getCommunityRules } from "@skillverse/domain";
import { communityRulesInput } from "@skillverse/validation";
import { publicProcedure, router } from "../trpc";

export const communityRouter = router({
  /**
   * 3–5 dòng quy tắc ngắn cho một ngữ cảnh đăng (`comment` | `video` | `review` | `tip` | `message`), đọc từ
   * app_config.community_rules. CÔNG KHAI. Trả { context, rules, ackAt } — `ackAt` = lúc người xem đã bấm "Đã hiểu"
   * (null với khách / chưa bấm): UI hiện đầy đủ một lần rồi thu gọn.
   */
  rules: publicProcedure
    .input(communityRulesInput)
    .query(({ ctx, input }) => getCommunityRules(ctx.db, { context: input.context, viewerId: ctx.user?.id ?? null })),
});
