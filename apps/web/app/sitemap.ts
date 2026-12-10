import type { MetadataRoute } from "next";
import { getServerCaller } from "@/lib/server/trpc";

const BASE = (process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Sinh theo yêu cầu (dữ liệu kỹ năng đổi theo đề xuất được duyệt); không cần DB lúc build. */
export const dynamic = "force-dynamic";

/** Số trang mẹo tối đa trong một sơ đồ (mỗi kỹ năng đọc tối đa 5 trang × 30 mẹo). */
const TIP_URLS_MAX = 2000;

/**
 * Sơ đồ trang: trang chủ, khám phá, mỗi danh mục (cây kỹ năng), mỗi kỹ năng đang mở và các mẹo công khai của nó.
 * Chỉ dùng các truy vấn công khai.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [
    { url: `${BASE}/home`, changeFrequency: "daily", priority: 1 },
    { url: `${BASE}/discover`, changeFrequency: "daily", priority: 0.9 },
  ];
  try {
    const api = await getServerCaller();
    const home = await api.discover.home({});
    for (const c of home.categories) {
      entries.push({ url: `${BASE}/skills/tree/${c.slug}`, changeFrequency: "weekly", priority: 0.7 });
    }
    // skill.list: kỹ năng đang hoạt động, phân trang bằng con trỏ (tối đa 2000 kỹ năng cho một sơ đồ).
    let cursor: string | null | undefined;
    const slugs: string[] = [];
    for (let page = 0; page < 40; page++) {
      const res = await api.skill.list({ limit: 50, cursor: cursor ?? undefined });
      for (const s of res.items) {
        slugs.push(s.slug);
        entries.push({ url: `${BASE}/skills/${s.slug}`, changeFrequency: "weekly", priority: 0.8 });
      }
      cursor = res.nextCursor;
      if (!cursor) break;
    }
    // Mẹo nhanh (D82): trang /tips/<id> công khai. Mới nhất trước, tối đa TIP_URLS_MAX mẹo cho cả sơ đồ;
    // lỗi ở một kỹ năng không làm hỏng phần còn lại.
    let tipUrls = 0;
    for (const slug of slugs) {
      if (tipUrls >= TIP_URLS_MAX) break;
      try {
        let tipCursor: string | null | undefined;
        let listed = false;
        for (let page = 0; page < 5 && tipUrls < TIP_URLS_MAX; page++) {
          const res = await api.tip.listBySkill({ skillSlug: slug, sort: "new", limit: 30, cursor: tipCursor ?? undefined });
          if (res.items.length > 0 && !listed) {
            listed = true;
            entries.push({ url: `${BASE}/skills/${slug}/tips`, changeFrequency: "daily", priority: 0.6 });
          }
          for (const t of res.items) {
            tipUrls++;
            entries.push({ url: `${BASE}/tips/${t.id}`, lastModified: t.editedAt ?? t.createdAt, changeFrequency: "monthly", priority: 0.6 });
          }
          tipCursor = res.nextCursor;
          if (!tipCursor) break;
        }
      } catch {
        // bỏ qua kỹ năng này
      }
    }
  } catch {
    // Chưa đọc được dữ liệu: vẫn trả các trang cố định.
  }
  return entries;
}
