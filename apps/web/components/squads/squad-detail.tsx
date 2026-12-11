"use client";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  Archive,
  BellRing,
  Check,
  CircleDashed,
  Crown,
  Flame,
  Lightbulb,
  LogOut,
  MoreHorizontal,
  PartyPopper,
  Pencil,
  RefreshCw,
  Share2,
  ShieldCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useId, useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { SQUAD_NAME_MAX, squadName } from "@skillverse/validation";
import { FoundingMark } from "@/components/community/founding-mark";
import { CompanionAvatar } from "@/components/game/companion/companion";
import { BackButton } from "@/components/ui/back-button";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { MilestoneBar } from "@/components/ui/milestone";
import { Avatar } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { skillIcon } from "@/lib/skill-visual";
import { squadErrorHandled, squadErrorText } from "@/lib/squad-errors";
import { timeAgo } from "@/lib/time";
import { useTRPC } from "@/lib/trpc";
import { GoalFire, goalLabel } from "./goal-art";
import { shareInvite } from "./invite";

type Detail = RouterOutputs["squad"]["get"];
type Member = Detail["members"][number];
type Activity = Detail["activity"][number];

const menuRow =
  "-mx-2 flex min-h-12 w-[calc(100%+16px)] items-center gap-3 rounded-ctl px-2 text-left text-body font-semibold text-text hover:bg-surface-3";

/** /squads/[id] — chi tiết tổ (`squad.get`, chỉ thành viên). Một hành động chính: mời bạn khi tổ chưa đủ 2 người. */
export function SquadDetail({ initial }: { initial: Detail }) {
  const trpc = useTRPC();
  const toast = useToast();
  const q = useQuery(trpc.squad.get.queryOptions({ id: initial.id }, { initialData: initial }));
  const d = q.data;
  const [menu, setMenu] = useState(false);
  const full = d.members.length >= d.maxMembers;
  const SkillIcon = skillIcon(d.skill.slug);

  async function invite() {
    const r = await shareInvite(d.inviteCode);
    if (r === "copied") toast("Đã sao chép link mời");
  }

  return (
    <>
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback="/squads" />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="-my-0.5 truncate py-0.5 font-display text-title font-extrabold">{d.name}</h1>
        </div>
        {full ? null : <IconButton label="Mời bạn vào tổ" icon={Share2} iconSize={20} onClick={invite} />}
        <IconButton label="Tùy chọn tổ" icon={MoreHorizontal} aria-haspopup="dialog" onClick={() => setMenu(true)} />
      </header>
      <p className="px-5">
        <Link
          href={`/skills/${d.skill.slug}`}
          className="pressable -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-1 text-sm font-semibold text-muted hover:text-text"
        >
          <SkillIcon size={16} className="text-accent" aria-hidden />
          {d.skill.name}
        </Link>
      </p>

      <section aria-label="Mục tiêu tuần này" className="mx-5 flex flex-col items-center gap-2 rounded-hero border border-border bg-surface bg-dotgrid px-4 pb-4 pt-3 text-center">
        <GoalFire goal={d.weeklyGoal} size={132} />
        {d.weeklyGoal.active ? (
          d.weeklyGoal.complete ? (
            <p className="font-hand text-lead text-text" aria-hidden>
              Cả tổ đã luyện tuần này!
            </p>
          ) : (
            <p className="tabular font-display text-title font-extrabold text-text" aria-hidden>
              {d.weeklyGoal.practiced}/{d.weeklyGoal.total}
            </p>
          )
        ) : (
          <>
            <p className="text-body font-semibold text-text">Thêm một người bạn để nhóm lửa</p>
            <Button onClick={invite} className="mt-1 w-full max-w-[280px]">
              <UserPlus size={18} aria-hidden />
              Mời bạn
            </Button>
          </>
        )}
        <span className="sr-only">{goalLabel(d.weeklyGoal)}</span>
      </section>

      <section aria-labelledby="squad-members" className="flex flex-col px-5 pt-5">
        <h2 id="squad-members" className="sr-only">
          Thành viên
        </h2>
        <ul className="flex flex-col">
          {d.members.map((m) => (
            <MemberRow key={m.userId} m={m} squadId={d.id} maxLevel={d.skill.maxLevel} />
          ))}
        </ul>
      </section>

      {d.activity.length > 0 ? (
        <section aria-labelledby="squad-activity" className="flex flex-col px-5 pt-6">
          <h2 id="squad-activity" className="font-label text-sm font-bold tracking-wide text-muted">
            Gần đây
          </h2>
          <ul className="flex flex-col pt-1">
            {d.activity.map((a, i) => (
              <ActivityRow key={`${a.type}-${a.user.handle}-${a.at.getTime()}-${i}`} a={a} skillSlug={d.skill.slug} />
            ))}
          </ul>
        </section>
      ) : null}

      <SquadMenu d={d} open={menu} onClose={() => setMenu(false)} onInvite={invite} canInvite={!full} />
    </>
  );
}

