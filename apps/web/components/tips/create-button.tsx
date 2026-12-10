"use client";
import Link from "next/link";
import { Lightbulb, Plus, Video } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";

const tile =
  "pressable flex min-h-[112px] flex-1 flex-col items-center justify-center gap-1.5 rounded-card border border-btn-line bg-btn px-3 py-4 text-center hover:bg-btn-hover";

/**
 * Nút "+" ở thanh dưới: mở sheet chọn đăng "Mẹo" (chữ, ảnh hoặc clip ngắn) hay "Video" (nhờ xác nhận mốc).
 * Vẫn là miếng giấy viền khâu — không phải nút mật ong (mỗi màn một hành động chính).
 */
export function CreateButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Đăng mới"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="pressable flex size-[50px] items-center justify-center rounded-card border border-btn-line bg-btn text-accent outline-[1.5px] outline-offset-[-5px] outline-dashed outline-accent-line hover:bg-btn-hover"
      >
        <Plus size={24} strokeWidth={2.4} aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Bạn muốn chia sẻ gì?">
        <div className="flex gap-3 pt-3">
          <Link href="/tips/new" onClick={() => setOpen(false)} className={tile}>
            <Lightbulb size={30} className="text-accent" aria-hidden />
            <span className="text-lead font-bold text-text">Mẹo</span>
            <span className="text-caption text-muted">Chữ, ảnh hoặc clip ngắn</span>
          </Link>
          <Link href="/proof/new" onClick={() => setOpen(false)} className={tile}>
            <Video size={30} className="text-teal" aria-hidden />
            <span className="text-lead font-bold text-text">Video</span>
            <span className="text-caption text-muted">Nhờ xác nhận một mốc</span>
          </Link>
        </div>
      </Sheet>
    </>
  );
}
