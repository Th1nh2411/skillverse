import type { Metadata } from "next";
import Link from "next/link";
import { Gem, Map as MapIcon, Sprout, Trophy } from "lucide-react";
import type { RouterOutputs } from "@skillverse/api";
import { signOut } from "@/auth";
import { getServerCaller } from "@/lib/server/trpc";
import { ButtonLink } from "@/components/ui/button";
import { AppHeader } from "@/components/app-header";
import { Avatar, EmptyState, ProgressBar } from "@/components/ui/misc";
import { TrailArt } from "@/components/illustrations";
import { CharacterCard } from "@/components/game/character-card";
import { Companion } from "@/components/game/companion/companion";
import { CompanionSpot } from "@/components/game/companion/spot";
import { PatchJacket } from "@/components/game/jacket/patch-jacket";
import { TrackView } from "@/components/track";
import { NextMilestoneCard } from "@/components/next-milestone";
import { pickNextSkill } from "@/lib/next-skill";
import { SkillProgressRow } from "@/components/skill-progress";
import { formatNumber } from "@/lib/skill-visual";
import { ProfileRetention } from "@/components/retention/profile-retention";
import { FoundingMark } from "@/components/community/founding-mark";
import { SettingsButton } from "./settings-button";
import { SquadsProfileLink } from "@/components/squads/entry";
import { ProfileTabs } from "./profile-tabs";

export const metadata: Metadata = { title: "Hồ sơ" };

type Profile = RouterOutputs["profile"]["me"];
type Featured = Profile["featuredSkills"][number];

async function logout() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const api = await getServerCaller();
  const p = await api.profile.me();
  const patches = await api.profile.patches({ handle: p.handle, limit: 12 }).catch(() => null);
  const treeCategory = p.topCategories[0]?.slug ?? p.featuredSkills[0]?.category.slug ?? "sinh-ton";
  const nextSkill = pickNextSkill(p.featuredSkills);

  return (
    <main className="flex flex-col">
      <AppHeader extra={<SettingsButton logout={logout} isEditor={p.isEditor} showInLearners={p.showInLearners} companion={p.companion} />} />

      {/* Dải đầu: tên + áo khoác huy hiệu (mốc đã xác nhận = miếng thêu, tự đánh dấu = nét phấn). */}
      <section className="relative mx-3 mt-2 flex flex-col gap-3 overflow-hidden rounded-hero border border-border bg-surface bg-dotgrid px-3.5 pb-3 pt-3.5">
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            <Avatar name={p.displayName} size={52} ring />
            <span
              className="tabular absolute -bottom-1 -right-1.5 min-w-7 rounded-ctl border-2 border-surface bg-honey px-1 py-px text-center font-display text-meta font-extrabold text-on-honey"
              aria-label={`Hạng ${p.xp.level}`}
            >
              {p.xp.level}
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="flex min-w-0 items-center gap-1.5 font-display text-title font-extrabold leading-tight">
              <span className="truncate">{p.displayName}</span>
              {p.isFounding ? <FoundingMark size={19} /> : null}
            </h1>
            <p className="truncate text-sm text-muted">@{p.handle}</p>
          </div>
          <dl className="tabular flex shrink-0 flex-col items-end gap-0.5 text-meta font-bold min-[380px]:flex-row min-[380px]:items-center min-[380px]:gap-3 min-[380px]:text-sm">
            <Stat icon={Sprout} value={p.stats.skillCount} label="Kỹ năng" />
            <Stat icon={Gem} value={p.stats.rareBadgeCount} label="Huy hiệu hiếm" accent />
            <Stat icon={Trophy} value={p.stats.challengeCount} label="Thử thách" />
          </dl>
        </div>
        {patches ? <PatchJacket handle={p.handle} initial={patches} own /> : null}
      </section>

      <section aria-label="Kinh nghiệm" className="flex flex-col gap-2 px-5 pt-6">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold">Hạng {p.xp.level + 1}</span>
          <span className="tabular text-muted">
            {formatNumber(p.xp.xpIntoLevel)} / {formatNumber(p.xp.xpForNextLevel)} XP
          </span>
        </div>
        <ProgressBar value={p.xp.xpIntoLevel} max={p.xp.xpForNextLevel} label={`Tiến độ lên hạng ${p.xp.level + 1}`} />
      </section>

      {nextSkill ? (
        <div className="mx-5 mt-6">
          <NextMilestoneCard s={nextSkill} />
        </div>
      ) : null}

      <ProfileRetention className="mx-5 mt-4" />

      <CharacterCard
        character={p.character}
        className="mx-5 mt-5"
        companion={<CompanionSpot companion={p.companion} size={104} bubble bubbleSide="right" className="flex-col-reverse !items-center" />}
      />
      <TrackView name="character_view" scope="profile" />

      <ProfileTabs
        initial={tab === "saved" ? "saved" : tab === "tips" ? "tips" : "skills"}
        handle={p.handle}
        skills={
          <section aria-labelledby="featured" className="flex flex-col pt-1">
            <div className="flex items-center justify-between px-5">
              <h2 id="featured" className="sr-only">
                Kỹ năng
              </h2>
              <SquadsProfileLink />
              <Link
                href={`/skills/tree/${treeCategory}`}
                aria-label="Cây kỹ năng (bản đồ)"
                className="pressable -mr-2 inline-flex size-11 items-center justify-center rounded-ctl text-accent hover:bg-surface-2"
              >
                <MapIcon size={21} aria-hidden />
              </Link>
            </div>

            {p.featuredSkills.length === 0 ? (
              <div className="px-5 pt-2">
                <EmptyState
                  art={p.companion ? <Companion {...p.companion} size={112} /> : <TrailArt size={150} />}
                  title="Chưa có kỹ năng nào. Chọn kỹ năng đầu tiên"
                  action={
                    <ButtonLink href="/discover" size="md">
                      Khám phá
                    </ButtonLink>
                  }
                />
              </div>
            ) : (
              <ul className="flex flex-col">
                {p.featuredSkills.map((s) => (
                  <FeaturedRow key={s.skillId} s={s} />
                ))}
              </ul>
            )}
          </section>
        }
      />
    </main>
  );
}

function Stat({ icon: Icon, value, label, accent }: { icon: typeof Sprout; value: number; label: string; accent?: boolean }) {
  return (
    <div className={`flex items-center gap-1 ${accent ? "text-accent" : ""}`}>
      <dt className="flex">
        <Icon size={15} className={accent ? "" : "text-muted"} aria-hidden />
        <span className="sr-only">{label}</span>
      </dt>
      <dd>{formatNumber(value)}</dd>
    </div>
  );
}

function FeaturedRow({ s }: { s: Featured }) {
  return (
    <li>
      <SkillProgressRow
        s={s}
        pending={s.pendingTargetLevel !== null}
      />
    </li>
  );
}
