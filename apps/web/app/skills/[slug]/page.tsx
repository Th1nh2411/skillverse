import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  Check,
  ChevronRight,
  Lightbulb,
  PenLine,
  Plus,
  ShieldAlert,
  TriangleAlert,
  Users,
} from "lucide-react";
import type { RouterOutputs } from "@skillverse/api";
import { cache } from "react";
import { getServerCaller, getViewer } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { BackButton } from "@/components/ui/back-button";
import { LevelPatch } from "@/components/ui/level-patch";
import { CriteriaVote } from "@/components/criteria-vote";
import { SaveButton } from "@/components/save-button";
import { CategoryArt } from "@/components/illustrations";
import { LearnersStrip } from "@/components/community/learners";
import { SkillSquadEntry } from "@/components/squads/entry";
import { TipCard } from "@/components/tips/tip-card";
import { tipFromView } from "@/components/tips/types";
import { MilestoneTrail } from "./milestone-trail";
import { InfoSheet } from "@/components/ui/sheet";
import { titleAt } from "@/lib/milestone";
import { formatNumber, skillIcon } from "@/lib/skill-visual";

type Detail = RouterOutputs["skill"]["detail"];
type Level = Detail["levels"][number];
type Proposal = Detail["openProposals"][number];

/** Trang công khai (khách và công cụ tìm kiếm đọc được): tải một lần cho cả metadata và nội dung. */
const loadDetail = cache(async (slug: string) => {
  const api = await getServerCaller();
  return api.skill.detail({ slug });
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const d = await loadDetail(slug).catch(() => null);
  if (!d) return { title: "Kỹ năng" };
  const title = `${d.name}: ${d.levels.length} mốc từ dễ tới khó`;
  const description = (d.description ?? `Học ${d.name} qua ${d.levels.length} mốc nhỏ, có hướng dẫn từng mốc.`).slice(0, 160);
  return {
    title: d.name,
    description,
    alternates: { canonical: `/skills/${d.slug}` },
    openGraph: { title, description, type: "article", url: `/skills/${d.slug}` },
    twitter: { card: "summary", title, description },
  };
}

/** Dữ liệu có cấu trúc HowTo: mỗi mốc là một bước (tên mốc + việc cần làm + cách làm). */
function howToJsonLd(d: Detail): string {
  const json = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: d.name,
    description: d.description ?? undefined,
    inLanguage: "vi",
    step: d.levels.map((l) => ({
      "@type": "HowToStep",
      position: l.level,
      name: titleAt(d.levels, l.level),
      text: [l.task, l.description].filter(Boolean).join(" ") || titleAt(d.levels, l.level),
    })),
  };
  // Chặn "</script>" trong nội dung do người dùng góp.
  return JSON.stringify(json).replace(/</g, "\\u003c");
}

