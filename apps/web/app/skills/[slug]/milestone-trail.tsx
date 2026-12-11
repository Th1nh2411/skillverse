"use client";
import { Check, ChevronRight, CloudOff, Hourglass, Lightbulb, Lock, Video } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { MilestoneBar } from "@/components/ui/milestone";
import { MilestoneRulesInfo } from "@/components/milestone-rules";
import { MilestoneMeta } from "@/components/community/milestone-meta";
import { MarkLabel, TickNode, useMilestoneFlow, type MilestoneTarget, type TickState } from "@/components/milestone-tick";
import { SummitArt } from "@/components/illustrations";
import { useGate } from "@/components/gate";
import { trackOnce } from "@/lib/analytics";
import { useGuestState } from "@/lib/guest-progress";
import { milestoneName } from "@/lib/milestone";

export type TrailLevel = {
  skillLevelId: string;
  level: number;
  title: string | null;
  task: string | null;
  description: string | null;
  xpReward: number;
  checked: boolean;
  verified: boolean;
  /** Số mẹo gắn với mốc này (D82) và số người đang ở mốc này (D83). */
  tipCount: number;
  learnersHere: number;
};

/** Tiến độ = mốc cao nhất L mà mọi mốc 1..L đã tự đánh dấu hoặc đã được công nhận (khớp domain). */
function selfLevelOf(levels: TrailLevel[], checked: Set<number>): number {
  let l = 0;
  for (const lv of levels) {
    if (lv.verified || checked.has(lv.level)) l = lv.level;
    else break;
  }
  return l;
}

/**
 * Đường mốc của một kỹ năng: bấm vòng tròn để tự đánh dấu (✓), mốc đã được công nhận có đường khâu.
 * Mốc kế tiếp mở sẵn: "Xong rồi" (chính) và "Nhờ xác nhận" (tùy chọn, quay video).
 */
