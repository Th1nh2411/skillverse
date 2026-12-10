"use client";
import Link from "next/link";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Bookmark, Lightbulb, ListOrdered, PlayCircle, Sprout, Video } from "lucide-react";
import { useEffect, useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { FoundingMark } from "@/components/community/founding-mark";
import { BookmarkArt } from "@/components/illustrations";
import { SaveButton } from "@/components/save-button";
import { ButtonLink } from "@/components/ui/button";
import { LevelPatch } from "@/components/ui/level-patch";
import { Avatar, EmptyState, QueryError, Skeleton } from "@/components/ui/misc";
import { milestoneName } from "@/lib/milestone";
import { formatNumber, skillIcon } from "@/lib/skill-visual";
import { timeAgo } from "@/lib/time";
import { useTRPC } from "@/lib/trpc";
import { useSentinel } from "@/lib/use-sentinel";

type Item = RouterOutputs["save"]["list"]["items"][number];
type Collection = RouterOutputs["save"]["collections"]["collections"][number];
type TargetType = Item["targetType"];

const chipCls = (on: boolean) =>
  `pressable tabular inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border py-1 pl-1.5 pr-3.5 text-sm font-semibold ${
    on ? "border-accent bg-accent-soft text-accent" : "border-btn-line bg-btn text-text hover:bg-btn-hover"
  }`;

/**
 * "Đã lưu": bộ sưu tập theo kỹ năng (`save.collections`) ở trên, danh sách bên dưới lọc theo bộ đang chọn
 * (`save.list({ skillSlug, targetType })`); cuộn tới cuối tự tải thêm. Bộ đang mở nằm trên URL (?skill=).
 */
export function SavedList() {
  const trpc = useTRPC();
  const [skill, setSkill] = useState<string | null>(null);
  const [type, setType] = useState<TargetType | null>(null);
  // Đọc bộ đang mở từ URL sau khi gắn vào trang (tab này chỉ hiện ở trình duyệt).
  useEffect(() => {
    const v = new URL(window.location.href).searchParams.get("skill");
    if (v && /^[a-z0-9-]{2,80}$/.test(v)) setSkill(v);
  }, []);
  const cols = useQuery(trpc.save.collections.queryOptions());
  const q = useInfiniteQuery(
    trpc.save.list.infiniteQueryOptions(
      { limit: 20, skillSlug: skill ?? undefined, targetType: type ?? undefined },
      { getNextPageParam: (p) => p.nextCursor ?? undefined },
    ),
  );
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const sentinel = useSentinel(Boolean(q.hasNextPage) && !q.isFetchingNextPage, () => void q.fetchNextPage());
  const collections = cols.data?.collections ?? [];
  const current = collections.find((c) => c.skill.slug === skill) ?? null;

  function open(slug: string | null) {
    setSkill(slug);
    setType(null);
    const u = new URL(window.location.href);
    if (slug) u.searchParams.set("skill", slug);
    else u.searchParams.delete("skill");
    window.history.replaceState(null, "", u);
  }

  // Bộ đang mở vừa hết mục (bỏ lưu mục cuối) → quay về "Tất cả".
  const gone = skill !== null && cols.isSuccess && !cols.isFetching && !current;
  useEffect(() => {
    if (gone) open(null);
  }, [gone]);

  if (q.isPending && !skill && !type) {
    return (
      <div className="flex flex-col gap-3 px-5 pt-3">
        <Skeleton className="h-11 w-2/3 rounded-full" />
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  }
  if (q.error) {
    return (
      <div className="px-5 pt-3">
        <QueryError onRetry={() => q.refetch()} message="Không tải được mục đã lưu." />
      </div>
    );
  }
  if (items.length === 0 && !skill && !type && !q.isPending) {
    return (
      <div className="px-5 pt-3">
        <EmptyState
          art={<BookmarkArt size={140} />}
          title="Chưa lưu gì. Bấm biểu tượng Lưu để giữ lại mẹo và kỹ năng hay"
          action={
            <ButtonLink href="/discover" size="md">
              Khám phá
            </ButtonLink>
          }
        />
      </div>
    );
  }
  return (
    <>
      {collections.length > 0 ? (
        <div role="group" aria-label="Bộ sưu tập theo kỹ năng" className="no-scrollbar flex gap-2 overflow-x-auto px-5 pb-1 pt-3">
          <button type="button" aria-pressed={skill === null} onClick={() => open(null)} className={`${chipCls(skill === null)} pl-3.5`}>
            <Bookmark size={15} aria-hidden />
            Tất cả
            <span className="opacity-70">{formatNumber(cols.data?.total ?? 0)}</span>
          </button>
          {collections.map((c) => {
            const on = skill === c.skill.slug;
            return (
              <button
                key={c.skill.slug}
                type="button"
                aria-pressed={on}
                aria-label={`Bộ ${c.skill.name}, ${c.total} mục`}
                onClick={() => open(on ? null : c.skill.slug)}
                className={chipCls(on)}
              >
                <LevelPatch
                  categorySlug={c.skill.category.slug}
                  rarity={c.skill.rarity}
                  state="practicing"
                  icon={skillIcon(c.skill.slug, c.skill.category.slug)}
                  size={30}
                />
                <span className="max-w-[14ch] truncate">{c.skill.name}</span>
                <span className="opacity-70">{formatNumber(c.total)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {current ? <TypeFilter c={current} type={type} onType={setType} /> : null}
      {q.isPending ? (
        <div className="flex flex-col gap-3 px-5 pt-3">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : (
        <ul className="flex flex-col">
          {items.map((it) => (
            <li key={`${it.targetType}-${it.targetId}`} className="flex items-center gap-1 border-b border-border pr-3 last:border-0">
              <Row it={it} />
              <SaveButton targetType={it.targetType} targetId={it.targetId} saved size={18} />
            </li>
          ))}
        </ul>
      )}
      <div ref={sentinel} aria-hidden className="h-4" />
      {q.isFetchingNextPage ? (
        <div className="px-5 pb-4">
          <Skeleton className="h-14" />
        </div>
      ) : null}
    </>
  );
}

/** Trong một bộ: lọc theo loại bằng biểu tượng + số (chỉ hiện khi bộ có từ hai loại trở lên). */
function TypeFilter({ c, type, onType }: { c: Collection; type: TargetType | null; onType: (t: TargetType | null) => void }) {
  const opts = (
    [
      { t: "post", n: c.tips + c.posts, Icon: Lightbulb, label: "Mẹo và bài viết" },
      { t: "proof", n: c.proofs, Icon: Video, label: "Video" },
      { t: "skill", n: c.skillSaved ? 1 : 0, Icon: Sprout, label: "Kỹ năng" },
    ] as const
  ).filter((o) => o.n > 0);
  if (opts.length < 2) return null;
  return (
    <div role="group" aria-label="Lọc theo loại" className="flex gap-1 px-5 pt-1">
      {opts.map(({ t, n, Icon, label }) => {
        const on = type === t;
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            aria-label={`${label}, ${n}`}
            onClick={() => onType(on ? null : t)}
            className={`pressable tabular inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-3 text-meta font-semibold ${
              on ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
            }`}
          >
            <Icon size={16} aria-hidden />
            {formatNumber(n)}
          </button>
        );
      })}
    </div>
  );
}

const rowCls = "flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 pl-5 transition-colors hover:bg-surface";

function Row({ it }: { it: Item }) {
  if (it.targetType === "skill") {
    const s = it.skill;
    return (
      <Link href={`/skills/${s.slug}`} className={rowCls}>
        <LevelPatch categorySlug={s.category.slug} rarity={s.rarity} state="practicing" icon={skillIcon(s.slug, s.category.slug)} size={40} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-body font-semibold">{s.name}</span>
          {s.description ? <span className="truncate text-meta text-muted">{s.description}</span> : null}
        </span>
      </Link>
    );
  }
  if (it.targetType === "proof") {
    const p = it.proof;
    const href = p.isMine ? `/proofs/${p.proofId}` : p.status === "passed" ? `/share/${p.proofId}` : `/skills/${p.skill.slug}`;
    return (
      <Link href={href} className={rowCls}>
        <LevelPatch
          categorySlug={p.skill.category.slug}
          rarity={p.skill.rarity}
          state={p.status === "passed" ? "earned" : "practicing"}
          icon={skillIcon(p.skill.slug, p.skill.category.slug)}
          size={40}
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-body font-semibold">
            {p.isMine ? "Video của bạn" : p.displayName}: mốc {milestoneName(p.levelTitle, p.level)}
          </span>
          <span className="truncate text-meta text-muted">{p.skill.name}</span>
        </span>
      </Link>
    );
  }
  const post = it.post;
  if (post.tip) {
    const tip = post.tip;
    return (
      <Link href={`/tips/${post.id}`} className={rowCls}>
        <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-ctl border border-border bg-surface-2 text-accent">
          {tip.thumb?.url ? (
            <img src={tip.thumb.url} alt="" width={56} height={56} loading="lazy" decoding="async" className="size-full object-cover" />
          ) : (
            <Lightbulb size={22} aria-hidden />
          )}
          {tip.thumb?.kind === "clip" ? (
            <PlayCircle size={20} className="absolute text-white drop-shadow" aria-label="Clip" />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="line-clamp-2 text-body font-semibold leading-snug">{tip.title}</span>
          <span className="tabular flex min-w-0 items-center gap-2.5 text-meta text-muted">
            <span className="truncate">{post.skill?.name ?? post.author.displayName}</span>
            {tip.stepsCount > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1" aria-label={`${tip.stepsCount} bước`}>
                <ListOrdered size={14} aria-hidden />
                {tip.stepsCount}
              </span>
            ) : null}
          </span>
        </span>
      </Link>
    );
  }
  const href = post.levelUp ? `/share/${post.levelUp.proofId}` : post.skill ? `/skills/${post.skill.slug}` : `/u/${post.author.handle}`;
  return (
    <Link href={href} className={`${rowCls} items-start`}>
      <Avatar name={post.author.displayName} size={40} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-body font-semibold">
          {post.author.displayName}
          {post.author.isFounding ? <FoundingMark size={14} className="ml-1" /> : null}
          {post.levelUp ? (
            <span className="font-normal">
              {" "}
              xong mốc <b className="font-semibold text-accent">{milestoneName(post.levelUp.levelTitle, post.levelUp.level)}</b>
            </span>
          ) : null}
        </span>
        {post.body && !post.levelUp ? <span className="line-clamp-2 text-sm leading-snug">{post.body}</span> : null}
        <span className="truncate text-meta text-muted">
          {post.skill ? `${post.skill.name}, ` : ""}
          {timeAgo(post.createdAt)}
        </span>
      </span>
    </Link>
  );
}
