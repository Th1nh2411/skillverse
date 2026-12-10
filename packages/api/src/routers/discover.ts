import { listCategories, nearbyPeople, rarestSkills, trendingSkills } from "@skillverse/domain";
import { discoverHomeInput } from "@skillverse/validation";
import { publicProcedure, router } from "../trpc";

export const discoverRouter = router({
  /**
   * Màn Khám phá: hiếm nhất, thịnh hành, người gần bạn (không lộ vị trí), danh mục.
   * Công khai (D79): khách nhận `nearby = { enabled: false, total: 0, people: [] }` — phần cá nhân chỉ có khi đăng nhập.
   */
  home: publicProcedure.input(discoverHomeInput).query(async ({ ctx, input }) => {
    const { categorySlug } = input;
    const [rarest, trending, nearby, categories] = await Promise.all([
      rarestSkills(ctx.db, { categorySlug }),
      trendingSkills(ctx.db, { categorySlug }),
      nearbyPeople(ctx.db, { userId: ctx.user?.id ?? null }),
      listCategories(ctx.db),
    ]);
    return { rarest, trending, nearby, categories };
  }),
});
