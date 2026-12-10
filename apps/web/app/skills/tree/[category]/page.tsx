import type { Metadata } from "next";
import { getServerCaller } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { SkillTreeView } from "./skill-tree-view";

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
  return <SkillTreeView tree={tree} />;
}
