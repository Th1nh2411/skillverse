import { Sprout, Tent } from "lucide-react";

export type RhythmWeek = { weekStart: string; state: "done" | "rest" | "none" | "current" };

/** "2026-12-07" → "07/12" */
const dayLabel = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const STATE_TEXT: Record<RhythmWeek["state"], string> = {
  done: "có luyện",
  rest: "tuần nghỉ",
  none: "trống",
  current: "tuần này",
};

/**
 * Tám tuần gần nhất, cũ bên trái, tuần này bên phải. Hình mang nghĩa, không cần chữ:
 *   có luyện = cúc vải có đường khâu · tuần nghỉ = chiếc lều nhỏ · trống = chấm rỗng · tuần này = vòng hổ phách.
 * Không có trạng thái "mất": tuần trống chỉ là một chấm rỗng yên lặng.
 * `pop` = tuần này vừa chuyển sang "có luyện" → cúc nảy nhẹ + vòng chỉ lan ra (CSS đã tắt khi reduced-motion).
 */
export function WeekMarks({ weeks, pop = false, className = "" }: { weeks: RhythmWeek[]; pop?: boolean; className?: string }) {
  return (
    <ol aria-label={`${weeks.length} tuần gần nhất`} className={`relative grid items-center ${className}`} style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
      {/* Đường mòn chấm bước chân nối các tuần */}
      <span aria-hidden className="pointer-events-none absolute inset-x-3 top-1/2 border-t-2 border-dotted border-border" />
      {weeks.map((w, i) => {
        const last = i === weeks.length - 1;
        return (
          <li key={w.weekStart} className="relative flex h-8 items-center justify-center">
            <span className="sr-only">
              Tuần từ {dayLabel(w.weekStart)}: {last && w.state === "done" ? "tuần này, có luyện" : STATE_TEXT[w.state]}
            </span>
            <Mark state={w.state} current={last} pop={pop && last} />
          </li>
        );
      })}
    </ol>
  );
}

function Mark({ state, current, pop }: { state: RhythmWeek["state"]; current: boolean; pop: boolean }) {
  if (state === "rest") {
    return (
      <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-teal-soft text-teal">
        <Tent size={16} strokeWidth={2} />
      </span>
    );
  }
  if (state === "none") {
    return <span aria-hidden className="size-2.5 rounded-full border-[1.5px] border-border-strong bg-surface" />;
  }
  if (state === "current") {
    return <span aria-hidden className="size-7 rounded-full border-2 border-accent bg-surface" />;
  }
  return (
    <span aria-hidden className="relative flex size-7 items-center justify-center">
      {pop ? <span className="tick-burst absolute inset-0 rounded-full" /> : null}
      <svg viewBox="0 0 28 28" width={28} height={28} className={`relative text-accent ${pop ? "tick-pop" : ""}`}>
        {current ? <circle cx="14" cy="14" r="13" fill="var(--color-surface)" stroke="currentColor" strokeWidth="1.5" /> : null}
        <circle cx="14" cy="14" r={current ? 9.5 : 10.5} fill="var(--color-accent-soft)" stroke="var(--color-accent-line)" strokeWidth="1" />
        <circle cx="14" cy="14" r={current ? 6.4 : 7.2} fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.6 2.2" strokeLinecap="round" />
        <circle cx="12.4" cy="14" r="1.1" fill="currentColor" />
        <circle cx="15.6" cy="14" r="1.1" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Con số lớn của nhịp. Chưa có nhịp → một mầm cây (lời mời bắt đầu), không bao giờ là "0" hay lời trách. */
export function RhythmNumeral({ weeks, pop = false, size = "lg" }: { weeks: number; pop?: boolean; size?: "lg" | "md" }) {
  if (weeks <= 0) {
    return (
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Sprout size={24} aria-hidden />
        <span className="sr-only">Chưa có nhịp. Luyện một buổi là bắt đầu.</span>
      </span>
    );
  }
  return (
    <p className="flex shrink-0 flex-col items-center leading-none" aria-label={`Nhịp tuần: ${weeks} tuần có luyện`}>
      <span aria-hidden className={`tabular font-display font-extrabold ${size === "lg" ? "text-hero" : "text-display"} ${pop ? "tick-pop" : ""}`}>
        {weeks}
      </span>
      <span aria-hidden className="text-caption font-semibold text-muted">
        tuần
      </span>
    </p>
  );
}