function MemberRow({ m, squadId, maxLevel }: { m: Member; squadId: string; maxLevel: number }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const toast = useToast();
  const cheer = useMutation(
    trpc.squad.cheer.mutationOptions({
      onSuccess: (r) => {
        toast(r.kind === "cheer" ? `Đã cổ vũ ${m.displayName}` : `Đã nhắc nhẹ ${m.displayName}`);
        void qc.invalidateQueries({ queryKey: trpc.squad.get.queryKey({ id: squadId }) });
      },
      onError: (e) => {
        if (!squadErrorHandled(e)) toast(squadErrorText(e), "error");
        void qc.invalidateQueries({ queryKey: trpc.squad.get.queryKey({ id: squadId }) });
      },
    }),
  );
  return (
    <li data-member={m.handle} className="flex min-h-16 items-center gap-1 border-b border-border py-2 last:border-0">
      <Link href={`/u/${m.handle}`} className="flex min-w-0 flex-1 items-center gap-4">
        <span className="relative shrink-0">
          <Avatar name={m.displayName} size={44} />
          {m.companion ? (
            <CompanionAvatar
              species={m.companion.species}
              stage={m.companion.stage}
              size={28}
              className="absolute -bottom-1.5 -right-2.5 rounded-full ring-2 ring-bg"
            />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 items-center gap-1 text-body font-semibold text-text">
            <span className="truncate">{m.isMe ? "Bạn" : m.displayName}</span>
            {m.isFounding ? <FoundingMark size={15} /> : null}
            {m.role === "owner" ? <Crown size={14} className="shrink-0 text-accent" role="img" aria-label="Chủ tổ" /> : null}
          </span>
          {m.milestone.title ? <span className="truncate text-meta text-muted">{m.milestone.title}</span> : null}
          <MilestoneBar value={m.milestone.level} max={maxLevel} verified={m.milestone.verifiedLevel} showNext={false} className="max-w-[160px]" />
        </span>
      </Link>
      {m.practicedThisWeek ? (
        <span role="img" aria-label="Đã luyện tuần này" data-practiced="true" className="inline-flex size-9 shrink-0 items-center justify-center text-teal">
          <Flame size={20} aria-hidden />
        </span>
      ) : (
        <span role="img" aria-label="Chưa luyện tuần này" data-practiced="false" className="inline-flex size-9 shrink-0 items-center justify-center text-faint">
          <CircleDashed size={18} aria-hidden />
        </span>
      )}
      {m.isMe ? null : (
        <>
          {m.canNudge ? (
            <IconButton
              label={`Nhắc nhẹ ${m.displayName}`}
              icon={BellRing}
              iconSize={20}
              className="text-muted!"
              disabled={cheer.isPending}
              onClick={() => cheer.mutate({ squadId, toUserId: m.userId, kind: "nudge" })}
            />
          ) : null}
          <IconButton
            label={m.canCheer ? `Cổ vũ ${m.displayName}` : `Hôm nay đã cổ vũ ${m.displayName} đủ rồi`}
            icon={PartyPopper}
            iconSize={20}
            className={m.canCheer ? "text-accent!" : "text-faint!"}
            disabled={!m.canCheer || cheer.isPending}
            onClick={() => cheer.mutate({ squadId, toUserId: m.userId, kind: "cheer" })}
          />
        </>
      )}
    </li>
  );
}

const ACT: Record<Activity["type"], { Icon: LucideIcon; tone: string; verb: string }> = {
  tick: { Icon: Check, tone: "text-muted", verb: "xong mốc" },
  verified: { Icon: ShieldCheck, tone: "text-teal", verb: "được xác nhận mốc" },
  tip: { Icon: Lightbulb, tone: "text-accent", verb: "chia sẻ mẹo" },
};

function ActivityRow({ a, skillSlug }: { a: Activity; skillSlug: string }) {
  const { Icon, tone, verb } = ACT[a.type];
  const href = a.type === "tip" && a.tipId ? `/tips/${a.tipId}` : `/skills/${skillSlug}`;
  return (
    <li data-activity={a.type}>
      <Link href={href} className="-mx-2 flex min-h-12 items-center gap-3 rounded-ctl px-2 py-1.5 hover:bg-surface">
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 ${tone}`}>
          <Icon size={16} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 text-sm leading-snug text-text">
          <b className="font-semibold">{a.user.displayName}</b> <span className="text-muted">{verb}</span>
          {a.title ? <> {a.title}</> : null}
        </span>
        <time className="shrink-0 text-caption text-muted" dateTime={a.at.toISOString()}>
          {timeAgo(a.at)}
        </time>
      </Link>
    </li>
  );
}

type Pane = "menu" | "rename" | "rotate" | "archive" | "leave";

function SquadMenu({ d, open, onClose, onInvite, canInvite }: { d: Detail; open: boolean; onClose: () => void; onInvite: () => void; canInvite: boolean }) {
  const [pane, setPane] = useState<Pane>("menu");
  const close = () => {
    onClose();
    setPane("menu");
  };
  const owner = d.role === "owner";
  const title = pane === "rename" ? "Đổi tên tổ" : pane === "rotate" ? "Đổi link mời?" : pane === "archive" ? "Cất tổ này đi?" : pane === "leave" ? "Rời tổ?" : d.name;
  return (
    <Sheet open={open} onClose={close} title={title}>
      {!open ? null : pane === "menu" ? (
        <div className="flex flex-col pt-2">
          {canInvite ? (
            <button type="button" className={menuRow} onClick={onInvite}>
              <Share2 size={20} className="text-muted" aria-hidden />
              Mời bạn
            </button>
          ) : null}
          {owner ? (
            <>
              <button type="button" className={menuRow} onClick={() => setPane("rename")}>
                <Pencil size={20} className="text-muted" aria-hidden />
                Đổi tên
              </button>
              <button type="button" className={menuRow} onClick={() => setPane("rotate")}>
                <RefreshCw size={20} className="text-muted" aria-hidden />
                Đổi link mời
              </button>
            </>
          ) : null}
          <button type="button" className={menuRow} onClick={() => setPane("leave")}>
            <LogOut size={20} className="text-muted" aria-hidden />
            Rời tổ
          </button>
          {owner ? (
            <button type="button" className={menuRow.replace("text-text", "text-danger")} onClick={() => setPane("archive")}>
              <Archive size={20} aria-hidden />
              Cất tổ đi
            </button>
          ) : null}
        </div>
      ) : pane === "rename" ? (
        <RenameForm d={d} onDone={close} />
      ) : pane === "rotate" ? (
        <RotatePane d={d} onDone={close} onBack={() => setPane("menu")} />
      ) : pane === "archive" ? (
        <ArchivePane d={d} onBack={() => setPane("menu")} />
      ) : (
        <LeavePane d={d} onBack={() => setPane("menu")} />
      )}
    </Sheet>
  );
}

function RenameForm({ d, onDone }: { d: Detail; onDone: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const toast = useToast();
  const id = useId();
  const [name, setName] = useState(d.name);
  const [error, setError] = useState<string | null>(null);
  const parsed = squadName.safeParse(name);
  const rename = useMutation(
    trpc.squad.rename.mutationOptions({
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: trpc.squad.pathKey() });
        toast("Đã đổi tên tổ");
        onDone();
      },
      onError: (e) => setError(squadErrorText(e, "Chưa đổi được tên. Thử lại nhé.")),
    }),
  );
  const message = !parsed.success && name.trim() !== "" ? (parsed.error.issues[0]?.message ?? "Tên tổ chưa hợp lệ") : error;
  return (
    <form
      noValidate
      className="flex flex-col gap-3 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (parsed.success) rename.mutate({ squadId: d.id, name: parsed.data });
      }}
    >
      <label htmlFor={id} className="sr-only">
        Tên tổ
      </label>
      <input
        id={id}
        name="name"
        type="text"
        autoComplete="off"
        maxLength={SQUAD_NAME_MAX}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        aria-invalid={Boolean(message)}
        aria-describedby={message ? `${id}-err` : undefined}
        className="min-h-[52px] w-full field px-4 text-body font-semibold"
      />
      {message ? (
        <p id={`${id}-err`} role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
      <Button type="submit" disabled={!parsed.success || rename.isPending || parsed.data === d.name} className="w-full">
        {rename.isPending ? "Đang lưu…" : "Lưu tên"}
      </Button>
    </form>
  );
}

function Confirm({
  text,
  confirm,
  pending,
  danger,
  error,
  onConfirm,
  onBack,
}: {
  text: string;
  confirm: string;
  pending: boolean;
  danger?: boolean;
  error: string | null;
  onConfirm: () => void;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 pt-1">
      <p className="text-body leading-snug text-text">{text}</p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2.5">
        <Button variant="secondary" size="md" onClick={onBack}>
          Thôi
        </Button>
        <Button variant={danger ? "danger" : "primary"} size="md" disabled={pending} onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </div>
  );
}

function RotatePane({ d, onDone, onBack }: { d: Detail; onDone: () => void; onBack: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const toast = useToast();
  const rotate = useMutation(
    trpc.squad.rotateInvite.mutationOptions({
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: trpc.squad.get.queryKey({ id: d.id }) });
        toast("Đã đổi link mời");
        onDone();
      },
    }),
  );
  return (
    <Confirm
      text="Link mời cũ sẽ hết dùng được ngay. Ai đã ở trong tổ thì không ảnh hưởng."
      confirm="Đổi link"
      pending={rotate.isPending}
      error={rotate.error ? squadErrorText(rotate.error) : null}
      onConfirm={() => rotate.mutate({ squadId: d.id })}
      onBack={onBack}
    />
  );
}

function ArchivePane({ d, onBack }: { d: Detail; onBack: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const archive = useMutation(
    trpc.squad.archive.mutationOptions({
      onSuccess: () => {
        toast("Đã cất tổ đi");
        router.replace("/squads");
        void qc.invalidateQueries({ queryKey: trpc.squad.mine.queryKey() });
      },
    }),
  );
  return (
    <Confirm
      text="Tổ sẽ biến mất với mọi thành viên. Mốc và mẹo của từng người vẫn còn nguyên."
      confirm="Cất tổ đi"
      danger
      pending={archive.isPending || archive.isSuccess}
      error={archive.error ? squadErrorText(archive.error) : null}
      onConfirm={() => archive.mutate({ squadId: d.id })}
      onBack={onBack}
    />
  );
}

function LeavePane({ d, onBack }: { d: Detail; onBack: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const last = d.members.length <= 1;
  const leave = useMutation(
    trpc.squad.leave.mutationOptions({
      onSuccess: (r) => {
        // Lời báo theo đúng kết quả máy chủ trả về (không đoán ở trình duyệt).
        toast(r.archived ? "Bạn là người cuối cùng. Tổ đã được cất đi." : r.ownerTransferred ? "Đã rời tổ. Chủ tổ mới đã nhận quyền." : "Đã rời tổ");
        router.replace("/squads");
        void qc.invalidateQueries({ queryKey: trpc.squad.mine.queryKey() });
      },
    }),
  );
  const text = last
    ? "Bạn là người cuối cùng: rời đi thì tổ cũng được cất đi."
    : d.role === "owner"
      ? "Bạn là chủ tổ: khi bạn rời, người vào sớm nhất sẽ thành chủ tổ mới."
      : "Bạn có thể vào lại bằng link mời bất cứ lúc nào.";
  return (
    <Confirm
      text={text}
      confirm="Rời tổ"
      danger
      pending={leave.isPending || leave.isSuccess}
      error={leave.error ? squadErrorText(leave.error) : null}
      onConfirm={() => leave.mutate({ squadId: d.id })}
      onBack={onBack}
    />
  );
}
