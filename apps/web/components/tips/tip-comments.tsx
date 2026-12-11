"use client";
import Link from "next/link";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Send } from "lucide-react";
import { useState } from "react";
import { FoundingMark } from "@/components/community/founding-mark";
import { RulesBlock } from "@/components/community/rules-block";
import { useGate } from "@/components/gate";
import { Button } from "@/components/ui/button";
import { Avatar, QueryError, Skeleton } from "@/components/ui/misc";
import { ageErrorOf } from "@/lib/age";
import { formatNumber } from "@/lib/skill-visual";
import { timeAgo } from "@/lib/time";
import { useTRPC } from "@/lib/trpc";
import { errorText, reasonOf } from "@/lib/trpc-error";

/**
 * Bình luận của một mẹo. Ai cũng đọc được (`post.comments` công khai, D119); viết thì cần tài khoản: khách bấm
 * "Viết bình luận" mới thấy lời mời đăng nhập. Quy tắc cộng đồng nằm ngay trên ô nhập.
 */
export function TipComments({ tipId, initialCount, onCount }: { tipId: string; initialCount: number; onCount?: (n: number) => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { viewer, requireAccount, under16 } = useGate();
  const [count, setCount] = useState(initialCount);
  const [text, setText] = useState("");
  const q = useInfiniteQuery(
    trpc.post.comments.infiniteQueryOptions(
      { postId: tipId },
      { getNextPageParam: (p) => p.nextCursor ?? undefined },
    ),
  );
  const send = useMutation(
    trpc.post.comment.mutationOptions({
      onSuccess: (r) => {
        setText("");
        setCount(r.commentCount);
        onCount?.(r.commentCount);
        void qc.invalidateQueries({ queryKey: trpc.post.comments.pathKey() });
      },
    }),
  );
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section id="binh-luan" aria-labelledby="binh-luan-h" className="mx-5 mt-6 flex scroll-mt-4 flex-col gap-3 border-t border-border pt-5">
      <h2 id="binh-luan-h" className="tabular flex items-center gap-2 text-lead font-bold">
        <MessageCircle size={18} className="text-muted" aria-hidden />
        Bình luận
        {count > 0 ? <span className="text-sm font-semibold text-muted">{formatNumber(count)}</span> : null}
      </h2>

      {
        <>
          {q.isPending ? (
            <Skeleton className="h-12" />
          ) : q.error ? (
            <QueryError onRetry={() => q.refetch()} message="Không tải được bình luận." />
          ) : (
            <ul className="flex flex-col gap-3.5">
              {items.map((c) => (
                <li key={c.id} className="flex gap-2.5">
                  <Avatar name={c.author.displayName} size={32} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="flex min-w-0 items-center gap-1.5 text-meta text-muted">
                      <Link href={`/u/${c.author.handle}`} className="truncate font-semibold text-text hover:underline">
                        {c.author.displayName}
                      </Link>
                      {c.author.isFounding ? <FoundingMark size={14} /> : null}
                      <time dateTime={c.createdAt.toISOString()} className="shrink-0">
                        {timeAgo(c.createdAt)}
                      </time>
                    </p>
                    <p className="whitespace-pre-line break-words text-body leading-snug">{c.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {q.hasNextPage ? (
            <Button variant="ghost" size="md" className="self-start" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
              {q.isFetchingNextPage ? "Đang tải…" : "Xem thêm"}
            </Button>
          ) : null}

          {!viewer.signedIn ? (
            <Button variant="secondary" size="md" className="self-start" aria-haspopup="dialog" onClick={() => requireAccount("comment")}>
              <MessageCircle size={17} aria-hidden />
              Viết bình luận
            </Button>
          ) : under16 ? null : (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const body = text.trim();
                if (body && !send.isPending) send.mutate({ postId: tipId, body });
              }}
            >
              <RulesBlock context="comment" />
              <div className="flex items-end gap-2">
                <textarea
                  name="comment"
                  aria-label="Bình luận"
                  rows={1}
                  maxLength={1000}
                  autoComplete="off"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Viết bình luận…"
                  className="max-h-32 min-h-11 flex-1 resize-none rounded-hero field px-4 py-2.5"
                />
                <button
                  type="submit"
                  aria-label="Gửi bình luận"
                  disabled={!text.trim() || send.isPending}
                  className="btn-honey pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full"
                >
                  <Send size={18} aria-hidden />
                </button>
              </div>
              {send.error && !ageErrorOf(send.error) && reasonOf(send.error) !== "PHONE_REQUIRED" ? (
                <p role="alert" className="text-meta text-danger">
                  {errorText(send.error, "Chưa gửi được. Thử lại nhé.")}
                </p>
              ) : null}
            </form>
          )}
        </>
      }
    </section>
  );
}
