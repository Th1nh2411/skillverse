import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getServerCaller, getViewer } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { TrailArt } from "@/components/illustrations";
import { TipComposer } from "@/components/tips/tip-composer";
import { BackButton } from "@/components/ui/back-button";
import { ButtonLink } from "@/components/ui/button";
import { LevelPatch } from "@/components/ui/level-patch";
import { EmptyState } from "@/components/ui/misc";
import { skillIcon } from "@/lib/skill-visual";
import { AgeStep } from "@/app/proof/new/age-step";

export const metadata: Metadata = { title: "Viết mẹo", robots: { index: false } };

type Search = { skill?: string; level?: string };

export default async function NewTipPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { skill, level } = await searchParams;
  // Mẹo là nội dung công khai: cần nhóm tuổi (hỏi một lần) và từ 16 tuổi trở lên — giống gửi video.
  const ageBand = (await getViewer())?.ageBand ?? null;
  if (ageBand === null) {
    return (
      <Shell title="Bạn sinh năm nào?">
        <AgeStep />
      </Shell>
    );
  }
  if (ageBand === "u16") {
    return (
      <Shell title="Viết mẹo">
        <div className="px-5 pt-4">
          <EmptyState
            art={<TrailArt size={150} />}
            title="Viết mẹo mở khi bạn đủ 16 tuổi. Bạn vẫn đọc và lưu mẹo thoải mái."
            action={
              <ButtonLink href={skill ? `/skills/${encodeURIComponent(skill)}` : "/discover"} size="md">
                Luyện tiếp
              </ButtonLink>
            }
          />
        </div>
      </Shell>
    );
  }
  return skill ? <Compose slug={skill} levelId={level ?? null} /> : <PickSkill />;
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col">
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback="/home" label="Đóng" />
        <h1 className="font-display text-title font-extrabold">{title}</h1>
      </header>
      {children}
    </main>
  );
}

/** Không có ?skill= : chọn trong các kỹ năng của mình. */
async function PickSkill() {
  const api = await getServerCaller();
  const me = await api.profile.me();
  return (
    <Shell title="Mẹo cho kỹ năng nào?">
      {me.featuredSkills.length === 0 ? (
        <div className="px-5 pt-4">
          <EmptyState
            art={<TrailArt size={150} />}
            title="Chọn một kỹ năng trước, rồi chia sẻ mẹo của bạn"
            action={
              <ButtonLink href="/discover" size="md">
                Khám phá
              </ButtonLink>
            }
          />
        </div>
      ) : (
        <ul className="flex flex-col pt-3">
          {me.featuredSkills.map((s) => (
            <li key={s.skillId}>
              <Link
                href={`/tips/new?skill=${s.slug}`}
                className="flex min-h-16 items-center gap-3.5 px-5 py-2.5 transition-colors hover:bg-surface active:bg-surface-2"
              >
                <LevelPatch
                  categorySlug={s.category.slug}
                  rarity={s.rarity}
                  state={s.level > 0 ? "earned" : "practicing"}
                  icon={skillIcon(s.slug, s.category.slug)}
                  size={44}
                />
                <span className="min-w-0 flex-1 truncate text-body font-semibold">{s.name}</span>
                <ChevronRight size={18} className="text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

async function Compose({ slug, levelId }: { slug: string; levelId: string | null }) {
  const api = await getServerCaller();
  const [d, limits, video] = await Promise.all([orNotFound(api.skill.detail({ slug })), api.tip.limits(), api.proof.limits()]);
  return (
    <TipComposer
      limits={{
        titleMax: limits.titleMax,
        bodyMax: limits.bodyMax,
        maxSteps: limits.maxSteps,
        stepMax: limits.stepMax,
        maxPerDay: limits.maxPerDay,
        image: limits.image,
        // Clip dùng chung giới hạn và gợi ý máy quay với video bằng chứng (D75).
        clip: { maxMb: limits.clip.maxMb, maxSeconds: limits.clip.maxSeconds, allowedTypes: limits.clip.allowedTypes, recorder: video.recorder },
      }}
      skill={{ id: d.id, slug: d.slug, name: d.name, categorySlug: d.category.slug, rarity: d.rarity }}
      levels={d.levels.map((l) => ({ skillLevelId: l.skillLevelId, level: l.level, title: l.title }))}
      initialLevelId={d.levels.some((l) => l.skillLevelId === levelId) ? levelId : null}
    />
  );
}
