"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bell, Compass, House, LogIn, Plus, User } from "lucide-react";
import { useGate } from "@/components/gate";
import { loginHref } from "@/lib/safe-next";
import { useTRPC } from "@/lib/trpc";

const items = [
  { href: "/home", label: "Trang chủ", Icon: House },
  { href: "/discover", label: "Khám phá", Icon: Compass },
  { href: "/proof/new", label: "Gửi video", Icon: Plus, primary: true },
  { href: "/notifications", label: "Thông báo", Icon: Bell },
  { href: "/profile", label: "Hồ sơ", Icon: User },
] as const;

type Item = { href: string; label: string; Icon: typeof House; primary?: boolean };

/**
 * Thanh dưới cho người đã đăng nhập: Trang chủ / Khám phá / "+" / Thông báo / Hồ sơ.
 * Thử thách và Trao đổi kỹ năng (cần đông người mới vui) nằm trong Khám phá và menu hồ sơ, không chiếm chỗ ở đây.
 */
export function BottomNav() {
  const pathname = usePathname();
  const { viewer, under16 } = useGate();
  const trpc = useTRPC();
  const onNotifications = pathname === "/notifications";
  // Số chưa đọc: hỏi lại mỗi khi đổi màn; đang ở màn Thông báo thì coi như đã xem.
  const enabled = viewer.signedIn && !onNotifications;
  const { data: unreadCount, refetch } = useQuery({
    ...trpc.notification.list.queryOptions({}),
    enabled,
    select: (d) => d.unreadCount,
  });
  useEffect(() => {
    if (enabled) void refetch({ cancelRefetch: false });
  }, [pathname, enabled, refetch]);
  const unread = onNotifications ? 0 : (unreadCount ?? 0);
  // Khách: chỉ những màn xem được + "Đăng nhập". Dưới 16 tuổi: không có lối vào gửi video.
  const shown: Item[] = !viewer.signedIn
    ? [items[0], items[1], { href: loginHref(pathname), label: "Đăng nhập", Icon: LogIn }]
    : under16
      ? items.filter((it) => !("primary" in it))
      : [...items];
  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-nav pb-[max(env(safe-area-inset-bottom),10px)] pt-1.5"
    >
      <ul
        className="mx-auto grid max-w-[560px] items-center px-2"
        style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
      >
        {shown.map((it) => {
          const active = pathname === it.href || pathname.startsWith(`${it.href}/`);
          const guestLogin = it.Icon === LogIn;
          const badge = it.Icon === Bell && unread > 0;
          if (it.primary) {
            return (
              <li key={it.href} className="flex justify-center">
                <Link
                  href={it.href}
                  aria-label={it.label}
                  className="pressable flex size-[50px] items-center justify-center rounded-card border border-btn-line bg-btn text-accent outline-[1.5px] outline-offset-[-5px] outline-dashed outline-accent-line hover:bg-btn-hover"
                >
                  <it.Icon size={24} strokeWidth={2.4} aria-hidden />
                </Link>
              </li>
            );
          }
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                aria-label={badge ? `Thông báo, ${unread} chưa đọc` : undefined}
                className={`pressable flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-ctl text-caption leading-none ${
                  active || guestLogin ? "font-bold text-accent" : "font-medium text-muted hover:text-text"
                }`}
              >
                <span
                  className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-colors ${active ? "bg-accent-soft" : ""}`}
                >
                  <it.Icon size={21} strokeWidth={active ? 2.3 : 2} aria-hidden />
                  {badge ? (
                    <span
                      aria-hidden
                      className="tabular absolute -top-1 right-1 min-w-[18px] rounded-full border-2 border-nav bg-honey px-1 text-center text-[0.6875rem] font-bold leading-[14px] text-on-honey"
                    >
                      {unread > 9 ? "9+" : unread}
                    </span>
                  ) : null}
                </span>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
