import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArtHeader, CampArt } from "@/components/illustrations";
import { SquadList } from "@/components/squads/squad-list";
import { BackButton } from "@/components/ui/back-button";
import { getFeatures } from "@/lib/server/features";
import { getServerCaller, getViewer } from "@/lib/server/trpc";

export const metadata: Metadata = { title: "Tổ đội", robots: { index: false, follow: false } };

/** /squads — riêng tư. Cờ `groups` tắt hoặc người dưới 16 tuổi → màn "không tìm thấy" sẵn có (D108, D109). */
export default async function SquadsPage() {
  const [features, viewer] = await Promise.all([getFeatures(), getViewer()]);
  if (!features.groups || !viewer || viewer.ageBand === "u16") notFound();
  const api = await getServerCaller();
  const [mine, me] = await Promise.all([api.squad.mine(), api.profile.me()]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-10">
      <ArtHeader art={<CampArt size={112} />}>
        <BackButton fallback="/profile" />
        <h1 className="font-display text-title font-extrabold leading-tight">Tổ đội</h1>
      </ArtHeader>
      <SquadList initial={mine} skills={me.featuredSkills.map((s) => ({ skillId: s.skillId, name: s.name }))} />
    </main>
  );
}
