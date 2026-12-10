import Link from "next/link";
import { MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { getViewer } from "@/lib/server/trpc";

/** Header trang chính: thương hiệu + tin nhắn. Chuông thông báo (kèm số chưa đọc) nằm ở thanh dưới. */
export async function AppHeader({ extra }: { extra?: ReactNode }) {
  // Dưới 16 tuổi: không có lối vào nhắn tin.
  const under16 = (await getViewer())?.ageBand === "u16";
  return (
    <header className="flex items-center justify-between px-5 pb-1 pt-3.5">
      <span translate="no" className="font-display text-title font-extrabold tracking-[-0.01em]">
        SkillVerse
      </span>
      <div className="-mr-2 flex items-center">
        {extra}
        {under16 ? null : (
          <Link
            href="/messages"
            aria-label="Tin nhắn"
            className="pressable inline-flex size-11 items-center justify-center rounded-ctl text-text hover:bg-surface-2"
          >
            <MessageCircle size={22} aria-hidden />
          </Link>
        )}
      </div>
    </header>
  );
}
