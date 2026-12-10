"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Tent } from "lucide-react";
import { useState } from "react";
import { useFeatures } from "@/components/features";
import { useGate } from "@/components/gate";
import { useTRPC } from "@/lib/trpc";
import { CreateSquadSheet } from "./create-squad";

const quiet = "pressable inline-flex min-h-11 items-center gap-1.5 rounded-ctl text-meta font-semibold text-muted hover:text-text";

/** Tổ đội có hiện với người này không: cờ `groups` bật, đã đăng nhập, không dưới 16 tuổi (D109). */
function useSquadsVisible(): boolean {
  const { groups } = useFeatures();
  const { viewer, under16 } = useGate();
  return groups && viewer.signedIn && viewer.onboarded && !under16;
}

/** Hồ sơ của tôi: lối vào /squads, kín đáo (không thêm mục ở thanh điều hướng). */
export function SquadsProfileLink({ className = "" }: { className?: string }) {
  if (!useSquadsVisible()) return <span aria-hidden />;
  return (
    <Link href="/squads" data-squads-entry="profile" className={`${quiet} -ml-1 px-1 ${className}`}>
      <Tent size={17} className="text-accent" aria-hidden />
      Tổ đội
    </Link>
  );
}

/** Trang kỹ năng: "Tổ của bạn" nếu đã có tổ ở kỹ năng này, không thì "Lập tổ đội" (ẩn khi đã ở đủ số tổ). */
export function SkillSquadEntry({ skillId, skillName }: { skillId: string; skillName: string }) {
  const visible = useSquadsVisible();
  const trpc = useTRPC();
  const mine = useQuery(trpc.squad.mine.queryOptions(undefined, { enabled: visible }));
  const [open, setOpen] = useState(false);
  if (!visible || !mine.data) return null;
  const here = mine.data.items.find((s) => s.skill.id === skillId);
  if (here) {
    return (
      <Link href={`/squads/${here.id}`} data-squads-entry="skill-mine" className={quiet}>
        <Tent size={15} className="text-accent" aria-hidden />
        Tổ của bạn
      </Link>
    );
  }
  if (!mine.data.canJoinMore) return null;
  return (
    <>
      <button type="button" aria-haspopup="dialog" data-squads-entry="skill-create" onClick={() => setOpen(true)} className={quiet}>
        <Tent size={15} className="text-accent" aria-hidden />
        Lập tổ đội
      </button>
      <CreateSquadSheet open={open} onClose={() => setOpen(false)} skills={[{ skillId, name: skillName }]} />
    </>
  );
}
