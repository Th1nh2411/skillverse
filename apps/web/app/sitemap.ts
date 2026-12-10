import type { MetadataRoute } from "next";
import { getServerCaller } from "@/lib/server/trpc";

const BASE = (process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Sinh theo yêu cầu (dữ liệu kỹ năng đổi theo đề xuất được duyệt); không cần DB lúc build. */
export const dynamic = "force-dynamic";

/**
 * Sơ đồ trang: trang chủ, khám phá, mỗi danh mục (cây kỹ năng) và mỗi kỹ năng đang mở.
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
    for (let page = 0; page < 40; page++) {
      const res = await api.skill.list({ limit: 50, cursor: cursor ?? undefined });
      for (const s of res.items) entries.push({ url: `${BASE}/skills/${s.slug}`, changeFrequency: "weekly", priority: 0.8 });
      cursor = res.nextCursor;
      if (!cursor) break;
    }
  } catch {
    // Chưa đọc được dữ liệu: vẫn trả các trang cố định.
  }
  return entries;
}
