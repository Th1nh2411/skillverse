"use client";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Clock, Flag, Flame, PenLine } from "lucide-react";
import { useState } from "react";
import { NotebookArt } from "@/components/illustrations";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, QueryError, Skeleton } from "@/components/ui/misc";
import { milestoneName } from "@/lib/milestone";
import { formatNumber } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";
import { useSentinel } from "@/lib/use-sentinel";
import { TipCard } from "./tip-card";
import { tipFromView, type TipView } from "./types";

type Sort = "top" | "new";
type LevelOpt = { skillLevelId: string; level: number; title: string | null; tipCount: number };

const chip = (on: boolean) =>
  `pressable inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${
    on ? "border-text bg-text text-bg" : "border-btn-line bg-btn text-text hover:bg-btn-hover"
  }`;

function Loading() {
  return (
    <div className="flex flex-col gap-3 px-5 pt-4">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-40" />
      <Skeleton className="h-6 w-1/2" />
    </div>
  );
}

function Cards({ items, showSkill }: { items: TipView[]; showSkill: boolean }) {
  return (
    <ul className="flex flex-col">
      {items.map((t) => (
        <li key={t.id} className="border-b border-border last:border-0">
          <TipCard tip={tipFromView(t)} showSkill={showSkill} />
        </li>
      ))}
    </ul>
  );
}

function More({ q }: { q: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown } }) {
  const sentinel = useSentinel(q.hasNextPage && !q.isFetchingNextPage, () => void q.fetchNextPage());
  return (
    <>
      <div ref={sentinel} aria-hidden className="h-2" />
      {q.hasNextPage ? (
        <div className="flex justify-center pb-4">
          <Button variant="ghost" size="md" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
            {q.isFetchingNextPage ? "Đang tải…" : "Xem thêm"}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/**
 * Toàn bộ mẹo của một kỹ năng: lọc theo mốc (chip), xếp "Hay nhất" / "Mới", cuộn tới cuối tự tải thêm.
 * Bộ lọc nằm trên URL (?level=&sort=) để chia sẻ và mở lại đúng chỗ.
 */
export function SkillTipList({
  slug,
  levels,
  initialLevel,
  initialSort,
}: {
  slug: string;
  levels: LevelOpt[];
  initialLevel: string | null;
  initialSort: Sort;
}) {
  const trpc = useTRPC();
  const [level, setLevel] = useState<string | null>(initialLevel);
  const [sort, setSort] = useState<Sort>(initialSort);
  const q = useInfiniteQuery(
    trpc.tip.listBySkill.infiniteQueryOptions(
      { skillSlug: slug, skillLevelId: level ?? undefined, sort, limit: 10 },
      { getNextPageParam: (p) => p.nextCursor ?? undefined },
    ),
  );
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  function sync(nextLevel: string | null, nextSort: Sort) {
    setLevel(nextLevel);
    setSort(nextSort);
    const u = new URL(window.location.href);
    if (nextLevel) u.searchParams.set("level", nextLevel);
    else u.searchParams.delete("level");
    if (nextSort === "new") u.searchParams.set("sort", "new");
    else u.searchParams.delete("sort");
    window.history.replaceState(null, "", u);
  }

  const writeHref = `/tips/new?skill=${slug}${level ? `&level=${level}` : ""}`;
  return (
    <div className="flex flex-col">
      <div role="group" aria-label="Lọc theo mốc" className="no-scrollbar flex gap-2 overflow-x-auto px-5 pt-2">
        <button type="button" aria-pressed={level === null} onClick={() => sync(null, sort)} className={chip(level === null)}>
          Tất cả
        </button>
        {levels.map((l) => {
          const on = level === l.skillLevelId;
          return (
            <button key={l.skillLevelId} type="button" aria-pressed={on} onClick={() => sync(on ? null : l.skillLevelId, sort)} className={chip(on)}>
              <Flag size={14} aria-hidden />
              {milestoneName(l.title, l.level)}
              {l.tipCount > 0 ? <span className="tabular opacity-70">{formatNumber(l.tipCount)}</span> : null}
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 px-5 pt-3">
        <div role="group" aria-label="Sắp xếp" className="inline-flex rounded-ctl border border-btn-line bg-btn">
          {(
            [
              { k: "top", label: "Hay nhất", Icon: Flame },
              { k: "new", label: "Mới", Icon: Clock },
            ] as const
          ).map(({ k, label, Icon }) => (
            <button
              key={k}
              type="button"
              aria-pressed={sort === k}
              onClick={() => sync(level, k)}
              className={`pressable inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-3 text-meta font-semibold ${
                sort === k ? "bg-accent-soft text-accent" : "text-muted hover:text-text"
              }`}
            >
              <Icon size={15} aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <ButtonLink href={writeHref} size="md">
          <PenLine size={17} aria-hidden />
          Viết mẹo
        </ButtonLink>
      </div>

      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <div className="px-5 pt-4">
          <QueryError onRetry={() => q.refetch()} message="Không tải được mẹo." />
        </div>
      ) : items.length === 0 ? (
        <div className="px-5 pt-5">
          <EmptyState art={<NotebookArt size={140} />} title="Chưa có mẹo nào ở đây. Bạn viết mẹo đầu tiên nhé" />
        </div>
      ) : (
        <div className="pt-1">
          <Cards items={items} showSkill={false} />
          <More q={q} />
        </div>
      )}
    </div>
  );
}

/** Mẹo của một người (hồ sơ), mới nhất trước. `own`: hồ sơ của chính mình → màn trống mời viết mẹo. */
export function UserTipList({ handle, own }: { handle: string; own?: boolean }) {
  const trpc = useTRPC();
  const q = useInfiniteQuery(
    trpc.tip.listByUser.infiniteQueryOptions({ handle, limit: 10 }, { getNextPageParam: (p) => p.nextCursor ?? undefined }),
  );
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  if (q.isPending) return <Loading />;
  if (q.error) {
    return (
      <div className="px-5 pt-3">
        <QueryError onRetry={() => q.refetch()} message="Không tải được mẹo." />
      </div>
    );
  }
  if (items.length === 0) {
    return own ? (
      <div className="px-5 pt-3">
        <EmptyState
          art={<NotebookArt size={140} />}
          title="Bạn chưa viết mẹo nào. Chia sẻ một mẹo nhỏ bạn vừa học được"
          action={
            <ButtonLink href="/tips/new" size="md">
              <PenLine size={17} aria-hidden />
              Viết mẹo
            </ButtonLink>
          }
        />
      </div>
    ) : (
      <p className="px-5 pt-2 text-sm text-muted">Chưa có mẹo nào.</p>
    );
  }
  return (
    <>
      <Cards items={items} showSkill />
      <More q={q} />
    </>
  );
}
