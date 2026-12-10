"use client";
import { CloudOff } from "lucide-react";
import { useGate } from "@/components/gate";
import { useGuestState } from "@/lib/guest-progress";

/** Nhắc nhỏ, luôn hiện khi khách có mốc lưu tạm trên máy: bấm để mở sheet "Giữ tiến độ của bạn". */
export function GuestProgressChip() {
  const { viewer, requireAccount } = useGate();
  const n = useGuestState().ticks.length;
  if (viewer.signedIn || n === 0) return null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => requireAccount("progress")}
      className="inline-flex min-h-11 items-center text-[13px] font-semibold text-accent"
    >
      <span className="tabular inline-flex items-center gap-1.5 rounded-full border border-dashed border-accent-line bg-accent-soft px-3 py-1">
        <CloudOff size={14} aria-hidden />
        {n} mốc chưa lưu
      </span>
    </button>
  );
}
