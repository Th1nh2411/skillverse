"use client";
import Link from "next/link";
import { ArrowLeftRight, Bell, Gavel, LogOut, Settings, Trophy } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/theme-toggle";
import { InstallRow } from "@/components/install-row";
import { useGate } from "@/components/gate";
import { usePushSignOut } from "@/components/retention/push-signout";

const row =
  "-mx-2 flex min-h-12 w-[calc(100%+16px)] items-center gap-3 rounded-ctl px-2 text-body font-semibold text-text hover:bg-surface-3";

export function SettingsButton({ logout, isEditor }: { logout: () => Promise<void>; isEditor?: boolean }) {
  const [open, setOpen] = useState(false);
  const { under16 } = useGate();
  const pushSignOut = usePushSignOut();
  return (
    <>
      <IconButton label="Cài đặt" icon={Settings} aria-haspopup="dialog" onClick={() => setOpen(true)} />
      <Sheet open={open} onClose={() => setOpen(false)} title="Cài đặt">
        <div className="flex flex-col pt-2">
          <Link href="/settings/notifications" className={row}>
            <Bell size={20} className="text-muted" aria-hidden />
            Thông báo
          </Link>
          <Link href="/challenges" className={row}>
            <Trophy size={20} className="text-muted" aria-hidden />
            Thử thách
          </Link>
          {under16 ? null : (
            <Link href="/swaps" className={row}>
              <ArrowLeftRight size={20} className="text-muted" aria-hidden />
              Trao đổi kỹ năng
            </Link>
          )}
          {isEditor ? (
            <Link href="/admin" className={row}>
              <Gavel size={20} className="text-muted" aria-hidden />
              Quản trị
            </Link>
          ) : null}
          <ThemeToggle className={row} />
          <InstallRow className={row} />
          {/* Đăng xuất: gỡ đăng ký thông báo đẩy của máy này trước (push.unsubscribe + sub.unsubscribe), rồi mới thoát phiên. */}
          <form
            action={async () => {
              await pushSignOut();
              await logout();
            }}
          >
            <button type="submit" className={row}>
              <LogOut size={20} className="text-muted" aria-hidden />
              Đăng xuất
            </button>
          </form>
        </div>
      </Sheet>
    </>
  );
}
