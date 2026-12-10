import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { getServerCaller, getViewer } from "@/lib/server/trpc";
import { AppHeader } from "@/components/app-header";
import { NextMilestoneCard } from "@/components/next-milestone";
import { pickNextSkill } from "@/lib/next-skill";
import { RhythmCard } from "@/components/retention/rhythm-card";
import { CompanionSpot } from "@/components/game/companion/spot";
import { Feed } from "./feed";
import { GuestHome } from "./guest-home";

export const metadata: Metadata = {
  title: "SkillVerse: học cái mới, khoe từng mốc",
  description: "Chọn một kỹ năng vui, làm từng mốc nhỏ, khoe với bạn bè. Vụng cũng được, miễn là bắt đầu.",
  alternates: { canonical: "/home" },
  openGraph: {
    title: "SkillVerse: học cái mới, khoe từng mốc",
    description: "Chọn một kỹ năng vui, làm từng mốc nhỏ, khoe với bạn bè.",
    url: "/home",
  },
};

export default async function HomePage() {
  const api = await getServerCaller();
  const viewer = await getViewer();
  if (!viewer) {
    const discover = await api.discover.home({}).catch(() => null);
    return <GuestHome categories={(discover?.categories ?? []).map((c) => ({ slug: c.slug, name: c.name }))} />;
  }
  const [rhythm, queue, me] = await Promise.all([
    api.rhythm.me().catch(() => null),
    api.review.queue().catch(() => null),
    api.profile.me().catch(() => null),
  ]);
  const under16 = viewer.ageBand === "u16";
  const toReview = under16 ? 0 : (queue?.items.length ?? 0);
  const nextSkill = me ? pickNextSkill(me.featuredSkills) : null;
  const skills = (me?.featuredSkills ?? []).map((s) => ({ id: s.skillId, slug: s.slug, name: s.name, categorySlug: s.category.slug }));

  return (
    <main className="flex flex-col">
      <AppHeader />

      {toReview > 0 ? (
        <Link
          href="/review"
          className="mx-5 mt-4 flex min-h-14 items-center gap-3 rounded-card border border-teal/40 bg-teal-soft px-4 py-3 transition-colors hover:border-teal"
        >
          <ShieldCheck size={22} className="shrink-0 text-teal" aria-hidden />
          <span className="tabular flex-1 text-body font-semibold">{toReview} video chờ bạn xem giúp</span>
          <ChevronRight size={18} className="text-teal" aria-hidden />
        </Link>
      ) : null}

      {/* Bạn đồng hành đứng trên mép thẻ "mốc tiếp" và chào (D103); chưa chọn → quả trứng mời chọn. */}
      {me ? (
        <CompanionSpot
          companion={me.companion}
          size={76}
          bubble
          className={`relative z-10 mr-7 justify-end ${nextSkill ? "-mb-[22px] mt-1" : "mt-2"}`}
        />
      ) : null}
      {nextSkill ? (
        <div className="mx-5 mt-4">
          <NextMilestoneCard s={nextSkill} />
        </div>
      ) : null}

      {/* Nhịp tuần thay khối "Nhiệm vụ hôm nay" (không còn chuỗi ngày, không +XP theo ngày). */}
      {rhythm ? <RhythmCard rhythm={rhythm} skills={skills} className="mx-5 mt-4" /> : null}

      <Feed />
    </main>
  );
}
