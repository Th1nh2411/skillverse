import Link from "next/link";
import { Lightbulb, Users } from "lucide-react";
import { formatNumber } from "@/lib/skill-visual";

/**
 * Dòng số liệu nhỏ dưới một mốc: bóng đèn + số mẹo (mở danh sách mẹo lọc theo mốc đó) và người + số người đang ở mốc.
 * `always`: hiện bóng đèn cả khi chưa có mẹo (mốc kế tiếp — lời mời viết mẹo đầu tiên).
 */
export function MilestoneMeta({
  slug,
  skillLevelId,
  name,
  tipCount,
  learnersHere,
  always,
  className = "",
}: {
  slug: string;
  skillLevelId: string;
  name: string;
  tipCount: number;
  learnersHere: number;
  always?: boolean;
  className?: string;
}) {
  const showTips = tipCount > 0 || always;
  if (!showTips && learnersHere <= 0) return null;
  return (
    <span className={`tabular flex items-center gap-3 text-meta font-semibold text-muted ${className}`}>
      {showTips ? (
        <Link
          href={`/skills/${slug}/tips?level=${skillLevelId}`}
          aria-label={`${tipCount} mẹo cho mốc ${name}`}
          className="pressable -mx-2 -my-2.5 inline-flex min-h-11 min-w-11 items-center gap-1 rounded-ctl px-2 text-accent hover:bg-surface-2"
        >
          <Lightbulb size={15} aria-hidden />
          {formatNumber(tipCount)}
        </Link>
      ) : null}
      {learnersHere > 0 ? (
        <span role="img" aria-label={`${learnersHere} người đang ở mốc này`} className="inline-flex items-center gap-1">
          <Users size={14} aria-hidden />
          <span aria-hidden>{formatNumber(learnersHere)}</span>
        </span>
      ) : null}
    </span>
  );
}