export function MilestoneTrail({
  slug,
  categorySlug,
  levels,
  verifiedLevel,
  pendingProofId,
  prerequisitesMet,
  requiredAgree,
  reviewerTitle,
}: {
  slug: string;
  categorySlug: string;
  levels: TrailLevel[];
  verifiedLevel: number;
  pendingProofId: string | null;
  prerequisitesMet: boolean | null;
  /** Số người đồng ý cần để chốt mốc đang nhờ xác nhận (`levels[].requiredAgree` từ máy chủ). */
  requiredAgree: number | null;
  reviewerTitle: string | null;
}) {
  const { viewer, requireAccount, under16 } = useGate();
  const guest = useGuestState();
  const serverSig = levels.map((l) => (l.checked ? "1" : "0")).join("");
  const [serverChecked, setChecked] = useState(() => new Set(levels.filter((l) => l.checked).map((l) => l.level)));
  // Dữ liệu máy chủ đổi (vd. vừa đồng bộ mốc của khách sau đăng nhập) → lấy lại trạng thái đánh dấu.
  const [seenSig, setSeenSig] = useState(serverSig);
  if (seenSig !== serverSig) {
    setSeenSig(serverSig);
    setChecked(new Set(levels.filter((l) => l.checked).map((l) => l.level)));
  }
  // Khách: mốc đánh dấu nằm trên máy (localStorage), ghép vào để hiển thị như người đã đăng nhập.
  const guestLevels = useMemo(
    () => (viewer.signedIn ? [] : guest.ticks.filter((t) => levels.some((l) => l.skillLevelId === t.id)).map((t) => t.level)),
    [viewer.signedIn, guest.ticks, levels],
  );
  const checked = useMemo(() => new Set([...serverChecked, ...guestLevels]), [serverChecked, guestLevels]);
  useEffect(() => {
    trackOnce("skill_view", { skill: slug, guest: !viewer.signedIn }, slug);
  }, [slug, viewer.signedIn]);
  const flow = useMilestoneFlow((level, on) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(level);
      else next.delete(level);
      return next;
    }),
  );
  const { pending, celebrate } = flow;
  const self = selfLevelOf(levels, checked);
  const max = levels.length;
  const verifyLevel = verifiedLevel + 1 <= max ? verifiedLevel + 1 : null;
  const locked = prerequisitesMet === false;

  const target = (lv: TrailLevel): MilestoneTarget => ({
    skillLevelId: lv.skillLevelId,
    level: lv.level,
    name: milestoneName(lv.title, lv.level),
    task: lv.task,
    slug,
    categorySlug,
  });

  const verifyAction = (compact: boolean) =>
    under16 ? null : !viewer.signedIn ? (
      <Button
        variant={compact ? "ghost" : "secondary"}
        size={compact ? "sm" : "md"}
        className={compact ? "-ml-3 self-start text-accent" : "flex-1"}
        aria-haspopup="dialog"
        onClick={() => requireAccount("verify")}
      >
        <Video size={17} aria-hidden />
        Nhờ xác nhận
      </Button>
    ) : pendingProofId ? (
      <ButtonLink href={`/proofs/${pendingProofId}`} variant="ghost" size="sm" className={compact ? "-ml-3 self-start" : ""}>
        <Hourglass size={16} aria-hidden />
        Chờ duyệt
      </ButtonLink>
    ) : (
      <ButtonLink
        href={`/proof/new?skill=${slug}`}
        variant={compact ? "ghost" : "secondary"}
        size={compact ? "sm" : "md"}
        className={compact ? "-ml-3 self-start text-accent" : "flex-1"}
      >
        <Video size={17} aria-hidden />
        Nhờ xác nhận
      </ButtonLink>
    );

  return (
    <section aria-labelledby="milestones" className="mt-6 flex flex-col">
      <div className="flex items-center gap-3 px-5">
        {/* Thanh mốc + "3/5" đã nói đủ; tiêu đề chỉ còn cho trình đọc màn hình. */}
        <h2 id="milestones" className="sr-only">
          {max} mốc
        </h2>
        <MilestoneBar value={self} max={max} verified={verifiedLevel} showCount className="flex-1" />
      </div>
      {guestLevels.length > 0 ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => requireAccount("progress")}
          className="ml-5 mt-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-full text-meta font-semibold text-accent"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-accent-line bg-accent-soft px-3 py-1">
            <CloudOff size={14} aria-hidden />
            Chưa lưu tiến độ
          </span>
        </button>
      ) : null}

      <ol className="mt-2 flex flex-col px-3">
        {levels.map((lv, i) => {
          const name = milestoneName(lv.title, lv.level);
          const state: TickState = lv.verified
            ? "verified"
            : checked.has(lv.level)
              ? "checked"
              : lv.level === self + 1
                ? "next"
                : "locked";
          const canCheck = state === "next" && !locked;
          const canUncheck = state === "checked" && lv.level === self;
          const onPress =
            state === "verified"
              ? () => flow.showVerified(target(lv))
              : canCheck
                ? () => flow.askCheck(target(lv))
                : canUncheck
                  ? () => flow.askUncheck(target(lv))
                  : undefined;
          const last = i === levels.length - 1;
          const isNext = state === "next";
          const meta = (
            <MilestoneMeta
              slug={slug}
              skillLevelId={lv.skillLevelId}
              name={name}
              tipCount={lv.tipCount}
              learnersHere={lv.learnersHere}
              always={isNext}
            />
          );

          const head = (
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={`text-lead font-bold leading-snug ${state === "locked" ? "text-muted" : "text-text"}`}>{name}</span>
              {state === "verified" || state === "checked" ? <MarkLabel verified={state === "verified"} /> : null}
              {/* Ít chữ: việc cần làm chỉ hiện sẵn ở mốc đang tới; mốc khác mở ra mới thấy. */}
              {lv.task && isNext ? <span className="line-clamp-2 text-sm leading-snug text-text">{lv.task}</span> : null}
            </span>
          );

          return (
            <li key={lv.level} className="flex gap-1">
              <span className="relative flex w-11 shrink-0 flex-col items-center self-stretch">
                <span className="relative mt-1">
                  <TickNode
                    state={state}
                    name={name}
                    celebrate={celebrate === lv.level}
                    disabled={pending}
                    onPress={onPress}
                  />
                </span>
                {!last ? (
                  <span
                    aria-hidden
                    className={`-mb-1 flex-1 border-l-2 ${
                      state === "verified" || state === "checked" ? "border-trail/70" : "border-dashed border-border-strong"
                    }`}
                  />
                ) : null}
              </span>

              {isNext ? (
                <div className="mb-3 mt-1 flex min-w-0 flex-1 flex-col gap-3 rounded-card bg-surface p-3.5 outline outline-1 outline-accent-line">
                  {head}
                  {meta}
                  {lv.description ? (
                    <p className="flex items-start gap-2 text-sm leading-relaxed text-muted">
                      <Lightbulb size={16} className="mt-0.5 shrink-0 text-accent" aria-label="Cách làm" />
                      <span>{lv.description}</span>
                    </p>
                  ) : null}
                  {locked ? (
                    <ButtonLink href={`/skills/tree/${categorySlug}`} variant="secondary" size="md" className="w-full">
                      <Lock size={17} aria-hidden />
                      Xem điều kiện
                    </ButtonLink>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <Button size="md" className="w-full" disabled={pending} onClick={() => flow.askCheck(target(lv))}>
                        <Check size={18} strokeWidth={3} aria-hidden />
                        Xong rồi
                      </Button>
                      {verifyLevel === lv.level && !under16 ? (
                        <div className="flex items-center gap-1">
                          {verifyAction(false)}
                          <span className="tabular shrink-0 px-1 text-meta font-bold text-accent">+{lv.xpReward} XP</span>
                          <MilestoneRulesInfo requiredAgree={requiredAgree} reviewerTitle={reviewerTitle} />
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mb-1 flex min-w-0 flex-1 flex-col">
                  {lv.description || lv.task ? (
                    <details className="group">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-ctl px-1 py-2 hover:bg-surface [&::-webkit-details-marker]:hidden">
                        {head}
                        <ChevronRight
                          size={18}
                          className="shrink-0 text-muted transition-transform group-open:rotate-90"
                          aria-label="Cách làm"
                        />
                      </summary>
                      {lv.task ? <p className="px-1 pb-1.5 text-sm leading-snug text-text">{lv.task}</p> : null}
                      {lv.description ? (
                        <p className="flex items-start gap-2 px-1 pb-2 text-sm leading-relaxed text-muted">
                          <Lightbulb size={16} className="mt-0.5 shrink-0" aria-hidden />
                          <span>{lv.description}</span>
                        </p>
                      ) : null}
                    </details>
                  ) : (
                    <div className="flex min-h-11 items-center px-1 py-2">{head}</div>
                  )}
                  {lv.tipCount > 0 || lv.learnersHere > 0 ? <div className="px-1 pb-2.5">{meta}</div> : null}
                  {verifyLevel === lv.level && state === "checked" && !under16 ? (
                    <div className="flex items-center px-1 pb-1">
                      {verifyAction(true)}
                      <MilestoneRulesInfo requiredAgree={requiredAgree} reviewerTitle={reviewerTitle} />
                    </div>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {flow.sheet}

      {self >= max ? (
        <div className="mx-5 mt-4 flex items-center gap-4 rounded-card border border-dashed border-border px-4 py-3">
          <SummitArt size={84} className="shrink-0 text-muted" />
          <p className="text-body font-semibold">Xong cả {max} mốc. Giỏi quá!</p>
        </div>
      ) : null}
    </section>
  );
}
