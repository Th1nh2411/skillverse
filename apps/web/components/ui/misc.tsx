import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { initials } from "@/lib/skill-visual";

/** Thanh tiến độ. `tone` chọn màu phần đã đi: hổ phách cho XP, vải sáng cho kỹ năng. */
export function ProgressBar({
  value,
  max,
  tone = "accent",
  size = "md",
  label,
}: {
  value: number;
  max: number;
  tone?: "accent" | "thread" | "teal";
  size?: "sm" | "md";
  label: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const fill = tone === "accent" ? "bg-honey" : tone === "teal" ? "bg-teal" : "bg-trail";
  const h = size === "sm" ? "h-[5px]" : "h-2";
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className={`${h} w-full overflow-hidden rounded-full bg-surface-3 shadow-[inset_0_0_0_1px_var(--color-border)]`}
    >
      <div className={`${h} ${fill} rounded-full`} style={{ width: `${pct}%` }} />
    </div>
  );
}

const AVATAR_TONES = ["#3b4a2c", "#2b3a48", "#4a3a26", "#3a2f45", "#24433d"];

/** Avatar chữ cái đầu; màu nền cố định theo tên để dễ nhận ra. */
export function Avatar({
  name,
  size = 40,
  ring,
  className = "",
}: {
  name: string;
  size?: number;
  ring?: boolean;
  className?: string;
}) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = AVATAR_TONES[h % AVATAR_TONES.length];
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-[#f1eee4] ${
        ring ? "border-[3px] border-honey" : ""
      } ${className}`}
      style={{ width: size, height: size, background: bg, fontSize: Math.round(size * 0.36) }}
    >
      {initials(name)}
    </span>
  );
}

/**
 * Màn trống là lời mời hành động. `art` (hình minh họa nét tay) thay cho `icon` khi có; một dòng chữ là đủ.
 */
export function EmptyState({
  icon: Icon,
  art,
  title,
  action,
}: {
  icon?: LucideIcon;
  art?: ReactNode;
  title: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-card border border-dashed border-border-strong/70 px-6 py-9 text-center">
      {art ? <div className="text-muted">{art}</div> : Icon ? <Icon size={32} strokeWidth={1.8} className="text-muted" aria-hidden /> : null}
      <p className="max-w-[28ch] text-body font-semibold text-pretty">{title}</p>
      {action}
    </div>
  );
}

/** Khối chờ tải, giữ bố cục ổn định. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

/** Lỗi tải dữ liệu: câu ngắn + nút thử lại. */
export function QueryError({ onRetry, message = "Không tải được dữ liệu." }: { onRetry: () => void; message?: string }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 py-2">
      <p className="text-body text-danger">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="pressable inline-flex min-h-11 items-center rounded-ctl border border-btn-line bg-btn px-4 text-sm font-semibold text-text hover:bg-btn-hover"
      >
        Thử lại
      </button>
    </div>
  );
}
