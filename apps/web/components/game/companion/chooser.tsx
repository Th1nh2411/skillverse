"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import {
  COMPANION_NAME_MAX,
  COMPANION_SPECIES,
  COMPANION_SPECIES_NAMES,
  type CompanionSpecies,
} from "@skillverse/validation";
import { Button } from "@/components/ui/button";
import { useTRPC } from "@/lib/trpc";
import { Companion } from "./companion";

type Detail = NonNullable<RouterOutputs["companion"]["me"]>;

/**
 * Chọn bạn đồng hành: một chạm vào hình là chọn, tên không bắt buộc. Đổi loài bao nhiêu lần cũng được (D101).
 * `skipLabel` có giá trị → khi chưa chọn gì, nút dưới cùng là lối "để sau" (onboarding).
 */
export function CompanionChooser({
  current,
  stage = 3,
  submitLabel = "Chọn",
  skipLabel,
  onDone,
  onSkip,
}: {
  current?: { species: CompanionSpecies; name: string | null } | null;
  /** Bậc dùng để vẽ hình xem trước (bậc thật của người dùng nếu đã có). */
  stage?: number;
  submitLabel?: string;
  skipLabel?: string;
  onDone: (c: Detail) => void;
  onSkip?: () => void;
}) {
  const trpc = useTRPC();
  const [species, setSpecies] = useState<CompanionSpecies | null>(current?.species ?? null);
  const [name, setName] = useState(current?.name ?? "");
  const choose = useMutation(trpc.companion.choose.mutationOptions({ onSuccess: (c) => onDone(c) }));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!species) return onSkip?.();
        choose.mutate({ species, name: name.trim() });
      }}
    >
      <div role="radiogroup" aria-label="Loài bạn đồng hành" className="grid grid-cols-3 gap-2">
        {COMPANION_SPECIES.map((s) => {
          const on = species === s;
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={COMPANION_SPECIES_NAMES[s]}
              onClick={() => setSpecies(s)}
              className={`pressable flex aspect-square items-center justify-center rounded-card border bg-surface ${
                on ? "border-2 border-accent bg-accent-soft" : "border-border"
              }`}
            >
              <Companion
                key={on ? "on" : "off"}
                species={s}
                stage={stage}
                mood={on ? "celebrating" : "idle"}
                still={!on}
                size={92}
                className={`h-auto w-[86%] ${stage <= 2 ? "origin-[50%_88%] scale-[1.3]" : ""}`}
              />
            </button>
          );
        })}
      </div>

      {species ? (
        <label className="field flex min-h-[52px] items-center gap-2 px-4">
          <span className="shrink-0 font-display text-lead font-semibold">{COMPANION_SPECIES_NAMES[species]}</span>
          <input
            type="text"
            aria-label="Tên bạn đồng hành (không bắt buộc)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={COMPANION_NAME_MAX}
            autoComplete="off"
            spellCheck={false}
            placeholder="Đặt tên…"
            className="min-w-0 flex-1 bg-transparent text-right text-text outline-none placeholder:text-faint"
          />
        </label>
      ) : null}

      {choose.error ? (
        <p role="alert" className="text-sm text-danger">
          {choose.error.message}
        </p>
      ) : null}

      {species ? (
        <Button type="submit" className="w-full" disabled={choose.isPending}>
          {choose.isPending ? "Đang lưu…" : submitLabel}
        </Button>
      ) : skipLabel ? (
        <Button type="submit" variant="ghost" className="w-full">
          {skipLabel}
        </Button>
      ) : (
        <Button type="submit" className="w-full" disabled>
          {submitLabel}
        </Button>
      )}
    </form>
  );
}
