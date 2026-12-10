"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, House, LogIn, Plus, Trophy, User } from "lucide-react";
import { useGate } from "@/components/gate";
import { loginHref } from "@/lib/safe-next";

const items = [
  { href: "/home", label: "Trang chủ", Icon: House },
  { href: "/discover", label: "Khám phá", Icon: Compass },
  { href: "/proof/new", label: "Gửi video", Icon: Plus, primary: true },
  { href: "/challenges", label: "Thử thách", Icon: Trophy },
  { href: "/profile", label: "Hồ sơ", Icon: User },
] as const;

type Item = { href: string; label: string; Icon: typeof House; primary?: boolean };

export function BottomNav() {
  const pathname = usePathname();
  const { viewer, under16 } = useGate();
  // Khách: chỉ những màn xem được + "Đăng nhập". Dưới 16 tuổi: không có lối vào gửi video.
  const shown: Item[] = !viewer.signedIn
    ? [items[0], items[1], { href: loginHref(pathname), label: "Đăng nhập", Icon: LogIn }]
    : under16
      ? items.filter((it) => !("primary" in it))
      : [...items];
  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-surface-2 bg-nav pb-[max(env(safe-area-inset-bottom),12px)] pt-2"
    >
      <ul
        className="mx-auto grid max-w-[560px] items-center px-2"
        style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}
      >
        {shown.map((it) => {
          const active = pathname === it.href || pathname.startsWith(`${it.href}/`);
          const guestLogin = it.Icon === LogIn;
          if (it.primary) {
            return (
              <li key={it.href} className="flex justify-center">
                <Link
                  href={it.href}
                  aria-label={it.label}
                  className="flex size-[52px] items-center justify-center rounded-[16px] bg-accent text-on-accent"
                >
                  <it.Icon size={26} strokeWidth={2} aria-hidden />
                </Link>
              </li>
            );
          }
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-11 flex-col items-center justify-center gap-[3px] text-[11px] ${
                  active || guestLogin ? "font-semibold text-accent" : "text-muted"
                }`}
              >
                <it.Icon size={22} strokeWidth={2} aria-hidden />
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
