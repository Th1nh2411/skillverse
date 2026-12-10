import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { Lightbulb } from "lucide-react";
import { getServerCaller } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { SkillTipList } from "@/components/tips/tip-list";
import { BackButton } from "@/components/ui/back-button";
import { formatNumber } from "@/lib/skill-visual";

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ level?: string; sort?: string }> };

const loadDetail = cache(async (slug: string) => {
  const api = await getServerCaller();
  return api.skill.detail({ slug });
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const d = await loadDetail(slug).catch(() => null);
  if (!d) return { title: "Mẹo" };
  const title = `Mẹo ${d.name}`;
  const description = `${d.tipCount} mẹo ngắn từ người đang luyện ${d.name}: các bước, hình và clip cho từng mốc.`;
  return {
    title,
    description,
    alternates: { canonical: `/skills/${d.slug}/tips` },
    openGraph: { title, description, url: `/skills/${d.slug}/tips` },
  };
}

/** Toàn bộ mẹo của một kỹ năng (công khai): lọc theo mốc, xếp hay nhất / mới. */
export default async function SkillTipsPage({ params, searchParams }: Params) {
  const [{ slug }, { level, sort }] = await Promise.all([params, searchParams]);
  const d = await orNotFound(loadDetail(slug));
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-12">
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback={`/skills/${d.slug}`} />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="truncate text-meta font-semibold text-muted">
            <Link href={`/skills/${d.slug}`} className="hover:text-text hover:underline">
              {d.name}
            </Link>
          </p>
          <h1 className="tabular flex items-center gap-2 font-display text-title font-extrabold">
            Mẹo
            <span className="inline-flex items-center gap-1 font-sans text-sm font-semibold text-accent">
              <Lightbulb size={16} aria-hidden />
              {formatNumber(d.tipCount)}
            </span>
          </h1>
        </div>
      </header>
      <SkillTipList
        slug={d.slug}
        levels={d.levels.map((l) => ({ skillLevelId: l.skillLevelId, level: l.level, title: l.title, tipCount: l.tipCount }))}
        initialLevel={d.levels.some((l) => l.skillLevelId === level) ? (level ?? null) : null}
        initialSort={sort === "new" ? "new" : "top"}
      />
    </main>
  );
}
