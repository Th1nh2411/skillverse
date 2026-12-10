"use client";
import Link from "next/link";
import { ArrowLeftRight, Bell, Gavel, LogOut, Settings, Trophy } from "lucide-react";
import { useState } from "react";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/theme-toggle";
import { InstallRow } from "@/components/install-row";
import { useGate } from "@/components/gate";
import { CompanionSettingsRow } from "@/components/game/companion/spot";
import type { CompanionLike } from "@/components/game/companion/companion";
import { LearnersPrivacyToggle } from "@/components/community/privacy-toggle";
import { usePushSignOut } from "@/components/retention/push-signout";
import { PhoneSettingsRow } from "@/components/phone/phone-row";

const row =
  "-mx-2 flex min-h-12 w-[calc(100%+16px)] items-center gap-3 rounded-ctl px-2 text-body font-semibold text-text hover:bg-surface-3";

export function SettingsButton({
  logout,
  isEditor,
  showInLearners,
  companion,
}: {
  logout: () => Promise<void>;
  isEditor?: boolean;
  /** Quyền riêng tư (D83): có hiện trong danh sách "Đang học" của kỹ năng không. Bỏ trống → không hiện công tắc. */
  showInLearners?: boolean | null;
  /** Bạn đồng hành hiện tại (null = chưa chọn) để mở sẵn trong sheet đổi. */
  companion?: CompanionLike | null;
}) {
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
          <CompanionSettingsRow className={row} companion={companion} />
          <ThemeToggle className={row} />
          <InstallRow className={row} />
          {typeof showInLearners === "boolean" ? <LearnersPrivacyToggle initial={showInLearners} className={row} /> : null}
          {open ? <PhoneSettingsRow className={row} /> : null}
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
