import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerCaller } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { TipComposer } from "@/components/tips/tip-composer";

export const metadata: Metadata = { title: "Sửa mẹo", robots: { index: false } };

/** Tác giả sửa chữ / các bước / mốc trong thời hạn sửa (24 giờ). Hết hạn hoặc không phải tác giả → về trang mẹo. */
export default async function EditTipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const api = await getServerCaller();
  const t = await orNotFound(api.tip.get({ id }));
  if (!t.canEdit) redirect(`/tips/${t.id}`);
  const [d, limits, video] = await Promise.all([orNotFound(api.skill.detail({ slug: t.skill.slug })), api.tip.limits(), api.proof.limits()]);
  return (
    <TipComposer
      limits={{
        titleMax: limits.titleMax,
        bodyMax: limits.bodyMax,
        maxSteps: limits.maxSteps,
        stepMax: limits.stepMax,
        maxPerDay: limits.maxPerDay,
        image: limits.image,
        clip: { maxMb: limits.clip.maxMb, maxSeconds: limits.clip.maxSeconds, allowedTypes: limits.clip.allowedTypes, recorder: video.recorder },
      }}
      skill={{ id: t.skill.id, slug: t.skill.slug, name: t.skill.name, categorySlug: t.skill.category.slug, rarity: t.skill.rarity }}
      levels={d.levels.map((l) => ({ skillLevelId: l.skillLevelId, level: l.level, title: l.title }))}
      initialLevelId={t.milestone?.skillLevelId ?? null}
      edit={{ id: t.id, title: t.title, body: t.body, steps: t.steps, hasMedia: t.media !== null }}
    />
  );
}
