"use client";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import { useState } from "react";
import { FoundingMark } from "@/components/community/founding-mark";
import { CampArt, SearchArt } from "@/components/illustrations";
import { Button, ButtonLink } from "@/components/ui/button";
import { Avatar, EmptyState, QueryError, Skeleton } from "@/components/ui/misc";
import { skillIcon } from "@/lib/skill-visual";
import { squadErrorHandled, squadErrorText } from "@/lib/squad-errors";
import { useTRPC } from "@/lib/trpc";
import { reasonOf } from "@/lib/trpc-error";

/** /squads/join/[code] cho người đã đăng nhập: xem trước tổ (`squad.invitePreview`) rồi bấm "Vào tổ" (`squad.join`). */
export function JoinView({ code }: { code: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const q = useQuery(trpc.squad.invitePreview.queryOptions({ inviteCode: code }, { retry: false }));
  const join = useMutation(
    trpc.squad.join.mutationOptions({
      onSuccess: (r) => {
        void qc.invalidateQueries({ queryKey: trpc.squad.pathKey() });
        router.replace(`/squads/${r.squadId}`);
      },
      onError: (e) => setError(squadErrorHandled(e) ? null : squadErrorText(e, "Chưa vào được tổ. Thử lại nhé.")),
    }),
  );

  if (q.isPending) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-40" />
        <Skeleton className="h-[52px]" />
      </div>
    );
  }
  if (q.error) {
    const r = reasonOf(q.error);
    if (r === "SQUAD_INVITE_INVALID" || r === "FEATURE_DISABLED" || q.error.data?.code === "NOT_FOUND" || q.error.data?.code === "BAD_REQUEST") {
      return (
        <EmptyState
          art={<SearchArt size={140} />}
          title={squadErrorText(q.error, "Lời mời này không còn dùng được. Nhờ bạn gửi lại link mới nhé.")}
          action={
            <ButtonLink href="/home" size="md" variant="secondary">
              Về trang chủ
            </ButtonLink>
          }
        />
      );
    }
    return <QueryError onRetry={() => q.refetch()} />;
  }
  const p = q.data;
  const Icon = skillIcon(p.skill.slug);
  return (
    <div className="flex flex-col items-center gap-4 text-center" data-invite={p.alreadyMember ? "member" : p.full ? "full" : "open"}>
      <CampArt size={150} className="text-muted" />
      <div className="flex flex-col items-center gap-1">
        <h1 className="font-display text-display font-extrabold">{p.name}</h1>
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted">
          <Icon size={16} className="text-accent" aria-hidden />
          {p.skill.name}
        </p>
      </div>
      <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2" aria-label="Thành viên">
        {p.members.map((m) => (
          <li key={m.handle} className="flex flex-col items-center gap-1">
            <Avatar name={m.displayName} size={44} />
            <span className="flex max-w-[84px] items-center gap-1 text-meta font-semibold text-text">
              <span className="truncate">{m.displayName}</span>
              {m.isFounding ? <FoundingMark size={13} /> : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="tabular inline-flex items-center gap-1.5 text-meta text-muted" aria-label={`${p.memberCount} trên ${p.maxMembers} người`}>
        <Users size={14} aria-hidden />
        {p.memberCount}/{p.maxMembers}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {p.alreadyMember ? (
        <ButtonLink href={`/squads/${p.id}`} className="w-full">
          Mở tổ của bạn
        </ButtonLink>
      ) : p.full ? (
        <>
          <Button disabled className="w-full" aria-describedby="squad-full">
            Vào tổ
          </Button>
          <p id="squad-full" className="text-sm text-muted">
            Tổ đã đủ người.
          </p>
        </>
      ) : (
        <Button className="w-full" disabled={join.isPending || join.isSuccess} onClick={() => join.mutate({ inviteCode: code })}>
          {join.isPending || join.isSuccess ? "Đang vào…" : "Vào tổ"}
        </Button>
      )}
      <Link href="/home" className="pressable inline-flex min-h-11 items-center rounded-ctl px-4 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text">
        Để sau
      </Link>
    </div>
  );
}
