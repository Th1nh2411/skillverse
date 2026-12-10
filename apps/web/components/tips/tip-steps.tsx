/**
 * "Thẻ các bước": các ghi chú nhỏ đánh số, vuốt ngang (scroll-snap) — bàn phím cuộn được nhờ tabIndex.
 * `stack`: xếp dọc (trang mẹo, nơi người ta đọc kỹ từng bước).
 */
export function TipSteps({ steps, stack, className = "" }: { steps: string[]; stack?: boolean; className?: string }) {
  if (steps.length === 0) return null;
  const note =
    "relative flex gap-2.5 rounded-ctl border border-border bg-surface-2 px-3 py-2.5 font-hand text-sm leading-snug text-text";
  const num = "tabular flex size-6 shrink-0 items-center justify-center rounded-full border border-accent-line bg-accent-soft text-caption font-bold text-accent";
  if (stack) {
    return (
      <ol aria-label="Các bước" className={`flex flex-col gap-2 ${className}`}>
        {steps.map((s, i) => (
          <li key={i} className={note}>
            <span aria-hidden className={num}>
              {i + 1}
            </span>
            <span className="min-w-0 break-words pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ol
      aria-label={`${steps.length} bước`}
      tabIndex={0}
      className={`no-scrollbar -mx-5 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain scroll-px-5 px-5 ${className}`}
    >
      {steps.map((s, i) => (
        <li key={i} className={`${note} ${steps.length === 1 ? "w-full" : "w-[78%]"} shrink-0 snap-start`}>
          <span aria-hidden className={num}>
            {i + 1}
          </span>
          <span className="line-clamp-4 min-w-0 break-words pt-0.5">{s}</span>
        </li>
      ))}
    </ol>
  );
}
