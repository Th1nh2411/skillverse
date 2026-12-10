"use client";
import Link from "next/link";
import { Flag, Lightbulb } from "lucide-react";
import { FoundingMark } from "@/components/community/founding-mark";
import { Avatar } from "@/components/ui/misc";
import { milestoneName } from "@/lib/milestone";
import { timeAgo } from "@/lib/time";
import { TipActions } from "./tip-actions";
import { TipMediaView } from "./tip-media";
import { TipSteps } from "./tip-steps";
import type { TipCardData } from "./types";

/** Chip mốc mà mẹo giúp: lá cờ nhỏ + tên mốc. */
export function MilestoneChip({ skillSlug, milestone }: { skillSlug?: string; milestone: NonNullable<TipCardData["milestone"]> }) {
  const name = milestoneName(milestone.title, milestone.level);
  const cls =
    "inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-caption font-semibold text-accent";
  const inner = (
    <>
      <Flag size={12} strokeWidth={2.4} className="shrink-0" aria-hidden />
      <span className="sr-only">Mốc </span>
      <span className="truncate">{name}</span>
    </>
  );
  // Vùng chạm 44px quanh viên chip nhỏ (lề âm để không đẩy bố cục).
  return skillSlug ? (
    <Link
      href={`/skills/${skillSlug}/tips?level=${milestone.skillLevelId}`}
      className="group -my-2.5 inline-flex min-h-11 min-w-11 max-w-full items-center"
    >
      <span className={`${cls} group-hover:border-accent`}>{inner}</span>
    </Link>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

/** Dòng tác giả: avatar nhỏ, tên (+ dấu sáng lập), kỹ năng, thời gian. */
export function TipByline({ tip, showSkill = true }: { tip: TipCardData; showSkill?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-meta text-muted">
      <Link
        href={`/u/${tip.author.handle}`}
        className="-my-1.5 flex min-h-11 min-w-0 items-center gap-2 font-semibold text-text hover:underline"
      >
        <Avatar name={tip.author.displayName} size={26} />
        <span className="truncate">{tip.author.displayName}</span>
        {tip.author.isFounding ? <FoundingMark size={15} /> : null}
      </Link>
      {showSkill && tip.skill ? (
        <span className="truncate">
          <Link href={`/skills/${tip.skill.slug}`} className="hover:underline">
            {tip.skill.name}
          </Link>
        </span>
      ) : null}
      <time dateTime={tip.createdAt.toISOString()} className="ml-auto shrink-0" suppressHydrationWarning>
        {timeAgo(tip.createdAt)}
      </time>
    </div>
  );
}

/**
 * Thẻ mẹo trong danh sách (bảng tin, trang kỹ năng, hồ sơ). Tiêu đề là liên kết tới trang mẹo;
 * hình / clip, các bước vuốt ngang, rồi hàng thích / bình luận / Lưu bằng biểu tượng + số.
 */
export function TipCard({ tip, showSkill = true, className = "" }: { tip: TipCardData; showSkill?: boolean; className?: string }) {
  const href = `/tips/${tip.id}`;
  return (
    <article data-tip={tip.id} className={`flex flex-col gap-2.5 px-5 py-4 ${className}`}>
      <TipByline tip={tip} showSkill={showSkill} />
      <div className="flex flex-col gap-1.5">
        <h3 className="text-lead font-bold leading-snug">
          <Link href={href} className="-my-3 block py-3 hover:underline">
            <Lightbulb size={17} className="mr-1.5 inline -translate-y-0.5 text-accent" aria-hidden />
            {tip.title}
          </Link>
        </h3>
        {tip.milestone ? (
          <div className="flex">
            <MilestoneChip skillSlug={tip.skill?.slug} milestone={tip.milestone} />
          </div>
        ) : null}
      </div>
      {tip.media ? <TipMediaView tipId={tip.id} media={tip.media} alt={tip.title} /> : null}
      {tip.steps.length > 0 ? (
        <TipSteps steps={tip.steps} />
      ) : tip.body ? (
        <p className="line-clamp-3 whitespace-pre-line break-words text-body leading-relaxed">{tip.body}</p>
      ) : null}
      <TipActions tip={tip} commentsHref={`${href}#binh-luan`} className="-mb-2" />
    </article>
  );
}
