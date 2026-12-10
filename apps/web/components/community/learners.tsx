"use client";
import Link from "next/link";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { Check, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { useGate } from "@/components/gate";
import { Button } from "@/components/ui/button";
import { MilestoneBar } from "@/components/ui/milestone";
import { Avatar, QueryError, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { formatNumber } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";
import { useSentinel } from "@/lib/use-sentinel";
import { CompanionAvatar } from "@/components/game/companion/companion";
import { FoundingMark } from "./founding-mark";

type Learner = RouterOutputs["skill"]["learners"]["items"][number];
type Preview = { handle: string; displayName: string; isFounding: boolean };

/**
 * "Đang học kỹ năng này" (D83): chồng ảnh đại diện + số người. Chạm để mở danh sách.
 * Không có chữ: biểu tượng người + con số; câu đầy đủ nằm trong tên truy cập.
 */
export function LearnersStrip({ slug, count, preview, maxLevel }: { slug: string; count: number; preview: Preview[]; maxLevel: number }) {
  const [open, setOpen] = useState(false);
  if (count <= 0) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${count} người đang học kỹ năng này`}
        onClick={() => setOpen(true)}
        className="pressable -my-1.5 inline-flex min-h-11 items-center gap-2 rounded-full pr-2 text-meta text-muted hover:text-text"
      >
        <span className="flex -space-x-2" aria-hidden>
          {preview.slice(0, 5).map((u) => (
            <Avatar key={u.handle} name={u.displayName} size={26} className="ring-2 ring-bg" />
          ))}
        </span>
        <span className="tabular inline-flex items-center gap-1">
          <Users size={14} aria-hidden />
          <b className="font-bold text-text">{formatNumber(count)}</b>
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Đang học">
        {open ? <LearnerList slug={slug} maxLevel={maxLevel} /> : null}
      </Sheet>
    </>
  );
}

function LearnerList({ slug, maxLevel }: { slug: string; maxLevel: number }) {
  const trpc = useTRPC();
  const q = useInfiniteQuery(
    trpc.skill.learners.infiniteQueryOptions({ skillSlug: slug, limit: 20 }, { getNextPageParam: (p) => p.nextCursor ?? undefined }),
  );
  const sentinel = useSentinel(Boolean(q.hasNextPage) && !q.isFetchingNextPage, () => void q.fetchNextPage());
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  if (q.isPending) {
    return (
      <div className="flex flex-col gap-2 pt-2">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  }
  if (q.error) return <QueryError onRetry={() => q.refetch()} message="Không tải được danh sách." />;
  return (
    <>
      <ul className="-mx-2 flex flex-col pt-1">
        {items.map((u) => (
          <LearnerRow key={u.handle} u={u} maxLevel={maxLevel} />
        ))}
      </ul>
      <div ref={sentinel} aria-hidden className="h-2" />
      {q.hasNextPage ? (
        <Button variant="ghost" size="md" className="w-full" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
          {q.isFetchingNextPage ? "Đang tải…" : "Xem thêm"}
        </Button>
      ) : null}
    </>
  );
}

function LearnerRow({ u, maxLevel }: { u: Learner; maxLevel: number }) {
  return (
    <li className="flex min-h-14 items-center gap-1 rounded-ctl pl-2 hover:bg-surface-2">
      <Link href={`/u/${u.handle}`} className="flex min-w-0 flex-1 items-center gap-4 py-2">
        <span className="relative shrink-0">
          <Avatar name={u.displayName} size={40} />
          {u.companion ? (
            <CompanionAvatar
              species={u.companion.species}
              stage={u.companion.stage}
              size={28}
              className="absolute -bottom-2 -right-2.5 rounded-full ring-2 ring-sheet"
            />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="flex min-w-0 items-center gap-1 text-body font-semibold text-text">
            <span className="truncate">{u.displayName}</span>
            {u.isFounding ? <FoundingMark size={15} /> : null}
          </span>
          <MilestoneBar value={u.selfLevel} max={maxLevel} verified={u.verifiedCount} showNext={false} showCount className="max-w-[200px]" />
        </span>
      </Link>
      {u.isMe ? null : <FollowIcon handle={u.handle} name={u.displayName} initial={u.followedByMe} />}
    </li>
  );
}

/** Nút theo dõi gọn (chỉ biểu tượng) trong danh sách người học. */
function FollowIcon({ handle, name, initial }: { handle: string; name: string; initial: boolean }) {
  const trpc = useTRPC();
  const { requireAccount } = useGate();
  const [on, setOn] = useState(initial);
  const follow = useMutation(trpc.social.follow.mutationOptions({ onError: () => setOn(false) }));
  const unfollow = useMutation(trpc.social.unfollow.mutationOptions({ onError: () => setOn(true) }));
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Bỏ theo dõi ${name}` : `Theo dõi ${name}`}
      disabled={follow.isPending || unfollow.isPending}
      onClick={() => {
        if (!requireAccount("follow")) return;
        setOn(!on);
        if (on) unfollow.mutate({ handle });
        else follow.mutate({ handle });
      }}
      className={`pressable inline-flex size-11 shrink-0 items-center justify-center rounded-ctl hover:bg-surface-3 ${
        on ? "text-teal" : "text-accent"
      }`}
    >
      {on ? <Check size={20} strokeWidth={2.6} aria-hidden /> : <UserPlus size={20} aria-hidden />}
    </button>
  );
}
