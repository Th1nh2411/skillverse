"use client";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clock,
  Crown,
  ShieldCheck,
  Swords,
  Users,
  Zap,
} from "lucide-react";
import { useId, useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { Button, ButtonLink } from "@/components/ui/button";
import { LevelPatch } from "@/components/ui/level-patch";
import { FoundingMark } from "@/components/community/founding-mark";
import { Avatar, EmptyState, Skeleton, QueryError } from "@/components/ui/misc";
import { SummitArt } from "@/components/illustrations";
import { InfoSheet } from "@/components/ui/sheet";
import { milestoneName } from "@/lib/milestone";
import { formatNumber, skillIcon } from "@/lib/skill-visual";
import { clockTime, timeLeft } from "@/lib/time";
import { useTRPC } from "@/lib/trpc";

type Tab = "active" | "duels" | "pending";
type Challenge = RouterOutputs["challenge"]["list"][number];
type Duel = RouterOutputs["duel"]["list"][number];
type Pending = RouterOutputs["challenge"]["pendingProofs"]["items"][number];

export function ChallengesView({ initialTab }: { initialTab: Tab }) {
  const trpc = useTRPC();
  const id = useId();
  const [tab, setTab] = useState<Tab>(initialTab);
  // Số trên tab "Chờ duyệt" cần ngay, nên luôn tải.
  const pending = useQuery(trpc.challenge.pendingProofs.queryOptions());

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "active", label: "Đang diễn ra" },
    { key: "duels", label: "Đấu 1v1" },
    { key: "pending", label: "Chờ duyệt", count: pending.data?.total },
  ];

  return (
    <main className="flex flex-col">
      <header className="px-5 pt-5">
        <h1 className="font-display text-display font-extrabold leading-tight">
          Thử thách
        </h1>
      </header>
      <div
        role="tablist"
        aria-label="Loại thử thách"
        className="mx-5 mt-3 grid grid-cols-3 border-b border-border"
      >
        {tabs.map((t) => {
          const on = t.key === tab;
          return (
            <button
              key={t.key}
              role="tab"
              type="button"
              id={`${id}-${t.key}`}
              aria-selected={on}
              aria-controls={`${id}-panel`}
              onClick={() => {
                setTab(t.key);
                window.history.replaceState(
                  null,
                  "",
                  t.key === "active"
                    ? "/challenges"
                    : `/challenges?tab=${t.key}`,
                );
              }}
              className={`-mb-px inline-flex min-h-12 items-center justify-center gap-1.5 border-b-2 text-sm font-semibold transition-colors ${
                on
                  ? "border-accent text-text"
                  : "border-transparent text-muted hover:text-text"
              }`}
            >
              {t.label}
              {t.count ? (
                <span className="tabular rounded-full bg-surface-3 px-1.5 text-caption font-bold text-text">
                  {t.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${tab}`}
        className="pt-4"
      >
        {tab === "active" ? (
          <ActiveChallenges />
        ) : tab === "duels" ? (
          <Duels />
        ) : (
          <PendingProofs q={pending} />
        )}
      </div>
    </main>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-3 px-5">
      <Skeleton className="h-40" />
      <Skeleton className="h-24" />
    </div>
  );
}

function ActiveChallenges() {
  const trpc = useTRPC();
  const q = useQuery(trpc.challenge.list.queryOptions());
  if (q.isPending) return <Loading />;
  if (q.error)
    return (
      <div className="px-5">
        <QueryError onRetry={() => q.refetch()} />
      </div>
    );
  if (!q.data?.length)
    return (
      <div className="px-5">
        <EmptyState art={<SummitArt size={140} />} title="Chưa có thử thách nào đang diễn ra" />
      </div>
    );
  return (
    <ul className="flex flex-col gap-4 px-5">
      {q.data.map((c) => (
        <ChallengeCard key={c.id} c={c} />
      ))}
    </ul>
  );
}

function ChallengeCard({ c }: { c: Challenge }) {
  return (
    <li className="flex flex-col gap-3 rounded-card border border-accent-line bg-accent-soft p-4">
      <div className="flex items-center justify-between gap-2 text-meta">
        <Link
          href={`/skills/${c.skill.slug}`}
          className="-my-3 inline-flex min-h-11 items-center font-semibold text-accent hover:underline"
        >
          {c.skill.name}
        </Link>
        <span className="tabular inline-flex items-center gap-1 text-muted">
          <Clock size={14} aria-hidden />
          {timeLeft(c.endsAt)}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-title font-extrabold leading-tight">
          {c.title}
        </h2>
        {c.description ? (
          <p className="text-sm leading-relaxed text-accent-ink">
            {c.description}
          </p>
        ) : null}
      </div>
      {c.items.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {c.items.map((it) => (
            <li
              key={it}
              className="flex items-start gap-2 text-sm leading-snug"
            >
              <Check
                size={16}
                className="mt-0.5 shrink-0 text-accent"
                aria-hidden
              />
              {it}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="tabular flex flex-wrap items-center gap-x-3 text-meta text-muted">
          <span className="inline-flex items-center gap-1">
            <Users size={14} aria-hidden />
            {formatNumber(c.participantCount)}
            <span className="sr-only">người tham gia</span>
          </span>
          <span className="inline-flex items-center gap-1 font-bold text-accent">
            <Zap size={14} aria-hidden />+{c.xpReward} XP
          </span>
        </span>
        {c.joined ? (
          <span className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal">
            <Check size={16} aria-hidden />
            Đã tham gia
          </span>
        ) : (
          <ButtonLink
            href={`/proof/new?skill=${c.skill.slug}&challenge=${c.id}`}
            size="md"
          >
            Tham gia
          </ButtonLink>
        )}
      </div>
    </li>
  );
}

function Duels() {
  const trpc = useTRPC();
  const q = useQuery(trpc.duel.list.queryOptions());
  if (q.isPending) return <Loading />;
  if (q.error)
    return (
      <div className="px-5">
        <QueryError onRetry={() => q.refetch()} />
      </div>
    );
  if (!q.data?.length)
    return (
      <div className="px-5">
        <EmptyState icon={Swords} title="Chưa có trận đấu nào" />
      </div>
    );
  return (
    <ul className="flex flex-col gap-4 px-5">
      {q.data.map((d) => (
        <DuelCard key={d.id} d={d} />
      ))}
    </ul>
  );
}

function DuelCard({ d }: { d: Duel }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const vote = useMutation(
    trpc.duel.vote.mutationOptions({
      onSuccess: () =>
        qc.invalidateQueries({ queryKey: trpc.duel.list.queryKey() }),
    }),
  );
  const total = d.sides.reduce((n, s) => n + s.votes, 0);
  return (
    <li className="flex flex-col gap-3 rounded-card bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate text-lead font-bold">{d.skill.name}</h2>
          <p className="text-meta text-muted">{d.metric}</p>
        </div>
        <span className="tabular shrink-0 text-meta text-muted">
          {d.closed ? "Đã kết thúc" : `Bỏ phiếu tới ${clockTime(d.voteEndsAt)}`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {d.sides.map((s) => {
          const mine = d.myVote === s.userId;
          const won = d.closed && d.winnerId === s.userId;
          const pct = total > 0 ? Math.round((s.votes / total) * 100) : 0;
          return (
            <div
              key={s.userId}
              className={`flex min-w-0 flex-col gap-2 rounded-btn border p-2.5 ${won ? "border-accent" : mine ? "border-teal" : "border-border"}`}
            >
              {s.video ? (
                <video
                  src={s.video.url}
                  controls
                  playsInline
                  preload="metadata"
                  className="aspect-square w-full rounded-ctl bg-black object-cover"
                />
              ) : (
                <div
                  className="aspect-square w-full rounded-ctl bg-surface-2"
                  aria-hidden
                />
              )}
              <Link
                href={`/u/${s.handle}`}
                className="flex min-w-0 items-center gap-2"
              >
                <Avatar name={s.displayName} size={28} />
                <span className="truncate text-sm font-semibold">
                  {s.displayName}
                </span>
                {s.isFounding ? <FoundingMark size={14} /> : null}
                {won ? (
                  <Crown
                    size={16}
                    className="shrink-0 text-accent"
                    aria-label="Thắng"
                  />
                ) : null}
              </Link>
              {s.caption ? (
                <p className="line-clamp-2 text-meta text-muted">
                  {s.caption}
                </p>
              ) : null}
              {d.myVote || d.closed ? (
                <p className="tabular text-meta font-semibold">
                  {pct}%{" "}
                  <span className="font-normal text-muted">
                    ({s.votes} phiếu)
                  </span>
                </p>
              ) : null}
              {d.canVote && !d.myVote ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={vote.isPending}
                  onClick={() =>
                    vote.mutate({ duelId: d.id, choice: s.userId })
                  }
                >
                  Bầu {s.displayName.split(" ").at(-1)}
                </Button>
              ) : mine ? (
                <span className="inline-flex min-h-11 items-center gap-1 text-meta font-semibold text-teal">
                  <Check size={15} aria-hidden />
                  Bạn đã bầu
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {vote.error ? (
        <p role="alert" className="text-meta text-danger">
          {vote.error.message}
        </p>
      ) : null}
    </li>
  );
}

function PendingProofs({
  q,
}: {
  q: {
    isPending: boolean;
    error: unknown;
    refetch: () => unknown;
    data?: RouterOutputs["challenge"]["pendingProofs"];
  };
}) {
  if (q.isPending) return <Loading />;
  if (q.error)
    return (
      <div className="px-5">
        <QueryError onRetry={() => q.refetch()} />
      </div>
    );
  const items = q.data?.items ?? [];
  if (!items.length)
    return (
      <div className="px-5">
        <EmptyState
          icon={ShieldCheck}
          title="Không có video nào đang chờ duyệt"
        />
      </div>
    );
  return (
    <>
      <div className="flex items-center gap-1 px-5 pb-1 text-meta text-muted">
        <ShieldCheck size={15} className="text-teal" aria-hidden />
        Người nộp ẩn danh
        <InfoSheet
          title="Chờ duyệt"
          label="Cách hoạt động của video chờ duyệt"
        >
          Ai cũng xem được bằng chứng đang chờ, nhưng chỉ người được hệ thống
          chọn ngẫu nhiên mới chấm được. Tên người nộp được ẩn để việc duyệt
          công bằng.
        </InfoSheet>
      </div>
      <ul className="flex flex-col">
        {items.map((p) => (
          <PendingRow
            key={p.anonymousCode + p.submittedAt.toISOString()}
            p={p}
          />
        ))}
      </ul>
    </>
  );
}

function PendingRow({ p }: { p: Pending }) {
  return (
    <li className="flex items-center gap-3.5 border-b border-border px-5 py-3 last:border-0">
      <LevelPatch
        categorySlug={p.skill.category.slug}
        rarity={p.skill.rarity}
        state="practicing"
        icon={skillIcon(p.skill.slug, p.skill.category.slug)}
        size={48}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-body font-semibold">
          {p.skill.name}
        </span>
        <span className="tabular truncate text-meta text-muted">
          {p.isMine ? "Của bạn" : `Ẩn danh ${p.anonymousCode}`}: mốc {milestoneName(p.levelTitle, p.targetLevel)}
        </span>
        <span className="tabular text-caption text-muted">
          {p.votes}/{p.required} đã duyệt
        </span>
      </div>
      {p.myAssignmentId ? (
        <ButtonLink href={`/review/${p.myAssignmentId}`} size="sm">
          Xác thực
        </ButtonLink>
      ) : null}
    </li>
  );
}
