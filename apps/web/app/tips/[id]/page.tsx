import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { Sprout } from "lucide-react";
import type { RouterOutputs } from "@skillverse/api";
import { getServerCaller, getViewer } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { MilestoneChip, TipByline } from "@/components/tips/tip-card";
import { TipMediaView } from "@/components/tips/tip-media";
import { ShareTipButton, TipEngagement, TipMenu, TrackTipView } from "@/components/tips/tip-page-actions";
import { TipSteps } from "@/components/tips/tip-steps";
import { tipFromView } from "@/components/tips/types";
import { BackButton } from "@/components/ui/back-button";
import { ButtonLink } from "@/components/ui/button";
import { LevelPatch } from "@/components/ui/level-patch";
import { skillIcon } from "@/lib/skill-visual";

type Tip = RouterOutputs["tip"]["get"];
type Params = { params: Promise<{ id: string }> };

/** Trang công khai (khách và công cụ tìm kiếm đọc được): tải một lần cho cả metadata và nội dung. */
const loadTip = cache(async (id: string) => {
  const api = await getServerCaller();
  return api.tip.get({ id });
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const t = await loadTip(id).catch(() => null);
  if (!t) return { title: "Mẹo" };
  const title = `${t.title} (mẹo ${t.skill.name})`;
  const description = t.body.replace(/\s+/g, " ").slice(0, 160);
  return {
    title: t.title,
    description,
    alternates: { canonical: `/tips/${t.id}` },
    openGraph: {
      title,
      description,
      type: "article",
      url: `/tips/${t.id}`,
      publishedTime: t.createdAt.toISOString(),
      modifiedTime: (t.editedAt ?? t.createdAt).toISOString(),
    },
    twitter: { card: "summary", title, description },
  };
}

/** Dữ liệu có cấu trúc: có các bước → HowTo, không thì Article. */
function jsonLd(t: Tip): string {
  const common = {
    "@context": "https://schema.org",
    name: t.title,
    inLanguage: "vi",
    datePublished: t.createdAt.toISOString(),
    dateModified: (t.editedAt ?? t.createdAt).toISOString(),
    author: { "@type": "Person", name: t.author.displayName },
    about: t.skill.name,
  };
  const json =
    t.steps.length > 0
      ? {
          ...common,
          "@type": "HowTo",
          description: t.body,
          step: t.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, text: s })),
        }
      : { ...common, "@type": "Article", headline: t.title, articleBody: t.body };
  // Chặn "</script>" trong nội dung do người dùng viết.
  return JSON.stringify(json).replace(/</g, "\\u003c");
}

export default async function TipPage({ params }: Params) {
  const { id } = await params;
  const [t, viewer] = await Promise.all([orNotFound(loadTip(id)), getViewer()]);
  const tip = tipFromView(t);
  const guest = !viewer;

  return (
    <main className={`mx-auto flex min-h-dvh max-w-[560px] flex-col ${guest ? "pb-32" : "pb-12"}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(t) }} />
      <TrackTipView tipId={t.id} skill={t.skill.slug} guest={guest} />
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback={`/skills/${t.skill.slug}`} />
        <Link
          href={`/skills/${t.skill.slug}`}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-1 text-sm font-semibold text-muted hover:text-text"
        >
          <LevelPatch
            categorySlug={t.skill.category.slug}
            rarity={t.skill.rarity}
            state="practicing"
            icon={skillIcon(t.skill.slug, t.skill.category.slug)}
            size={28}
          />
          <span className="truncate">{t.skill.name}</span>
        </Link>
        <ShareTipButton path={`/tips/${t.id}`} title={t.title} />
        <TipMenu tipId={t.id} skillSlug={t.skill.slug} canEdit={t.canEdit} canDelete={t.canDelete} />
      </header>

      <article className="flex flex-col gap-3 px-5 pt-2">
        <h1 className="break-words font-display text-display font-extrabold">{t.title}</h1>
        {t.milestone ? (
          <div className="flex">
            <MilestoneChip skillSlug={t.skill.slug} milestone={t.milestone} />
          </div>
        ) : null}
        <TipByline tip={tip} showSkill={false} />
        {t.media ? <TipMediaView tipId={t.id} media={t.media} alt={t.title} priority /> : null}
        <p className="whitespace-pre-line break-words text-body leading-relaxed">{t.body}</p>
        <TipSteps steps={t.steps} stack />
      </article>

      <TipEngagement tip={tip} />

      {guest ? (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[560px] flex-col border-t border-border bg-bg px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
          <ButtonLink href={`/skills/${t.skill.slug}`} className="w-full">
            <Sprout size={19} aria-hidden />
            Bắt đầu kỹ năng này
          </ButtonLink>
        </div>
      ) : (
        <div className="mx-5 mt-6">
          <ButtonLink href={`/skills/${t.skill.slug}`} variant="secondary" size="md" className="w-full">
            <Sprout size={18} aria-hidden />
            Luyện {t.skill.name}
          </ButtonLink>
        </div>
      )}
    </main>
  );
}
