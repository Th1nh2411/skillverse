"use client";
import { useMutation } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { useTRPC } from "@/lib/trpc";

/** Cài đặt: "Hiện trong danh sách Đang học" (D83) — công tắc, lưu ngay khi gạt (`user.updatePrivacy`). */
export function LearnersPrivacyToggle({ initial, className = "" }: { initial: boolean; className?: string }) {
  const trpc = useTRPC();
  const toast = useToast();
  const [on, setOn] = useState(initial);
  const save = useMutation(
    trpc.user.updatePrivacy.mutationOptions({
      onSuccess: (r) => setOn(r.showInLearners),
      onError: (e) => {
        setOn((v) => !v);
        toast(e.message || "Chưa lưu được. Thử lại nhé.", "error");
      },
    }),
  );
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={save.isPending}
      onClick={() => {
        setOn(!on);
        save.mutate({ showInLearners: !on });
      }}
      className={className}
    >
      <Users size={20} className="text-muted" aria-hidden />
      <span className="flex-1 text-left">Hiện trong “Đang học”</span>
      <span
        aria-hidden
        className={`relative h-6 w-10 shrink-0 rounded-full border transition-colors ${
          on ? "border-teal bg-teal" : "border-border-strong bg-surface-3"
        }`}
      >
        <span
          className={`absolute top-0.5 size-[18px] rounded-full bg-surface transition-transform ${on ? "translate-x-[18px]" : "translate-x-0.5"}`}
        />
      </span>
    </button>
  );
}
