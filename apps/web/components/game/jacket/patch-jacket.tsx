"use client";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, LayoutGrid, Pencil, Plus, ShieldCheck } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { InkFilter } from "../companion/kit";
import type { RouterOutputs } from "@skillverse/api";
import { Button } from "@/components/ui/button";
import { LevelPatch, shapePath } from "@/components/ui/level-patch";
import { Sheet } from "@/components/ui/sheet";
import { milestoneName } from "@/lib/milestone";
import { formatNumber, patchShape, skillIcon } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";
import "../game.css";

type Page = RouterOutputs["profile"]["patches"];
type Group = Page["items"][number];
type PatchT = Group["patches"][number];
type Picked = { group: Group; patch: PatchT };

/** Vải áo là VẬT THỂ như miếng huy hiệu: giữ màu ở cả hai giao diện. */
const CANVAS = "#66744f";
const CANVAS_DEEP = "#56633f";
const SEAM = "#e6dfc4";
const TAILOR_CHALK = "#f1ebd6";

/** 9 chỗ khâu trên lưng áo (tọa độ viewBox 340×250), xếp từ giữa ra; mỗi chỗ nghiêng nhẹ như khâu tay. */
const SLOTS: { x: number; y: number; r: number }[] = [
  { x: 170, y: 152, r: -3 },
  { x: 119, y: 150, r: 4 },
  { x: 221, y: 153, r: -5 },
  { x: 170, y: 103, r: 3 },
  { x: 120, y: 102, r: -4 },
  { x: 220, y: 104, r: 5 },
  { x: 170, y: 201, r: -2 },
  { x: 121, y: 200, r: 3 },
  { x: 219, y: 201, r: -4 },
];
const SLOT = 46;
const VB_W = 340;
const VB_H = 250;

const dateFmt = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "numeric", year: "numeric" });

/** Miếng phác phấn: cùng dáng với huy hiệu của danh mục nhưng chỉ có nét phấn, không vải, không viền khâu. */
export function ChalkPatch({
  categorySlug,
  slug,
  size,
  tone = "paper",
  label,
}: {
  categorySlug: string;
  slug: string;
  size: number;
  /** "fabric": phấn thợ may trên vải áo (màu cố định); "paper": phấn / bút chì theo giao diện. */
  tone?: "fabric" | "paper";
  label?: string;
}) {
  const Icon = skillIcon(slug, categorySlug);
  const color = tone === "fabric" ? TAILOR_CHALK : "var(--color-chalk)";
  const a11y = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true as const };
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} {...a11y}>
      <path
        d={shapePath(patchShape(categorySlug), 0.9)}
        fill="none"
        stroke={color}
        strokeWidth={3.4}
        strokeDasharray="15 5.5 6.5 5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.9}
      />
      <Icon x={34} y={34} width={32} height={32} strokeWidth={2} color={color} opacity={0.85} />
    </svg>
  );
}

function PatchArt({ group, patch, size, tone }: { group: Group; patch: PatchT; size: number; tone: "fabric" | "paper" }) {
  const { skill } = group;
  return patch.state === "verified" ? (
    <LevelPatch categorySlug={skill.category.slug} rarity={skill.rarity} icon={skillIcon(skill.slug, skill.category.slug)} size={size} />
  ) : (
    <ChalkPatch categorySlug={skill.category.slug} slug={skill.slug} size={size} tone={tone} />
  );
}

const patchLabel = (g: Group, p: PatchT) =>
  `${g.skill.name}, mốc ${milestoneName(p.title, p.level)}, ${p.state === "verified" ? "đã xác nhận" : "tự đánh dấu"}`;

/**
 * Áo khoác huy hiệu (D104): mốc đã được cộng đồng xác nhận = miếng vải thêu khâu lên áo; mốc tự đánh dấu = nét phấn thợ may.
 * Chạm một miếng → sheet nhỏ (kỹ năng, mốc, ngày). Quá 9 miếng → "xem tất cả" mở lưới theo kỹ năng, tải thêm theo trang.
 */
