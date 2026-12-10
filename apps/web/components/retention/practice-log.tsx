"use client";
import { useQuery } from "@tanstack/react-query";
import { NotebookPen } from "lucide-react";
import { useState } from "react";
import { NotebookArt } from "@/components/illustrations";
import { QueryError, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { timeAgo } from "@/lib/time";
import { useTRPC } from "@/lib/trpc";

/** Sổ luyện tập riêng tư (practice.recent): chỉ chủ nhân thấy. Mở từ hồ sơ, nằm trong sheet để hồ sơ gọn. */
export function PracticeLogButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Sổ luyện tập"
        title="Sổ luyện tập"
        onClick={() => setOpen(true)}
        className={`pressable inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-muted hover:bg-surface-2 hover:text-text ${className}`}
      >
        <NotebookPen size={20} aria-hidden />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Sổ luyện tập">
        {open ? <PracticeLog /> : null}
      </Sheet>
    </>
  );
}

function PracticeLog() {
  const trpc = useTRPC();
  const q = useQuery(trpc.practice.recent.queryOptions({ limit: 20 }));
  if (q.isPending) {
    return (
      <div className="flex flex-col gap-2 pt-2">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    );
  }
  if (q.error) return <QueryError onRetry={() => q.refetch()} />;
  const items = q.data.items;
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <NotebookArt size={120} className="text-muted" />
        <p className="max-w-[26ch] text-body font-semibold text-text">Sổ còn trống. Luyện xong ghi một dòng nhé</p>
      </div>
    );
  }
  return (
    <ul className="flex flex-col pt-1">
      {items.map((l) => (
        <li key={l.id} className="flex flex-col gap-0.5 border-b border-border py-2.5 last:border-0">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-body font-semibold text-text">{l.skill.name}</span>
            <time className="shrink-0 text-caption text-muted" dateTime={l.createdAt.toISOString()}>
              {timeAgo(l.createdAt)}
            </time>
          </div>
          {l.note ? <p className="font-hand text-sm leading-snug text-text [overflow-wrap:anywhere]">{l.note}</p> : null}
        </li>
      ))}
    </ul>
  );
}
