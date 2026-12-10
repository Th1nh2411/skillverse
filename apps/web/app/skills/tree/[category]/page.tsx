import type { Metadata } from "next";
import { getServerCaller, getViewer } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { TrailMap } from "@/components/game/map/trail-map";

import { cache } from "react";

const loadTree = cache(async (category: string) => {
  const api = await getServerCaller();
  return api.skill.tree({ categorySlug: category });
});

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params;
  const tree = await loadTree(category).catch(() => null);
  if (!tree) return { title: "Cây kỹ năng" };
  const description = `${tree.totalCount} kỹ năng ${tree.category.name.toLowerCase()}, mỗi kỹ năng vài mốc nhỏ để luyện dần.`;
  return {
    title: tree.category.name,
    description,
    alternates: { canonical: `/skills/tree/${tree.category.slug}` },
    openGraph: { title: `${tree.category.name} trên SkillVerse`, description, url: `/skills/tree/${tree.category.slug}` },
  };
}

export default async function SkillTreePage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const tree = await orNotFound(loadTree(category));
  const api = await getServerCaller();
  // Bản đồ đường mòn (D105): vị trí địa điểm + đường mòn lấy từ skill.map(); bảng dưới vẫn dùng dữ liệu cây của vùng.
  const [map, viewer] = await Promise.all([api.skill.map().catch(() => null), getViewer()]);
  const me = viewer ? await api.profile.me().catch(() => null) : null;
  return (
    <TrailMap
      tree={tree}
      region={map?.regions.find((r) => r.slug === tree.category.slug) ?? null}
      regions={(map?.regions ?? []).map((r) => ({ slug: r.slug, name: r.name }))}
      companion={me?.companion ?? null}
    />
  );
}
