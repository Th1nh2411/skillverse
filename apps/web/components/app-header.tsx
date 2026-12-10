import Link from "next/link";
import { Bell, MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { getServerCaller, getViewer } from "@/lib/server/trpc";

/** Header trang chính: thương hiệu, tin nhắn, chuông thông báo kèm số chưa đọc. */
export async function AppHeader({ extra }: { extra?: ReactNode }) {
  const api = await getServerCaller();
  // Dưới 16 tuổi: không có lối vào nhắn tin.
  const under16 = (await getViewer())?.ageBand === "u16";
  const { unreadCount } = await api.notification.list({}).catch(() => ({ unreadCount: 0 }));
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
        <Link
          href="/notifications"
          aria-label={unreadCount > 0 ? `Thông báo, ${unreadCount} chưa đọc` : "Thông báo"}
          className="pressable relative inline-flex size-11 items-center justify-center rounded-ctl text-text hover:bg-surface-2"
        >
          <Bell size={22} aria-hidden />
          {unreadCount > 0 ? (
            <span
              aria-hidden
              className="tabular absolute right-1 top-1 min-w-[18px] rounded-full border-2 border-bg bg-honey px-1 text-center text-[0.6875rem] font-bold leading-[14px] text-on-honey"
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : null}
        </Link>
      </div>
    </header>
  );
}
