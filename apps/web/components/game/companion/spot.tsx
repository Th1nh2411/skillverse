"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CompanionMood } from "@skillverse/validation";
import { Sheet } from "@/components/ui/sheet";
import { CompanionChooser } from "./chooser";
import { Companion, companionLabel, type CompanionLike } from "./companion";

/** Một câu rất ngắn theo tâm trạng (chữ viết tay). Không bao giờ trách móc hay giục. */
const LINES: Record<CompanionMood, string> = {
  celebrating: "Giỏi quá!",
  idle: "Đi thôi!",
  resting: "Nghỉ chút nhé",
};

/** Sheet chọn / đổi bạn đồng hành, dùng chung cho trang chủ, hồ sơ và cài đặt. */
export function CompanionSheet({
  open,
  onClose,
  current,
}: {
  open: boolean;
  onClose: () => void;
  current?: CompanionLike | null;
}) {
  const router = useRouter();
  return (
    <Sheet open={open} onClose={onClose} title="Bạn đồng hành">
      {open ? (
        <div className="pt-2">
          <CompanionChooser
            current={current ? { species: current.species, name: current.name ?? null } : null}
            stage={current?.stage ?? 3}
            submitLabel={current ? "Lưu" : "Chọn"}
            onDone={() => {
              onClose();
              router.refresh();
            }}
          />
        </div>
      ) : null}
    </Sheet>
  );
}

/** Chỗ trống mời chọn bạn đồng hành: quả trứng nét phấn. */
function EggInvite({ size, onClick }: { size: number; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Chọn bạn đồng hành"
      aria-haspopup="dialog"
      onClick={onClick}
      className="pressable inline-flex min-h-11 min-w-11 items-end justify-center rounded-ctl text-muted hover:text-text"
    >
      <svg viewBox="0 0 60 60" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M30 8 C19 8 12 24 12 35 C12 46 20 53 30 53 C40 53 48 46 48 35 C48 24 41 8 30 8 Z" strokeDasharray="6 4" />
        <path d="M30 24 v12 M24 30 h12" stroke="var(--color-accent)" strokeWidth={2.4} />
        <path d="M8 56 q11 -2 22 0 t22 0" strokeWidth={1.6} opacity={0.7} />
      </svg>
    </button>
  );
}

/**
 * Bạn đồng hành của chính người dùng ở một chỗ trên màn (trang chủ, hồ sơ): chạm để đổi / đặt tên.
 * Chưa chọn → quả trứng mời chọn. `bubble`: hiện lời chào viết tay bên cạnh.
 */
export function CompanionSpot({
  companion,
  size = 84,
  bubble = false,
  line,
  className = "",
  bubbleSide = "left",
}: {
  companion: CompanionLike | null;
  size?: number;
  bubble?: boolean;
  /** Ghi đè câu chào mặc định theo tâm trạng. */
  line?: string;
  className?: string;
  bubbleSide?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const mood = companion?.mood ?? "idle";
  return (
    <div className={`flex items-end gap-1.5 ${bubbleSide === "right" ? "flex-row-reverse" : ""} ${className}`}>
      {companion && bubble ? (
        <p aria-hidden className="cmp-bubble px-2.5 py-1 text-sm leading-tight text-text" style={{ marginBottom: Math.round(size * 0.5) }}>
          {line ?? LINES[mood]}
        </p>
      ) : null}
      {companion ? (
        <button
          type="button"
          aria-label={`${companionLabel(companion)}. Đổi bạn đồng hành`}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="pressable rounded-ctl"
        >
          <Companion {...companion} size={size} ground={false} />
        </button>
      ) : (
        <EggInvite size={Math.round(size * 0.62)} onClick={() => setOpen(true)} />
      )}
      <CompanionSheet open={open} onClose={() => setOpen(false)} current={companion} />
    </div>
  );
}

/** Dòng "Bạn đồng hành" trong sheet Cài đặt. */
export function CompanionSettingsRow({ className, companion }: { className: string; companion?: CompanionLike | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
        <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="text-muted" aria-hidden>
          <path d="M5 9 L4 3 L9.5 6" />
          <path d="M19 9 L20 3 L14.5 6" />
          <ellipse cx={12} cy={13} rx={8.5} ry={7.5} />
          <path d="M9 12 v1 M15 12 v1 M10.5 16 q1.5 1.2 3 0" />
        </svg>
        Bạn đồng hành
      </button>
      <CompanionSheet open={open} onClose={() => setOpen(false)} current={companion} />
    </>
  );
}
