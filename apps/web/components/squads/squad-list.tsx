"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Crown, Plus, Users } from "lucide-react";
import { useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { CampArt } from "@/components/illustrations";
import { Button, ButtonLink } from "@/components/ui/button";
import { Avatar, EmptyState, QueryError } from "@/components/ui/misc";
import { CompanionAvatar } from "@/components/game/companion/companion";
import { skillIcon } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";
import { CreateSquadSheet, type SquadSkillOption } from "./create-squad";
import { GoalFire } from "./goal-art";

type Mine = RouterOutputs["squad"]["mine"];
type Item = Mine["items"][number];

/** /squads — các tổ tôi đang ở (`squad.mine`). Mỗi tổ một thẻ: biểu tượng kỹ năng, tên, số người, lửa trại tuần này. */
export function SquadList({ initial, skills }: { initial: Mine; skills: SquadSkillOption[] }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.squad.mine.queryOptions(undefined, { initialData: initial }));
  const [creating, setCreating] = useState(false);
  const data = q.data;
  const taken = new Set(data.items.map((s) => s.skill.id));
  const options = skills.filter((s) => !taken.has(s.skillId));
  const reason = !data.canJoinMore ? `Bạn đã ở đủ ${data.maxSquads} tổ` : options.length === 0 ? "Chọn thêm một kỹ năng để lập tổ mới" : null;

  const createButton =
    options.length === 0 && data.canJoinMore ? (
      <ButtonLink href="/discover" size="md" variant={data.items.length === 0 ? "primary" : "secondary"}>
        Chọn kỹ năng
      </ButtonLink>
    ) : (
      <Button
        size={data.items.length === 0 ? "lg" : "md"}
        variant={data.items.length === 0 ? "primary" : "secondary"}
        disabled={reason !== null}
        aria-describedby={reason ? "squad-create-reason" : undefined}
        onClick={() => setCreating(true)}
      >
        <Plus size={18} strokeWidth={2.6} aria-hidden />
        Lập tổ đội
      </Button>
    );

  if (q.error && !data) return <QueryError onRetry={() => q.refetch()} />;
  return (
    <div className="flex flex-col gap-3 px-5 pt-3">
      {data.items.length === 0 ? (
        <EmptyState art={<CampArt size={150} />} title="Rủ vài người bạn cùng luyện một kỹ năng" action={createButton} />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {data.items.map((s) => (
              <SquadCard key={s.id} s={s} />
            ))}
          </ul>
          <div className="flex flex-col items-start gap-1.5 pt-1">
            {createButton}
            {reason ? (
              <p id="squad-create-reason" className="text-meta text-muted">
                {reason}
              </p>
            ) : null}
          </div>
        </>
      )}
      <CreateSquadSheet open={creating} onClose={() => setCreating(false)} skills={options} />
    </div>
  );
}

function SquadCard({ s }: { s: Item }) {
  const Icon = skillIcon(s.skill.slug);
  return (
    <li>
      <Link
        href={`/squads/${s.id}`}
        data-squad={s.id}
        className="pressable flex min-h-[84px] items-center gap-3 rounded-card border border-border bg-surface p-3.5 hover:bg-surface-hover"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-ctl bg-surface-2 text-accent">
          <Icon size={22} aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5 text-lead font-bold text-text">
            <span className="truncate">{s.name}</span>
            {s.role === "owner" ? <Crown size={15} className="shrink-0 text-accent" role="img" aria-label="Bạn là chủ tổ" /> : null}
          </span>
          <span className="truncate text-meta text-muted">{s.skill.name}</span>
          {/* Thành viên (tối đa 5, vào sớm trước): bạn đồng hành nếu có, không thì chữ cái đầu. Tên nằm trong nhãn truy cập. */}
          <span
            className="mt-1 flex items-center gap-2"
            role="img"
            aria-label={`${s.memberCount} trên ${s.maxMembers} người: ${s.members.map((m) => (m.isMe ? "bạn" : m.displayName)).join(", ")}`}
          >
            <span className="flex -space-x-1.5" aria-hidden data-squad-members={s.members.length}>
              {s.members.map((m) =>
                m.companion ? (
                  <CompanionAvatar
                    key={m.handle}
                    species={m.companion.species}
                    stage={m.companion.stage}
                    size={26}
                    className={`rounded-full ring-2 ${m.practicedThisWeek ? "ring-teal" : "ring-surface"}`}
                  />
                ) : (
                  <Avatar key={m.handle} name={m.displayName} size={26} className={`ring-2 ${m.practicedThisWeek ? "ring-teal" : "ring-surface"}`} />
                ),
              )}
            </span>
            <span className="tabular inline-flex shrink-0 items-center gap-1 text-meta text-muted">
              <Users size={13} aria-hidden />
              {s.memberCount}/{s.maxMembers}
            </span>
          </span>
        </span>
        <GoalFire goal={s.weeklyGoal} size={56} />
        <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}
