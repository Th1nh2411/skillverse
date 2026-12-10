"use client";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { Heart, MessageCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useGate } from "@/components/gate";
import { SaveButton } from "@/components/save-button";
import { formatNumber } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";
import type { TipCardData } from "./types";

const pill = "pressable tabular inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-ctl px-2.5 text-sm font-semibold hover:bg-surface-2";

/** Thích / bình luận / Lưu: biểu tượng + số, không chữ. `extra` nằm sát mép phải (chia sẻ, menu). */
export function TipActions({
  tip,
  commentsHref,
  commentCount,
  extra,
  className = "",
}: {
  tip: TipCardData;
  /** Liên kết tới phần bình luận (thẻ trong danh sách); bỏ trống trên chính trang mẹo thì cuộn tới #binh-luan. */
  commentsHref: string;
  /** Ghi đè số bình luận (trang mẹo cập nhật khi vừa gửi). */
  commentCount?: number;
  extra?: ReactNode;
  className?: string;
}) {
  const trpc = useTRPC();
  const { requireAccount } = useGate();
  const [state, setState] = useState({ count: tip.likeCount, mine: tip.myReactions });
  const react = useMutation(
    trpc.post.react.mutationOptions({
      onSuccess: (r) => setState({ count: r.likeCount, mine: r.myReactions }),
      onError: () => setState({ count: tip.likeCount, mine: tip.myReactions }),
    }),
  );
  const on = state.mine.length > 0;
  const comments = commentCount ?? tip.commentCount;

  return (
    <div className={`-ml-2.5 flex items-center gap-0.5 ${className}`}>
      <button
        type="button"
        aria-pressed={on}
        aria-label={on ? "Bỏ thích" : "Thích"}
        aria-description={`${state.count} lượt thích`}
        disabled={react.isPending}
        onClick={() => {
          if (!requireAccount("cheer")) return;
          // Bỏ thích: gỡ đúng loại cảm xúc đang bật (bài cũ có thể là "cheer").
          const kind = on ? (state.mine[0] === "cheer" ? "cheer" : "like") : "like";
          setState((s) => ({ count: Math.max(0, s.count + (on ? -1 : 1)), mine: on ? [] : ["like"] }));
          react.mutate({ postId: tip.id, kind, on: !on });
        }}
        className={`${pill} ${on ? "text-danger" : "text-muted"}`}
      >
        <Heart size={19} aria-hidden fill={on ? "currentColor" : "none"} fillOpacity={on ? 0.22 : 0} />
        <span>{formatNumber(state.count)}</span>
      </button>
      <Link href={commentsHref} aria-label={`Bình luận, ${comments}`} className={`${pill} text-muted`}>
        <MessageCircle size={19} aria-hidden />
        <span aria-hidden>{formatNumber(comments)}</span>
      </Link>
      <SaveButton targetType="post" targetId={tip.id} saved={tip.saved} count={tip.saveCount} size={19} />
      {extra ? <span className="ml-auto flex items-center">{extra}</span> : null}
    </div>
  );
}
