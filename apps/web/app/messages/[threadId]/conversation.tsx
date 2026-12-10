"use client";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useState } from "react";
import { RulesBlock } from "@/components/community/rules-block";
import { FoundingMark } from "@/components/community/founding-mark";
import { BackButton } from "@/components/ui/back-button";
import { Avatar, Skeleton, QueryError } from "@/components/ui/misc";
import { clockTime } from "@/lib/time";
import { useTRPC } from "@/lib/trpc";

export function Conversation({
  threadId,
  other,
}: {
  threadId: string;
  other: { handle: string; displayName: string; avatarUrl: string | null; isFounding?: boolean };
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const list = useQuery({ ...trpc.message.list.queryOptions({ threadId }), refetchInterval: 15_000 });
  const [body, setBody] = useState("");
  const send = useMutation(
    trpc.message.send.mutationOptions({
      onSuccess: () => {
        setBody("");
        void qc.invalidateQueries({ queryKey: trpc.message.list.queryKey({ threadId }) });
      },
    }),
  );
  const items = list.data?.items ?? [];
  const canSend = list.data?.canSend ?? true;

  return (
    <main className="mx-auto flex h-dvh max-w-[560px] flex-col">
      <header className="flex items-center gap-1 border-b border-border px-3 py-2">
        <BackButton fallback="/messages" />
        <Link href={`/u/${other.handle}`} className="flex min-w-0 items-center gap-2.5 rounded-ctl py-1 pr-2">
          <Avatar name={other.displayName} size={34} />
          <h1 className="truncate text-lead font-bold">{other.displayName}</h1>
          {other.isFounding ? <FoundingMark size={16} /> : null}
        </Link>
      </header>

      {/* Tin mới nhất trước → flex-col-reverse để tin mới ở dưới, cuộn bắt đầu từ dưới */}
      <ol aria-label="Tin nhắn" aria-live="polite" className="flex flex-1 flex-col-reverse gap-1.5 overflow-y-auto px-4 py-3">
        {list.isPending ? (
          <li>
            <Skeleton className="h-10 w-2/3" />
          </li>
        ) : list.error && !list.data ? (
          <li>
            <QueryError onRetry={() => list.refetch()} message="Không tải được tin nhắn." />
          </li>
        ) : items.length === 0 ? (
          <li className="py-8 text-center text-sm text-muted">Gửi lời chào đầu tiên.</li>
        ) : (
          items.map((m) => (
            <li key={m.id} className={`flex max-w-[80%] flex-col ${m.mine ? "items-end self-end" : "items-start self-start"}`}>
              <span
                className={`whitespace-pre-line rounded-card px-3.5 py-2 text-body leading-[1.45] ${
                  m.mine ? "rounded-br-tag border border-accent-line bg-accent-soft text-text" : "rounded-bl-tag border border-border bg-surface text-text"
                }`}
              >
                {m.body}
              </span>
              <time className="tabular px-1 pt-0.5 text-caption text-muted" dateTime={m.createdAt.toISOString()}>
                {clockTime(m.createdAt)}
              </time>
            </li>
          ))
        )}
      </ol>

      {canSend ? <RulesBlock context="message" className="mx-3 mb-2" /> : null}
      {canSend ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) send.mutate({ threadId, body: body.trim() });
          }}
          className="flex items-end gap-2 border-t border-border px-3 pb-[max(env(safe-area-inset-bottom),10px)] pt-2.5"
        >
          <textarea
            aria-label="Tin nhắn"
            rows={1}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Nhắn tin"
            className="max-h-32 min-h-11 flex-1 resize-none rounded-hero field px-4 py-2.5"
          />
          <button
            type="submit"
            aria-label="Gửi"
            disabled={!body.trim() || send.isPending}
            className="btn-honey pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full"
          >
            <Send size={19} aria-hidden />
          </button>
        </form>
      ) : (
        <p className="border-t border-border px-5 pb-[max(env(safe-area-inset-bottom),14px)] pt-3 text-center text-sm text-muted">
          Tài khoản của bạn đang bị hạn chế, chưa gửi được tin nhắn.
        </p>
      )}
      {send.error ? (
        <p role="alert" className="px-5 pb-2 text-meta text-danger">
          {send.error.message}
        </p>
      ) : null}
    </main>
  );
}
