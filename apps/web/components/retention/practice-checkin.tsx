"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { skillIcon } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";

export type PracticeSkill = { id: string; slug: string; name: string; categorySlug: string };
type Rhythm = RouterOutputs["rhythm"]["me"];

/** Trùng PRACTICE_NOTE_MAX (packages/validation) — hằng số form, server vẫn kiểm tra. */
const NOTE_MAX = 140;

/**
 * "Hôm nay có luyện": chọn kỹ năng (một chạm), ghi chú riêng tư tùy chọn ≤ 140 ký tự viết bằng chữ tay.
 * `practice_checkin` do server ghi, client không gửi thêm sự kiện.
 */
export function PracticeCheckIn({
  open,
  onClose,
  skills,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  skills: PracticeSkill[];
  onDone?: (rhythm: Rhythm) => void;
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const id = useId();
  const [skillId, setSkillId] = useState(skills[0]?.id ?? "");
  const [note, setNote] = useState("");
  const checkIn = useMutation(
    trpc.practice.checkIn.mutationOptions({
      onSuccess: (r) => {
        onDone?.(r.rhythm);
        toast(r.alreadyToday ? "Đã ghi buổi hôm nay" : "Đã ghi một buổi luyện");
        setNote("");
        onClose();
        void qc.invalidateQueries({ queryKey: trpc.practice.recent.pathKey() });
        void qc.invalidateQueries({ queryKey: trpc.rhythm.me.pathKey() });
        router.refresh();
      },
      onError: (e) => toast(e.message || "Chưa ghi được. Thử lại nhé.", "error"),
    }),
  );
  const left = NOTE_MAX - note.length;

  return (
    <Sheet open={open} onClose={onClose} title="Hôm nay luyện gì?">
      <form
        className="flex flex-col gap-4 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!skillId || checkIn.isPending) return;
          checkIn.mutate({ skillId, note: note.trim() || undefined });
        }}
      >
        <div role="radiogroup" aria-label="Kỹ năng" className="flex flex-wrap gap-2">
          {skills.map((s) => {
            const on = s.id === skillId;
            const Icon = skillIcon(s.slug, s.categorySlug);
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setSkillId(s.id)}
                className={`pressable inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors ${
                  on ? "border-accent bg-accent-soft text-text" : "border-btn-line bg-btn text-text hover:bg-btn-hover"
                }`}
              >
                <Icon size={17} className={on ? "text-accent" : "text-muted"} aria-hidden />
                {s.name}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-note`} className="sr-only">
            Ghi chú cho riêng bạn (không bắt buộc)
          </label>
          <textarea
            id={`${id}-note`}
            name="note"
            rows={2}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi vài chữ cho riêng mình…"
            autoComplete="off"
            className="field w-full resize-none px-3.5 py-2.5 font-hand text-text"
          />
          {left <= 30 ? (
            <span className="tabular self-end text-caption text-muted" aria-live="polite">
              {left}
            </span>
          ) : null}
        </div>
        <Button type="submit" className="w-full" disabled={!skillId || checkIn.isPending}>
          {checkIn.isPending ? "Đang ghi…" : "Ghi lại"}
        </Button>
      </form>
    </Sheet>
  );
}
