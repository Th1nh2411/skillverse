"use client";
import Link from "next/link";
import { ArrowLeftRight, ChevronRight, Trophy, type LucideIcon } from "lucide-react";
import { useGate } from "@/components/gate";

/**
 * "Chơi cùng nhau" ở cuối Khám phá: Thử thách và Trao đổi kỹ năng cần đông người mới vui nên rời thanh dưới,
 * nằm ở đây (và trong menu hồ sơ) cho tới khi một kỹ năng đủ đông. Đường dẫn giữ nguyên.
 */
export function DiscoverMore() {
  const { viewer, under16 } = useGate();
  if (!viewer.signedIn) return null;
  return (
    <section aria-labelledby="together" className="mx-5 mt-6 flex flex-col border-t border-border pt-5">
      <h2 id="together" className="pb-1 text-lead font-bold">
        Chơi cùng nhau
      </h2>
      <Row href="/challenges" icon={Trophy} label="Thử thách" />
      {under16 ? null : <Row href="/swaps" icon={ArrowLeftRight} label="Trao đổi kỹ năng" />}
    </section>
  );
}

function Row({ href, icon: Icon, label }: { href: string; icon: LucideIcon; label: string }) {
  return (
    <Link href={href} className="-mx-2 flex min-h-14 items-center gap-3 rounded-ctl px-2 hover:bg-surface">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted">
        <Icon size={19} aria-hidden />
      </span>
      <span className="flex-1 text-body font-semibold">{label}</span>
      <ChevronRight size={18} className="text-muted" aria-hidden />
    </Link>
  );
}