export default async function SkillDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [d, viewer] = await Promise.all([orNotFound(loadDetail(slug)), getViewer()]);
  const myLevel = d.myLevel ?? 0;
  const verifyRef = d.levels.find((l) => l.level === myLevel + 1) ?? d.levels[d.levels.length - 1];
  const icon = skillIcon(d.slug, d.category.slug);

  return (
    <div className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: howToJsonLd(d) }} />
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback="/discover" />
        <Link
          href={`/skills/tree/${d.category.slug}`}
          className="inline-flex min-h-11 flex-1 items-center px-1 text-sm font-semibold text-muted hover:text-text"
        >
          {d.category.name}
        </Link>
        <SaveButton targetType="skill" targetId={d.id} saved={Boolean(d.saved)} />
      </header>

      <section className="relative mx-3 mt-1 flex items-center gap-4 overflow-hidden rounded-hero border border-border bg-surface bg-dotgrid px-3.5 py-4">
        <CategoryArt
          slug={d.category.slug}
          size={150}
          className="pointer-events-none absolute -bottom-4 -right-6 text-muted opacity-40"
        />
        <LevelPatch
          categorySlug={d.category.slug}
          rarity={d.rarity}
          state={myLevel > 0 ? "earned" : d.myPrerequisitesMet === false && d.selfLevel === 0 ? "locked" : "practicing"}
          icon={icon}
          size={76}
          label={d.name}
          className="relative shrink-0"
        />
        <div className="relative flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="font-display text-display font-extrabold leading-[1.15]">{d.name}</h1>
          {d.selfLevel > 0 ? (
            <p className="tabular flex flex-wrap items-center gap-x-3 text-sm text-muted">
              {d.selfLevel > myLevel ? (
                <span className="inline-flex items-center gap-1">
                  <Check size={15} strokeWidth={3} aria-hidden />
                  Xong {d.selfLevel} mốc
                </span>
              ) : null}
              {myLevel > 0 ? (
                <span className="inline-flex items-center gap-1 font-semibold text-accent">
                  <BadgeCheck size={16} aria-hidden />
                  {myLevel} đã xác nhận
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-3">
        {d.learnerCount > 0 ? (
          <LearnersStrip slug={d.slug} count={d.learnerCount} preview={d.learnerPreview} maxLevel={d.maxLevel} />
        ) : (
          <span className="tabular inline-flex items-center gap-1.5 text-meta text-muted">
            <Users size={14} aria-hidden />
            <b className="font-bold text-text">{formatNumber(d.practicingCount)}</b> đang luyện
          </span>
        )}
        <SkillSquadEntry skillId={d.id} skillName={d.name} />
        {d.riskLevel !== "none" ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-line bg-accent-soft py-0.5 pl-2.5 pr-1 text-meta font-semibold text-accent">
            {d.riskLevel === "high" ? <ShieldAlert size={15} aria-hidden /> : <TriangleAlert size={15} aria-hidden />}
            {d.riskLevel === "high" ? "Rủi ro cao" : "Cần cẩn thận"}
            <InfoSheet title="An toàn khi luyện" label="Cách luyện an toàn">
              Luôn luyện ở nơi an toàn, có người biết bạn đang làm gì và có sẵn dụng cụ xử lý sự cố (nước dập lửa, bộ sơ cứu). Video
              quay cảnh nguy hiểm cho bản thân hoặc người khác sẽ bị từ chối.
            </InfoSheet>
          </span>
        ) : null}
      </div>
      {d.description ? <p className="line-clamp-2 px-5 pt-2 text-sm leading-snug text-muted">{d.description}</p> : null}

      <MilestoneTrail
        slug={d.slug}
        categorySlug={d.category.slug}
        levels={d.levels.map((l) => ({
          skillLevelId: l.skillLevelId,
          level: l.level,
          title: l.title,
          task: l.task,
          description: l.description,
          xpReward: l.xpReward,
          checked: l.checked,
          verified: l.verified,
          tipCount: l.tipCount,
          learnersHere: l.learnersHere,
        }))}
        verifiedLevel={myLevel}
        pendingProofId={d.myPendingProof?.proofId ?? null}
        prerequisitesMet={d.myPrerequisitesMet}
        requiredAgree={verifyRef?.requiredAgree ?? null}
        reviewerTitle={verifyRef ? titleAt(d.levels, verifyRef.minReviewerLevel) : null}
      />

      <Tips d={d} />

      {viewer && viewer.onboarded && viewer.ageBand !== "u16" && (d.openProposals.length > 0 || d.levels.length > 0) ? (
        <Proposals slug={d.slug} proposals={d.openProposals} levels={d.levels} />
      ) : null}
    </div>
  );
}

/** "Mẹo": tối đa 3 mẹo hay nhất + lối vào danh sách đầy đủ và màn viết mẹo. */
function Tips({ d }: { d: Detail }) {
  return (
    <section aria-labelledby="tips" className="mt-8 flex flex-col border-t border-border pt-5">
      <div className="flex items-center justify-between gap-2 px-5">
        <h2 id="tips" className="tabular flex items-center gap-2 text-lead font-bold">
          Mẹo
          {d.tipCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
              <Lightbulb size={16} aria-hidden />
              {formatNumber(d.tipCount)}
            </span>
          ) : null}
        </h2>
        <Link
          href={`/tips/new?skill=${d.slug}`}
          className="-mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-2 text-sm font-semibold text-accent hover:bg-surface-2"
        >
          <PenLine size={16} aria-hidden />
          Viết mẹo
        </Link>
      </div>
      {d.topTips.length === 0 ? (
        <p className="px-5 pt-1 text-sm text-muted">Chưa có mẹo nào. Bạn viết mẹo đầu tiên nhé.</p>
      ) : (
        <>
          <ul className="flex flex-col">
            {d.topTips.map((t) => (
              <li key={t.id} className="border-b border-border">
                <TipCard tip={tipFromView(t)} showSkill={false} />
              </li>
            ))}
          </ul>
          {d.tipCount > d.topTips.length ? (
            <Link
              href={`/skills/${d.slug}/tips`}
              className="tabular mx-5 inline-flex min-h-12 items-center gap-1 text-sm font-semibold text-accent hover:underline"
            >
              Xem cả {formatNumber(d.tipCount)} mẹo
              <ChevronRight size={16} aria-hidden />
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}

function Proposals({ slug, proposals, levels }: { slug: string; proposals: Proposal[]; levels: Level[] }) {
  return (
    <section aria-labelledby="proposals" className="mx-5 mt-8 flex flex-col gap-4 border-t border-border pt-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="proposals" className="text-lead font-bold">
          Góp ý mốc
        </h2>
        <Link
          href={`/skills/${slug}/suggest`}
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-ctl px-2 text-sm font-semibold text-accent hover:bg-surface-2"
        >
          <Plus size={16} aria-hidden />
          Góp ý
        </Link>
      </div>
      {proposals.length === 0 ? (
        <p className="text-sm text-muted">Chưa có góp ý nào đang mở.</p>
      ) : (
        <ul className="flex flex-col gap-5">
          {proposals.slice(0, 3).map((p) => (
            <li key={p.id} className="flex flex-col gap-2.5">
              <Link href={`/proposals/${p.id}`} className="flex min-h-11 items-center gap-2 text-sm leading-snug hover:underline">
                <span className="flex-1">
                  {p.targetLevel ? <b className="font-semibold">{titleAt(levels, p.targetLevel)}: </b> : null}
                  {(p.summary ?? p.proposedCriteria[0]?.text ?? "").replace(/^(Cấp\s*\d+|Mốc [^:]{1,40})\s*:\s*/i, "")}
                </span>
                <ChevronRight size={16} className="shrink-0 text-muted" aria-hidden />
              </Link>
              <CriteriaVote
                proposalId={p.id}
                rule={p.rule}
                voterMinTitle={titleAt(levels, p.rule.voter_min_level)}
                tally={{ agreeRatio: p.agreeRatio, weightedVoteCount: p.weightedVoteCount, voteCount: p.voteCount }}
                myVote={p.myVote}
                open={p.status === "voting" || p.status === "gathering"}
              />
            </li>
          ))}
        </ul>
      )}
      {proposals.length > 3 ? (
        <Link
          href={`/proposals?kind=edit_criteria&skill=${slug}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-accent hover:underline"
        >
          Xem tất cả {proposals.length} góp ý
        </Link>
      ) : null}
    </section>
  );
}
