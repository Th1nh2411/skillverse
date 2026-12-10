import { Bookmark, Flag, Footprints, Heart, Lightbulb, ShieldCheck, Sprout, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/ui/misc";
import { HighlightArt } from "./recap-art";
import { highlightLine, STAT_LABEL, topStats, type RecapNumbers, type RecapStatKey } from "./recap-copy";

const ICON: Record<RecapStatKey, LucideIcon> = {
  milestonesDone: Flag,
  verified: ShieldCheck,
  practicedWeeks: Sprout,
  practiceCheckins: Footprints,
  tipsPosted: Lightbulb,
  savesReceived: Bookmark,
  likesReceived: Heart,
  newSkillsStarted: Sprout,
};

/** Thẻ tổng kết công khai: tên hiển thị, kỳ, một dòng vui và tối đa bốn con số. Không có dữ liệu cá nhân nào khác. */
export function RecapPublicCard({ recap, displayName }: { recap: RecapNumbers; displayName: string }) {
  const stats = topStats(recap, 4);
  return (
    <div className="flex flex-col items-center gap-4 rounded-hero border border-border bg-surface bg-dotgrid px-5 py-7 text-center">
      <HighlightArt highlight={recap.highlight} size={170} className="text-muted" />
      <div className="flex items-center gap-2.5">
        <Avatar name={displayName} size={36} />
        <p className="text-lead font-bold">{displayName}</p>
      </div>
      <p className="max-w-[24ch] font-hand text-lead text-text text-pretty">{highlightLine(recap.highlight, recap.month === null)}</p>
      {stats.length > 0 ? (
        <dl className={`grid w-full gap-y-4 pt-1 ${stats.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
          {stats.map(({ key, value }) => {
            const Icon = ICON[key];
            return (
              <div key={key} className="flex flex-col-reverse items-center gap-0.5">
                <dt className="text-meta text-muted">{STAT_LABEL[key]}</dt>
                <dd className={`tabular inline-flex items-center gap-1.5 font-display text-hero font-extrabold leading-none ${key === "verified" ? "text-teal" : ""}`}>
                  <Icon size={22} className={key === "verified" ? "text-teal" : "text-accent"} aria-hidden />
                  {value}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
      {recap.topSkill ? <p className="text-sm text-muted">Luyện nhiều nhất: <b className="font-semibold text-text">{recap.topSkill.name}</b></p> : null}
    </div>
  );
}
