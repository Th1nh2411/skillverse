"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Avatar, QueryError, Skeleton } from "@/components/ui/misc";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTRPC } from "@/lib/trpc";
import { errorText } from "@/lib/trpc-error";
import { FoundingMark } from "./founding-mark";

/**
 * Quản trị: gắn / gỡ nhãn "Thành viên sáng lập" (D84) theo tên người dùng — `admin.setFounding({ handle, value })`.
 * Chỉ dành cho tài khoản THẬT của đội ngũ và những người dùng đầu tiên.
 */
export function FoundingAdmin() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const id = useId();
  const [handle, setHandle] = useState("");
  const members = useQuery(trpc.admin.foundingMembers.queryOptions());
  const set = useMutation(
    trpc.admin.setFounding.mutationOptions({
      onSuccess: () => void qc.invalidateQueries({ queryKey: trpc.admin.foundingMembers.queryKey() }),
    }),
  );
  const clean = handle.trim().replace(/^@/, "").toLowerCase();
  const valid = /^[a-z0-9_]{3,30}$/.test(clean);
  const form = (
    <form className="flex flex-col gap-3 rounded-card bg-surface p-4" onSubmit={(e) => e.preventDefault()}>
      <label htmlFor={id} className="flex items-center gap-2 text-body font-bold">
        <FoundingMark size={18} />
        Thành viên sáng lập
      </label>
      <p className="-mt-1 text-meta text-muted">Chỉ gắn cho tài khoản thật của đội ngũ và những người dùng đầu tiên.</p>
      <input
        id={id}
        name="handle"
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={handle}
        onChange={(e) => setHandle(e.target.value)}
        placeholder="Tên người dùng, ví dụ minhhoang…"
        className="min-h-11 w-full field px-3"
      />
      <div className="grid grid-cols-2 gap-2.5">
        <Button size="md" variant="secondary" disabled={!valid || set.isPending} onClick={() => set.mutate({ handle: clean, value: false })}>
          Gỡ nhãn
        </Button>
        <Button size="md" disabled={!valid || set.isPending} onClick={() => set.mutate({ handle: clean, value: true })}>
          Gắn nhãn
        </Button>
      </div>
      {set.error ? (
        <p role="alert" className="text-meta text-danger">
          {errorText(set.error, "Chưa lưu được. Kiểm tra lại tên người dùng.")}
        </p>
      ) : set.data ? (
        <p role="status" className="flex items-center gap-1.5 text-meta font-semibold text-text">
          @{set.data.handle}
          {set.data.isFounding ? (
            <>
              <FoundingMark size={15} /> đã có nhãn
            </>
          ) : (
            "đã gỡ nhãn"
          )}
        </p>
      ) : null}
    </form>
  );
  return (
    <div className="flex flex-col gap-4">
      {form}
      <section aria-labelledby={`${id}-list`} className="flex flex-col gap-1">
        <h2 id={`${id}-list`} className="tabular flex items-center gap-2 px-1 text-meta font-semibold text-muted">
          Đang có nhãn
          {members.data ? <span>{members.data.total}</span> : null}
        </h2>
        {members.isPending ? (
          <Skeleton className="h-14" />
        ) : members.error ? (
          <QueryError onRetry={() => members.refetch()} />
        ) : members.data.items.length === 0 ? (
          <p className="px-1 text-sm text-muted">Chưa ai có nhãn.</p>
        ) : (
          <ul className="flex flex-col rounded-card bg-surface px-3">
            {members.data.items.map((m) => (
              <li key={m.userId} data-founding-member={m.handle} className="flex min-h-14 items-center gap-3 border-b border-border last:border-0">
                <Avatar name={m.displayName} size={36} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-1 text-body font-semibold">
                    <span className="truncate">{m.displayName}</span>
                    <FoundingMark size={14} />
                  </span>
                  <span className="truncate text-meta text-muted">@{m.handle}</span>
                </span>
                <button
                  type="button"
                  aria-label={`Gỡ nhãn của ${m.displayName}`}
                  disabled={set.isPending}
                  onClick={() => set.mutate({ userId: m.userId, value: false })}
                  className="pressable inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-muted hover:bg-surface-3 hover:text-danger"
                >
                  <X size={18} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
