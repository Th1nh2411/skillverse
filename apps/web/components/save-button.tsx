"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { useGate } from "@/components/gate";
import { track } from "@/lib/analytics";
import { valueMoment } from "@/components/retention/push-client";
import { valueMoment } from "@/components/retention/push-client";
import { formatNumber } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";

type Target = "post" | "skill" | "proof";

/**
 * Nút "Lưu" (biểu tượng, có aria-label). Bật/tắt lạc quan; lỗi thì trả lại và báo bằng toast.
 * `count` (mẹo / bài viết): hiện số lượt lưu cạnh biểu tượng, cập nhật theo `saveCount` máy chủ trả về.
 */
export function SaveButton({
  targetType,
  targetId,
  saved: initial,
  count: initialCount,
  className = "",
  size = 20,
}: {
  targetType: Target;
  targetId: string;
  saved: boolean;
  count?: number;
  className?: string;
  size?: number;
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [count, setCount] = useState(initialCount);
  const { requireAccount } = useGate();
  const toggle = useMutation(
    trpc.save.toggle.mutationOptions({
      onSuccess: (r) => {
        setSaved(r.saved);
        if (typeof r.saveCount === "number") setCount(r.saveCount);
        if (r.saved) {
          track("save", { target: targetType });
          // Vừa lưu một mẹo / bài: dịp tốt để mời bật thông báo (tự giới hạn 14 ngày một lần).
          if (targetType === "post") valueMoment("tip_saved");
        }
        toast(r.saved ? "Đã lưu" : "Đã bỏ lưu");
        void qc.invalidateQueries({ queryKey: trpc.save.pathKey() });
      },
      onError: (e) => {
        setSaved((s) => !s);
        setCount(initialCount);
        toast(e.message || "Chưa lưu được. Thử lại nhé.", "error");
      },
    }),
  );
  const Icon = saved ? BookmarkCheck : Bookmark;
  const withCount = count !== undefined;
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? "Bỏ lưu" : "Lưu"}
      aria-description={withCount ? `${count ?? 0} lượt lưu` : undefined}
      disabled={toggle.isPending}
      onClick={() => {
        if (!requireAccount("save")) return;
        setSaved((s) => !s);
        if (withCount) setCount((c) => Math.max(0, (c ?? 0) + (saved ? -1 : 1)));
        toggle.mutate({ targetType, targetId });
      }}
      className={`pressable tabular inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-ctl text-sm font-semibold hover:bg-surface-2 ${
        withCount ? "min-w-11 px-2.5" : "w-11"
      } ${saved ? "text-accent" : "text-muted"} ${className}`}
    >
      <Icon size={size} strokeWidth={2} aria-hidden fill={saved ? "currentColor" : "none"} fillOpacity={saved ? 0.18 : 0} />
      {withCount ? <span>{formatNumber(count ?? 0)}</span> : null}
    </button>
  );
}
