import type { Metadata } from "next";
import Link from "next/link";
import { getServerCaller } from "@/lib/server/trpc";
import { BackButton } from "@/components/ui/back-button";
import { FoundingMark } from "@/components/community/founding-mark";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { ArtHeader, ChatArt, TrailArt } from "@/components/illustrations";
import { timeAgo } from "@/lib/time";

export const metadata: Metadata = { title: "Tin nhắn" };

export default async function MessagesPage() {
  const api = await getServerCaller();
  const threads = await api.message.threads();
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col">
      <ArtHeader art={<ChatArt size={112} />}>
        <BackButton fallback="/home" />
        <h1 className="font-display text-title font-extrabold">Tin nhắn</h1>
      </ArtHeader>
      {threads.length === 0 ? (
        <div className="px-5 pt-4">
          <EmptyState art={<TrailArt size={140} />} title="Chưa có tin nhắn. Nhắn từ hồ sơ một người luyện cùng kỹ năng." />
        </div>
      ) : (
        <ul className="flex flex-col pt-2">
          {threads.map((t) => (
            <li key={t.threadId}>
              <Link
                href={`/messages/${t.threadId}`}
                className="flex min-h-16 items-center gap-3 px-5 py-2.5 transition-colors hover:bg-surface"
              >
                <Avatar name={t.other.displayName} size={44} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1">
                      <span className={`truncate text-body ${t.unread > 0 ? "font-bold" : "font-semibold"}`}>{t.other.displayName}</span>
                      {t.other.isFounding ? <FoundingMark size={14} /> : null}
                    </span>
                    {t.lastMessage ? (
                      <time className="shrink-0 text-caption text-muted" dateTime={t.lastMessage.createdAt.toISOString()}>
                        {timeAgo(t.lastMessage.createdAt)}
                      </time>
                    ) : null}
                  </span>
                  <span className={`truncate text-sm ${t.unread > 0 ? "text-text" : "text-muted"}`}>
                    {t.lastMessage ? `${t.lastMessage.mine ? "Bạn: " : ""}${t.lastMessage.body}` : "Bắt đầu trò chuyện"}
                  </span>
                </span>
                {t.unread > 0 ? (
                  <span className="tabular min-w-5 rounded-full bg-honey px-1.5 text-center text-caption font-bold text-on-honey">
                    {t.unread}
                    <span className="sr-only"> tin chưa đọc</span>
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