export function PatchJacket({
  handle,
  initial,
  own = false,
  aside,
  className = "",
}: {
  handle: string;
  initial: Page;
  own?: boolean;
  /** Bạn đồng hành đứng cạnh áo (góc dưới trái). */
  aside?: ReactNode;
  className?: string;
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [pages, setPages] = useState<Page[]>([initial]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [allOpen, setAllOpen] = useState(false);

  const groups = useMemo(() => pages.flatMap((p) => p.items), [pages]);
  const nextCursor = pages[pages.length - 1]?.nextCursor ?? null;
  const totals = initial.totals;

  // Áo hiện 9 miếng mới nhất của trang đầu (mỗi mốc một miếng).
  const recent = useMemo(
    () =>
      initial.items
        .flatMap((group) => group.patches.map((patch) => ({ group, patch })))
        .sort((a, b) => +new Date(b.patch.at) - +new Date(a.patch.at) || b.patch.level - a.patch.level)
        .slice(0, SLOTS.length),
    [initial],
  );
  const more = totals.patches - recent.length;

  async function loadMore() {
    if (!nextCursor || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await qc.fetchQuery(trpc.profile.patches.queryOptions({ handle, cursor: nextCursor, limit: 12 }));
      setPages((prev) => [...prev, page]);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  const empty = totals.patches === 0;

  return (
    <section aria-label="Áo khoác huy hiệu" className={`relative ${className}`}>
      <div className="relative mx-auto w-full max-w-[420px]" style={{ aspectRatio: `${VB_W} / ${VB_H}` }}>
        <JacketArt empty={empty} />

        {recent.map(({ group, patch }, i) => {
          const s = SLOTS[i]!;
          return (
            <button
              key={`${group.skill.slug}-${patch.level}`}
              type="button"
              aria-haspopup="dialog"
              aria-label={patchLabel(group, patch)}
              onClick={() => setPicked({ group, patch })}
              className="jacket-patch absolute flex min-w-11 flex-col items-center"
              style={{
                left: `${((s.x - SLOT / 2) / VB_W) * 100}%`,
                top: `${((s.y - SLOT / 2) / VB_H) * 100}%`,
                width: `${(SLOT / VB_W) * 100}%`,
                rotate: `${s.r}deg`,
              }}
            >
              <span className="block w-full [&>svg]:h-auto [&>svg]:w-full">
                <PatchArt group={group} patch={patch} size={SLOT} tone="fabric" />
              </span>
              <Pips n={patch.level} />
            </button>
          );
        })}

        {empty && own ? (
          <Link
            href="/discover"
            aria-label="Chọn kỹ năng đầu tiên"
            className="pressable absolute flex items-center justify-center rounded-full"
            style={{ left: "43.5%", top: "50%", width: "13%", aspectRatio: "1" }}
          >
            <Plus size={24} strokeWidth={2.6} color={TAILOR_CHALK} aria-hidden />
          </Link>
        ) : null}

        {aside ? <div className="absolute -bottom-1 left-0">{aside}</div> : null}

        {totals.patches > 0 ? (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={`Xem tất cả ${totals.patches} huy hiệu`}
            onClick={() => setAllOpen(true)}
            className="pressable tabular absolute bottom-0 right-0 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-btn-line bg-btn px-3 text-meta font-bold text-text"
          >
            <LayoutGrid size={16} aria-hidden />
            {more > 0 ? `+${formatNumber(more)}` : formatNumber(totals.patches)}
          </button>
        ) : null}
      </div>

      <Sheet open={picked !== null && !allOpen} onClose={() => setPicked(null)} title={picked?.group.skill.name ?? "Huy hiệu"}>
        {picked && !allOpen ? <Detail picked={picked} onPick={setPicked} /> : null}
      </Sheet>

      <Sheet
        open={allOpen}
        onClose={() => {
          setAllOpen(false);
          setPicked(null);
        }}
        title="Huy hiệu"
      >
        {allOpen ? (
          <div className="flex flex-col gap-3 pt-1 text-text">
            <p className="tabular flex items-center gap-4 text-sm font-semibold">
              <span className="inline-flex items-center gap-1.5 text-teal">
                <ShieldCheck size={17} aria-hidden />
                <span className="sr-only">Đã xác nhận</span>
                {formatNumber(totals.verified)}
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted">
                <Pencil size={15} aria-hidden />
                <span className="sr-only">Tự đánh dấu</span>
                {formatNumber(totals.patches - totals.verified)}
              </span>
            </p>
            {picked ? (
              <div className="sticky top-0 z-10 -mx-1 rounded-card border border-border bg-surface px-3 py-2.5">
                <DetailLine picked={picked} />
              </div>
            ) : null}
            <ul className="flex flex-col">
              {groups.map((g) => (
                <li key={g.skill.slug} className="flex flex-col gap-1 border-b border-border py-3 last:border-b-0">
                  <h3 className="font-label text-body font-bold">{g.skill.name}</h3>
                  <GroupRow group={g} picked={picked} onPick={setPicked} />
                </li>
              ))}
            </ul>
            {failed ? (
              <p role="alert" className="text-sm text-danger">
                Không tải được. Thử lại nhé.
              </p>
            ) : null}
            {nextCursor ? (
              <Button variant="ghost" size="md" className="w-full" disabled={loading} onClick={loadMore}>
                {loading ? "Đang tải…" : "Xem thêm"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </section>
  );
}

/** Số thứ tự mốc = số mũi chấm dưới miếng huy hiệu. */
function Pips({ n }: { n: number }) {
  return (
    <span aria-hidden className="mt-[3%] flex gap-[2px]">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="size-[3px] rounded-full" style={{ background: TAILOR_CHALK }} />
      ))}
    </span>
  );
}

/** Hàng mốc của một kỹ năng: đã khâu / phác phấn / chỗ trống chấm chấm. */
function GroupRow({ group, picked, onPick }: { group: Group; picked: Picked | null; onPick: (p: Picked) => void }) {
  const byLevel = new Map(group.patches.map((p) => [p.level, p]));
  return (
    <ul className="-ml-1 flex items-center gap-0.5">
      {Array.from({ length: group.skill.maxLevel }, (_, i) => {
        const patch = byLevel.get(i + 1);
        if (!patch) {
          return (
            <li key={i} aria-hidden className="flex size-12 items-center justify-center">
              <span className="size-7 rounded-full border border-dashed border-border-strong/60" />
            </li>
          );
        }
        const on = picked?.group.skill.slug === group.skill.slug && picked.patch.level === patch.level;
        return (
          <li key={i}>
            <button
              type="button"
              aria-pressed={on}
              aria-label={patchLabel(group, patch)}
              onClick={() => onPick({ group, patch })}
              className={`jacket-patch flex size-12 items-center justify-center rounded-ctl ${on ? "bg-accent-soft outline-2 outline-dashed outline-accent" : ""}`}
            >
              <PatchArt group={group} patch={patch} size={40} tone="paper" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function DetailLine({ picked }: { picked: Picked }) {
  const { group, patch } = picked;
  const verified = patch.state === "verified";
  return (
    <div className="flex items-center gap-3 text-text" aria-live="polite">
      <PatchArt group={group} patch={patch} size={56} tone="paper" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-label text-lead font-extrabold leading-tight">{milestoneName(patch.title, patch.level)}</p>
        <p className="tabular flex items-center gap-3 text-meta text-muted">
          <span className="inline-flex items-center gap-1">
            <CalendarDays size={14} aria-hidden />
            <time dateTime={new Date(patch.at).toISOString()}>{dateFmt.format(new Date(patch.at))}</time>
          </span>
          {verified ? (
            <span className="inline-flex items-center gap-1 text-teal">
              <ShieldCheck size={15} aria-hidden />
              <span className="sr-only">Đã xác nhận</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-hand text-sm">
              <Pencil size={13} aria-hidden />
              tự đánh dấu
            </span>
          )}
        </p>
      </div>
      <Link
        href={`/skills/${group.skill.slug}`}
        aria-label={`Chi tiết ${group.skill.name}`}
        className="pressable -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-muted hover:bg-surface-2 hover:text-text"
      >
        <ChevronRight size={20} aria-hidden />
      </Link>
    </div>
  );
}

function Detail({ picked, onPick }: { picked: Picked; onPick: (p: Picked) => void }) {
  return (
    <div className="flex flex-col gap-2 pt-2">
      <DetailLine picked={picked} />
      <GroupRow group={picked.group} picked={picked} onPick={onPick} />
    </div>
  );
}

/** Áo khoác dã ngoại nhìn từ sau lưng. Áo trống có ba vệt phấn chờ miếng huy hiệu đầu tiên. */
function JacketArt({ empty }: { empty: boolean }) {
  const inkId = `ink${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      className="absolute inset-0 h-full w-full overflow-visible"
      fill="none"
      stroke="var(--cmp-ink)"
      strokeWidth={2.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <defs>
        <InkFilter id={inkId} seed={11} amount={3.2} />
      </defs>
      <g className="cmp-edge">
      <g filter={`url(#${inkId})`}>
      {/* tay áo */}
      <path d="M88 44 L62 50 Q49 54 44 67 L15 163 Q12 172 21 175 L50 185 Q58 187 61 179 L90 104 Z" fill={CANVAS_DEEP} />
      <path d="M252 44 L278 50 Q291 54 296 67 L325 163 Q328 172 319 175 L290 185 Q282 187 279 179 L250 104 Z" fill={CANVAS_DEEP} />
      {/* thân */}
      <path d="M126 27 L84 42 L86 229 Q86 239 96 239 L244 239 Q254 239 254 229 L256 42 L214 27 Q170 50 126 27 Z" fill={CANVAS} />
      {/* cổ áo */}
      <path d="M126 27 Q170 12 214 27 L222 40 Q170 60 118 40 Z" fill={CANVAS_DEEP} />
      <path d="M140 27 Q170 38 200 27" strokeWidth={1.6} opacity={0.6} />
      {/* đường may: cầu vai, gấu, cổ tay */}
      <g stroke={SEAM} strokeWidth={1.6} strokeDasharray="5 4" opacity={0.6}>
        <path d="M87 70 Q170 84 253 70" />
        <path d="M88 229 H252" />
        <path d="M22 160 L56 172" />
        <path d="M318 160 L284 172" />
      </g>
      {empty ? (
        <g stroke={TAILOR_CHALK} strokeWidth={1.8} strokeDasharray="7 2.5 3 2.5" opacity={0.85}>
          <circle cx={170} cy={141} r={21} />
          <path d="M119 120 l18 7 v20 q0 12 -18 17 q-18 -5 -18 -17 v-20 z" opacity={0.55} />
          <rect x={202} y={122} width={38} height={38} rx={10} opacity={0.55} />
        </g>
      ) : null}
      </g>
      </g>
    </svg>
  );
}
