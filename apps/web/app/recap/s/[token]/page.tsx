import type { Metadata } from "next";
import { cache } from "react";
import { ButtonLink } from "@/components/ui/button";
import { TrackView } from "@/components/track";
import { RecapPublicCard } from "@/components/retention/recap-public-card";
import { orNotFound } from "@/lib/server-errors";
import { getServerCaller, getViewer } from "@/lib/server/trpc";

type Params = { params: Promise<{ token: string }> };

/** Trang công khai theo mã mờ: không cần đăng nhập; mã sai / đã thu hồi → 404. */
const loadCard = cache(async (token: string) => {
  const api = await getServerCaller();
  return api.recap.shareCard({ token });
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { token } = await params;
  const card = await loadCard(token).catch(() => null);
  if (!card) return { title: "Tổng kết", robots: { index: false } };
  const title = `${card.user.displayName}: tổng kết ${card.monthLabel.toLowerCase()}`;
  const description = "Học kỹ năng mới theo từng mốc nhỏ trên SkillVerse. Vụng cũng được, miễn là bắt đầu.";
  const image = { url: `/og/recap/${token}`, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    // Thẻ cá nhân xem được qua liên kết nhưng không đưa vào công cụ tìm kiếm.
    robots: { index: false, follow: true },
    openGraph: { title, description, type: "article", url: `/recap/s/${token}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default async function RecapSharePage({ params }: Params) {
  const { token } = await params;
  const card = await orNotFound(loadCard(token));
  const viewer = await getViewer();
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col px-5 pb-[max(env(safe-area-inset-bottom),24px)] pt-8">
      <TrackView name="recap_view" scope="share" props={{ from: "share", guest: !viewer }} />
      <TrackView name="guest_landing" scope="recap" props={{ from: "recap", guest: !viewer }} />
      <p translate="no" className="font-display text-lead font-extrabold">
        SkillVerse
      </p>
      <h1 className="mb-4 mt-1 font-display text-display font-extrabold">Tổng kết {card.monthLabel.toLowerCase()}</h1>
      <RecapPublicCard recap={card} displayName={card.user.displayName} />
      <div className="mt-auto flex flex-col gap-2.5 pt-8">
        <ButtonLink href="/discover" className="w-full">
          Bắt đầu
        </ButtonLink>
      </div>
    </main>
  );
}
