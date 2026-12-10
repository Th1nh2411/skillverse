"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, HeartHandshake } from "lucide-react";
import { useState } from "react";
import type { RulesContext } from "@skillverse/validation";
import { useGate } from "@/components/gate";
import { useTRPC } from "@/lib/trpc";

/**
 * Quy tắc ngay tại chỗ đăng (D86): 3–5 dòng ngắn từ `community.rules({ context })`.
 * Lần đầu mở sẵn; sau khi bấm "Đã hiểu" (`user.ackRules`) thì thu gọn thành một dòng, chạm để xem lại.
 */
export function RulesBlock({ context, className = "" }: { context: RulesContext; className?: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { viewer } = useGate();
  const q = useQuery(trpc.community.rules.queryOptions({ context }, { staleTime: 5 * 60_000 }));
  // null = theo máy chủ (chưa bấm "Đã hiểu" → mở); người dùng tự mở / đóng thì theo lựa chọn đó.
  const [manual, setManual] = useState<boolean | null>(null);
  const ack = useMutation(
    trpc.user.ackRules.mutationOptions({
      onSuccess: () => void qc.invalidateQueries({ queryKey: trpc.community.rules.pathKey() }),
    }),
  );

  const rules = q.data?.rules ?? [];
  if (rules.length === 0) return null;
  const acked = Boolean(q.data?.ackAt) || ack.isSuccess;
  const open = manual ?? (viewer.signedIn && !acked);

  return (
    <section
      aria-label="Quy tắc cộng đồng"
      data-rules={context}
      className={`rounded-ctl border border-border bg-surface ${className}`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setManual(!open)}
        className="pressable flex min-h-11 w-full items-center gap-2 rounded-ctl px-3 text-left text-meta font-semibold text-muted hover:text-text"
      >
        <HeartHandshake size={16} className="shrink-0 text-teal" aria-hidden />
        <span className="flex-1">Chơi đẹp</span>
        <ChevronDown size={16} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open ? (
        <div className="flex flex-col gap-2 px-3 pb-3">
          <ul className="flex flex-col gap-1.5">
            {rules.map((r) => (
              <li key={r} className="flex items-start gap-2 text-meta leading-snug text-text">
                <span aria-hidden className="mt-[0.5em] size-1.5 shrink-0 rounded-full bg-teal" />
                {r}
              </li>
            ))}
          </ul>
          {viewer.signedIn && !acked ? (
            <button
              type="button"
              disabled={ack.isPending}
              onClick={() => {
                setManual(false);
                ack.mutate();
              }}
              className="pressable -mb-1 inline-flex min-h-11 items-center gap-1.5 self-start rounded-ctl px-2 text-meta font-bold text-accent hover:bg-surface-2"
            >
              <Check size={16} strokeWidth={3} aria-hidden />
              Đã hiểu
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
