/**
 * Dấu "Thành viên sáng lập" (D84): một miếng vải tròn nhỏ có đường khâu, đặt ngay sau tên.
 * Một component dùng chung cho mọi nơi `isFounding` là true. Chữ chỉ nằm trong tên truy cập và tooltip.
 */
export const FOUNDING_LABEL = "Thành viên sáng lập";

export function FoundingMark({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={FOUNDING_LABEL}
      title={FOUNDING_LABEL}
      data-founding
      className={`inline-flex shrink-0 align-[-0.18em] text-accent ${className}`}
    >
      <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden>
        <circle cx="10" cy="10" r="9.2" className="fill-accent-soft" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="10" cy="10" r="6.6" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 1.9" strokeLinecap="round" />
        <path d="M10 6.9l.95 1.95 2.15.3-1.55 1.5.37 2.15L10 11.8l-1.92 1 .37-2.15-1.55-1.5 2.15-.3z" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Tên hiển thị kèm dấu sáng lập (nếu có). Dùng trong dòng chữ: tên bị cắt bằng `truncate` ở phần tử cha. */
export function NameWithMark({ name, isFounding, className = "" }: { name: string; isFounding?: boolean | null; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 max-w-full items-center gap-1 ${className}`}>
      <span className="truncate">{name}</span>
      {isFounding ? <FoundingMark /> : null}
    </span>
  );
}
