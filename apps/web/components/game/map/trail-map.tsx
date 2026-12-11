"use client";
import Link from "next/link";
import { ArrowLeft, Check, ChevronRight, Flag, Hourglass, Lock, MapPin, Video } from "lucide-react";
import { useMemo, useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { Button, ButtonLink } from "@/components/ui/button";
import { useMilestoneFlow } from "@/components/milestone-tick";
import { useGate } from "@/components/gate";
import { IconLink } from "@/components/ui/icon-button";
import { LevelPatch } from "@/components/ui/level-patch";
import { MilestoneBar } from "@/components/ui/milestone";
import { InfoSheet } from "@/components/ui/sheet";
import { milestoneName } from "@/lib/milestone";
import { categoryIcon, skillIcon } from "@/lib/skill-visual";
import { useGuestState, type GuestTick } from "@/lib/guest-progress";
import { Companion, companionLabel, type CompanionLike } from "../companion/companion";
import { seededUnit } from "./seed";
import { Terrain } from "./terrain";
import "../game.css";

type Tree = RouterOutputs["skill"]["tree"];
type SkillMap = RouterOutputs["skill"]["map"];
type Region = SkillMap["regions"][number];
/** `guestLevel`: số mốc khách đã đánh dấu trên máy này (chỉ có ở phía trình duyệt). */
type Node = Tree["nodes"][number] & { guestLevel?: number };
type Place = { node: Node; x: number; y: number };

/** Hệ tọa độ của bản đồ: rộng cố định 350 đơn vị, cao theo số chặng. SVG và các nút cùng co theo bề ngang màn. */
const W = 350;
const ROW_H = 194;
const PAD_TOP = 54;
const PAD_BOTTOM = 96;
const SIDE = 52;
const PATCH = 58;

const REGION_BG: Record<string, string> = {
  "sinh-ton": "bg-region-sinh-ton",
  "ky-nang-di": "bg-region-ky-nang-di",
  "thu-cong": "bg-region-thu-cong",
  "the-chat": "bg-region-the-chat",
};
const REGION_LINE: Record<string, string> = {
  "sinh-ton": "var(--color-region-sinh-ton-line)",
  "ky-nang-di": "var(--color-region-ky-nang-di-line)",
  "thu-cong": "var(--color-region-thu-cong-line)",
  "the-chat": "var(--color-region-the-chat-line)",
};

type Box = { x1: number; x2: number; y1: number; y2: number };

/** Ô dành riêng cho một địa điểm: huy hiệu + đá bước + tên (1–2 dòng, ước theo độ dài tên). Đường mòn và bạn đồng hành tránh ô này. */
function boxOf(p: Place): Box {
  const lines = p.node.name.length > 11 ? 2 : 1;
  const stones = p.node.state === "locked" ? 0 : 20;
  return { x1: p.x - 47, x2: p.x + 47, y1: p.y - PATCH / 2 - 4, y2: p.y + PATCH / 2 + 4 + stones + lines * 17 + 4 };
}
const inBox = (b: Box, x: number, y: number, pad = 3) => x > b.x1 - pad && x < b.x2 + pad && y > b.y1 - pad && y < b.y2 + pad;

type Seg = { x1: number; y1: number; cx1: number; cy1: number; cx2: number; cy2: number; x2: number; y2: number };
const segPoint = (s: Seg, t: number) => {
  const u = 1 - t;
  return {
    x: u * u * u * s.x1 + 3 * u * u * t * s.cx1 + 3 * u * t * t * s.cx2 + t * t * t * s.x2,
    y: u * u * u * s.y1 + 3 * u * u * t * s.cy1 + 3 * u * t * t * s.cy2 + t * t * t * s.y2,
  };
};

/**
 * Vạch đường mòn từ dưới tên của địa điểm `a` tới đỉnh huy hiệu của `b` mà không chui qua ô của địa điểm nào:
 * thử lần lượt đường chữ S ở vài độ cao, rồi đường vòng qua các "làn" trống (mép bản đồ, khe giữa hai địa điểm);
 * chọn đường ít chạm ô nhất, hòa thì chọn đường ngắn hơn.
 */
function routeTrail(a: Place, b: Place, boxes: Map<string, Box>): string {
  const from = { x: a.x, y: boxes.get(a.node.slug)!.y2 + 2 };
  const to = { x: b.x, y: b.y - PATCH / 2 - 7 };
  const others = [...boxes.entries()].filter(([slug]) => slug !== a.node.slug && slug !== b.node.slug).map(([, bx]) => bx);
  const own = [boxes.get(a.node.slug)!, boxes.get(b.node.slug)!];
  const s = (x1: number, y1: number, x2: number, y2: number, f = 0.5): Seg => {
    const cy = y1 + (y2 - y1) * f;
    return { x1, y1, cx1: x1, cy1: cy, cx2: x2, cy2: cy, x2, y2 };
  };
  const candidates: Seg[][] = [];
  for (const f of [0.5, 0.25, 0.75, 0.1, 0.9]) candidates.push([s(from.x, from.y, to.x, to.y, f)]);
  const xs = [...boxes.values()].map((bx) => (bx.x1 + bx.x2) / 2).sort((p, q) => p - q);
  const lanes = [12, W - 12, ...xs.slice(1).map((x, i) => (x + xs[i]!) / 2)];
  for (const lx of lanes) {
    for (const g of [0.5, 0.3, 0.7]) {
      const my = from.y + (to.y - from.y) * g;
      candidates.push([s(from.x, from.y, lx, my, 0.35), s(lx, my, to.x, to.y, 0.65)]);
    }
  }
  let best: { d: string; score: number } | null = null;
  for (const segs of candidates) {
    let hits = 0;
    let len = 0;
    let prev = { x: from.x, y: from.y };
    for (const seg of segs) {
      for (let i = 1; i <= 24; i++) {
        const p = segPoint(seg, i / 24);
        len += Math.hypot(p.x - prev.x, p.y - prev.y);
        prev = p;
        if (others.some((bx) => inBox(bx, p.x, p.y))) hits += 1;
        // không quay ngược vào ô của chính điểm đầu / điểm cuối
        else if (own.some((bx) => inBox(bx, p.x, p.y, -4))) hits += 1;
        if (p.x < 6 || p.x > W - 6) hits += 1;
      }
    }
    const score = hits * 1000 + len;
    if (!best || score < best.score) {
      const d = segs
        .map((g, i) => `${i ? "" : `M${g.x1.toFixed(1)} ${g.y1.toFixed(1)} `}C${g.cx1.toFixed(1)} ${g.cy1.toFixed(1)} ${g.cx2.toFixed(1)} ${g.cy2.toFixed(1)} ${g.x2.toFixed(1)} ${g.y2.toFixed(1)}`)
        .join(" ");
      best = { d, score };
    }
    if (hits === 0 && segs.length === 1) break;
  }
  return best!.d;
}

/** Chỗ đứng của bạn đồng hành cạnh địa điểm hiện tại: thử phải, trái, trên phải, trên trái; chọn chỗ không đè ô của địa điểm khác. */
function companionSpot(here: Place, boxes: Map<string, Box>, height: number, size: number): { x: number; y: number } {
  const others = [...boxes.entries()].filter(([slug]) => slug !== here.node.slug).map(([, bx]) => bx);
  const r = PATCH / 2;
  const options = [
    { x: here.x + r - 4, y: here.y - size + 10 },
    { x: here.x - r - size + 4, y: here.y - size + 10 },
    { x: here.x + r - 12, y: here.y - r - size + 14 },
    { x: here.x - r - size + 12, y: here.y - r - size + 14 },
    { x: here.x - size / 2, y: here.y - r - size + 2 },
  ];
  const clash = (o: { x: number; y: number }) =>
    (o.x < 2 || o.x + size > W - 2 || o.y < 2 || o.y + size > height - 2 ? 10 : 0) +
    others.filter((bx) => o.x < bx.x2 && o.x + size > bx.x1 && o.y < bx.y2 && o.y + size > bx.y1).length;
  return options.reduce((best, o) => (clash(o) < clash(best) ? o : best));
}

/** Mốc khách tự đánh dấu trên máy, tính theo kỹ năng: L cao nhất mà 1..L đều đã đánh dấu (khớp `selfLevel` của domain). */
function guestSelfLevels(ticks: GuestTick[]): Map<string, number> {
  const bySlug = new Map<string, Set<number>>();
  for (const t of ticks) {
    if (!t.slug) continue;
    const set = bySlug.get(t.slug) ?? new Set<number>();
    set.add(t.level);
    bySlug.set(t.slug, set);
  }
  const out = new Map<string, number>();
  for (const [slug, levels] of bySlug) {
    let l = 0;
    while (levels.has(l + 1)) l += 1;
    if (l > 0) out.set(slug, l);
  }
  return out;
}

function defaultSelection(places: Place[]) {
  const active = places
    .filter((p) => p.node.state === "practicing" && p.node.level > 0)
    .sort((a, b) => b.y - a.y);
  return (active[0] ?? places.find((p) => p.node.state === "practicing") ?? places[0])?.node.skillId;
}

/**
 * Bản đồ đường mòn của một vùng (D105): kỹ năng = địa điểm ở (x, y) do `skill.map()` gợi ý, cạnh = đường mòn,
 * 5 mốc = 5 viên đá bước dưới mỗi địa điểm. Trạng thái đọc bằng KIỂU NÉT, không bằng chữ:
 *   khâu chỉ = cộng đồng đã xác nhận, phấn = tự đánh dấu, chấm bước chân / viền đứt + khóa = chưa tới.
 * Chạm một địa điểm → bảng dưới (giữ nguyên hành động và tên truy cập của cây kỹ năng cũ).
 */
export function TrailMap({
  tree: serverTree,
  region,
  regions,
  companion,
}: {
  tree: Tree;
  region: Region | null;
  regions: { slug: string; name: string }[];
  companion?: CompanionLike | null;
}) {
  const { viewer } = useGate();
  const guest = useGuestState();
  // Khách: tiến độ nằm trong localStorage → ghép vào nút để đá bước, thanh mốc và đường mòn khớp trang kỹ năng.
  const tree = useMemo<Tree>(() => {
    if (viewer.signedIn || guest.ticks.length === 0) return serverTree;
    const local = guestSelfLevels(guest.ticks);
    if (local.size === 0) return serverTree;
    return {
      ...serverTree,
      nodes: serverTree.nodes.map((n) => {
        const l = Math.min(local.get(n.slug) ?? 0, n.maxLevel);
        return l > n.selfLevel ? { ...n, selfLevel: l, guestLevel: l } : n;
      }),
    };
  }, [serverTree, viewer.signedIn, guest.ticks]);

  const slug = tree.category.slug;
  const { places, height, trails, boxes } = useMemo(() => {
    const hint = new Map((region?.skills ?? []).map((s) => [s.slug, s]));
    // Mỗi chặng (depth) là một hàng; chặng có hơn 3 địa điểm thì tách thành nhiều hàng 3 để tên không đè nhau ở 360px.
    // Trong một hàng, địa điểm so le lên xuống (theo thứ tự ngang) cho đường mòn bớt giống sơ đồ.
    const byDepth = new Map<number, { slug: string; x: number }[]>();
    tree.nodes.forEach((n, i) => {
      const h = hint.get(n.slug);
      const d = h?.depth ?? 999;
      byDepth.set(d, [...(byDepth.get(d) ?? []), { slug: n.slug, x: h?.x ?? (i % 3) / 3 }]);
    });
    const spot = new Map<string, { row: number; fx: number; i: number }>();
    let rows = 0;
    for (const d of [...byDepth.keys()].sort((a, b) => a - b)) {
      const line = byDepth.get(d)!.sort((a, b) => a.x - b.x || a.slug.localeCompare(b.slug));
      for (let start = 0; start < line.length; start += 3) {
        const chunk = line.slice(start, start + 3);
        const even = line.length > 3;
        chunk.forEach((h, i) => {
          const jitter = (seededUnit(`${h.slug}:dx`) - 0.5) * 0.08;
          const shift = even && chunk.length < 3 ? 0.08 * (rows % 2 ? 1 : -1) : 0;
          spot.set(h.slug, { row: rows, fx: even ? (i + 0.5) / chunk.length + jitter + shift : h.x, i });
        });
        rows += 1;
      }
    }
    rows = Math.max(1, rows);
    const height = PAD_TOP + rows * ROW_H + PAD_BOTTOM - 60;
    const places: Place[] = tree.nodes.map((node) => {
      const sp = spot.get(node.slug)!;
      const stagger = (sp.i % 2) * 44 + (seededUnit(`${node.slug}:dy`) - 0.5) * 10;
      return { node, x: SIDE + sp.fx * (W - SIDE * 2), y: PAD_TOP + sp.row * ROW_H + PATCH / 2 + stagger };
    });
    const at = new Map(places.map((p) => [p.node.slug, p]));
    const boxes = new Map(places.map((p) => [p.node.slug, boxOf(p)]));
    const trails = (region?.trails ?? []).flatMap((t) => {
      const a = at.get(t.from);
      const b = at.get(t.to);
      return a && b ? [{ a, b, requiredLevel: t.requiredLevel, d: routeTrail(a, b, boxes) }] : [];
    });
    return { places, height, trails, boxes };
  }, [tree, region]);

  const [selectedId, setSelectedId] = useState(() => defaultSelection(places));
  const selected = tree.nodes.find((n) => n.skillId === selectedId);
  const [hereId] = useState(() => defaultSelection(places));
  const here = places.find((p) => p.node.skillId === hereId);
  const line = REGION_LINE[slug] ?? "var(--color-border-strong)";

  return (
    <div className="mx-auto flex min-h-dvh max-w-[560px] flex-col">
      {/* Chú giải cho trình đọc màn hình; bản có hình nằm sau nút ⓘ. */}
      <ul className="sr-only" aria-label="Chú giải">
        <li>Đã xác nhận</li>
        <li>Tự đánh dấu</li>
        <li>Chưa mở</li>
      </ul>

      <header className="flex items-center gap-1 px-3 pt-3">
        {viewer.signedIn ? (
          <IconLink href="/profile" label="Quay lại hồ sơ" icon={ArrowLeft} />
        ) : (
          <IconLink href="/discover" label="Quay lại khám phá" icon={ArrowLeft} />
        )}
        <div className="flex min-w-0 flex-1 flex-col pl-1">
          <h1 className="-my-0.5 truncate py-0.5 font-label text-title font-extrabold" style={{ color: line }}>
            {tree.category.name}
          </h1>
          <p className="tabular inline-flex items-center gap-1 text-meta text-muted">
            <MapPin size={13} aria-hidden />
            {tree.unlockedCount}/{tree.totalCount}
            <span className="sr-only"> đã mở</span>
          </p>
        </div>
        <InfoSheet title="Cách đọc bản đồ" label="Cách đọc bản đồ">
          <LegendBody />
        </InfoSheet>
      </header>

      {regions.length > 1 ? (
        <nav aria-label="Các vùng" className="flex gap-2 px-5 pb-3 pt-2">
          {regions.map((r) => {
            const Icon = categoryIcon(r.slug);
            const on = r.slug === slug;
            return (
              <Link
                key={r.slug}
                href={`/skills/tree/${r.slug}`}
                aria-label={r.name}
                aria-current={on ? "page" : undefined}
                title={r.name}
                className={`pressable flex h-11 flex-1 items-center justify-center rounded-ctl border ${REGION_BG[r.slug] ?? "bg-surface-2"} ${
                  on ? "border-2" : "border-transparent opacity-80"
                }`}
                style={{ color: REGION_LINE[r.slug], borderColor: on ? REGION_LINE[r.slug] : undefined }}
              >
                <Icon size={20} strokeWidth={on ? 2.4 : 2} aria-hidden />
              </Link>
            );
          })}
        </nav>
      ) : null}

      <div className="px-3 pb-[330px]">
        <div
          className={`relative overflow-hidden rounded-hero border border-border ${REGION_BG[slug] ?? "bg-surface-2"}`}
          style={{ aspectRatio: `${W} / ${height}` }}
        >
          <svg viewBox={`0 0 ${W} ${height}`} className="absolute inset-0 h-full w-full" aria-hidden style={{ color: line }} stroke="currentColor">
            <Terrain slug={slug} width={W} height={height} avoid={places} />
            {trails.map(({ a, b, requiredLevel, d }) => {
              const key = `${a.node.slug}-${b.node.slug}`;
              if (a.node.level >= requiredLevel) return <path key={key} d={d} className="stroke-stitch" style={{ color: "var(--color-text)" }} />;
              if (a.node.selfLevel >= requiredLevel) return <path key={key} d={d} className="stroke-chalk" strokeWidth={2} />;
              return <path key={key} d={d} fill="none" strokeWidth={3} strokeDasharray="1 7" strokeLinecap="round" opacity={0.75} />;
            })}
          </svg>

          {places.map((p) => (
            <PlaceButton
              key={p.node.skillId}
              place={p}
              height={height}
              categorySlug={slug}
              selected={p.node.skillId === selectedId}
              onSelect={() => setSelectedId(p.node.skillId)}
            />
          ))}

          {companion && here
            ? (() => {
                const SIZE = 46;
                const at = companionSpot(here, boxes, height, SIZE);
                return (
                  <div
                    className="map-here pointer-events-none absolute"
                    style={{ left: `${(at.x / W) * 100}%`, top: `${(at.y / height) * 100}%`, width: `${(SIZE / W) * 100}%` }}
                  >
                    <Companion {...companion} mood={companion.mood ?? "idle"} size={SIZE} ground={false} label={companionLabel(companion)} className="h-auto w-full" />
                  </div>
                );
              })()
            : null}
        </div>
      </div>

      {selected ? <NodeSheet node={selected} /> : null}
    </div>
  );
}

/** Năm viên đá bước: khâu mật ong = đã xác nhận, vòng phấn = tự đánh dấu, chấm mờ = chưa tới. */
function Stones({ node }: { node: Node }) {
  const n = node.maxLevel;
  const w = 15;
  return (
    <svg aria-hidden viewBox={`0 0 ${n * w} 16`} width={n * w} height={16} className="overflow-visible">
      {Array.from({ length: n }, (_, i) => {
        const cx = i * w + w / 2;
        // cung nhẹ: đá ở giữa thấp hơn hai đầu
        const cy = 6 + Math.sin(((i + 0.5) / n) * Math.PI) * 4;
        if (i < node.level) {
          return (
            <g key={i}>
              <circle cx={cx} cy={cy + 1} r={5} fill="var(--color-honey-edge)" />
              <circle cx={cx} cy={cy} r={5} fill="var(--color-honey)" />
              <circle cx={cx} cy={cy} r={3} fill="none" stroke="var(--color-on-honey)" strokeWidth={1} strokeDasharray="1.6 1.6" opacity={0.7} />
            </g>
          );
        }
        if (i < node.selfLevel) {
          return <circle key={i} cx={cx} cy={cy} r={4.4} fill="none" stroke="var(--color-chalk)" strokeWidth={1.6} strokeDasharray="5 2 2.5 2" strokeLinecap="round" />;
        }
        return <circle key={i} cx={cx} cy={cy} r={2.2} fill="currentColor" opacity={0.45} />;
      })}
    </svg>
  );
}

function PlaceButton({
  place: { node, x, y },
  height,
  categorySlug,
  selected,
  onSelect,
}: {
  place: Place;
  height: number;
  categorySlug: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const locked = node.state === "locked";
  const done = node.selfLevel >= node.maxLevel;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className="group absolute flex w-[96px] -translate-x-1/2 flex-col items-center gap-1 rounded-btn"
      style={{ left: `${(x / W) * 100}%`, top: `${((y - PATCH / 2) / height) * 100}%`, color: REGION_LINE[categorySlug] }}
    >
      <span
        className={`relative flex items-center justify-center rounded-full ${
          selected ? "bg-surface outline-2 outline-offset-2 outline-dashed outline-accent" : locked ? "" : "bg-surface/70"
        }`}
        style={{ width: PATCH, height: PATCH }}
      >
        {locked ? (
          <LevelPatch categorySlug={categorySlug} rarity={node.rarity} state="locked" size={PATCH - 8} label={`${node.name}, chưa mở`} />
        ) : (
          <LevelPatch
            categorySlug={categorySlug}
            rarity={node.rarity}
            state={node.level > 0 ? "earned" : "practicing"}
            icon={skillIcon(node.slug, categorySlug)}
            size={PATCH - 6}
            label={`${node.name}, ${done ? "đã xong" : `xong ${node.selfLevel}/${node.maxLevel} mốc`}`}
          />
        )}
        {done ? (
          <svg aria-hidden viewBox="0 0 20 24" width={18} height={22} className="absolute -right-1.5 -top-3" fill="none" stroke="var(--color-text)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 23 V3" />
            <path d="M4 4 q6 -3 12 1 q-6 3 -12 7 z" fill="var(--color-teal)" />
          </svg>
        ) : null}
        {node.pendingProof ? (
          <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-surface-3 text-muted">
            <Hourglass size={12} aria-label="Đang chờ duyệt" />
          </span>
        ) : null}
      </span>
      {locked ? null : (
        <span className={`rounded-full px-1 ${REGION_BG[categorySlug] ?? "bg-surface-2"}`}>
          <Stones node={node} />
        </span>
      )}
      <span
        className={`line-clamp-2 rounded-tag px-1 text-center text-meta font-semibold leading-tight ${REGION_BG[categorySlug] ?? "bg-surface-2"} ${locked ? "text-muted" : "text-text"} ${
          selected ? "underline decoration-accent decoration-2 underline-offset-4" : ""
        }`}
      >
        {node.name}
      </span>
    </button>
  );
}

/** Chú giải bằng hình: ba kiểu nét, mỗi kiểu một dòng. */
function LegendBody() {
  return (
    <ul className="flex flex-col gap-3 pt-1 text-body text-text">
      <li className="flex items-center gap-3">
        <svg aria-hidden viewBox="0 0 56 20" width={56} height={20} className="shrink-0 text-text">
          <path d="M3 13 q12 -8 25 0 t25 -2" className="stroke-stitch" />
        </svg>
        Đã xác nhận
      </li>
      <li className="flex items-center gap-3">
        <svg aria-hidden viewBox="0 0 56 20" width={56} height={20} className="shrink-0">
          <path d="M3 13 q12 -8 25 0 t25 -2" className="stroke-chalk" strokeWidth={2} />
        </svg>
        <span className="font-hand text-lead">Tự đánh dấu</span>
      </li>
      <li className="flex items-center gap-3">
        <svg aria-hidden viewBox="0 0 56 20" width={56} height={20} className="shrink-0 text-muted">
          <path d="M3 13 q12 -8 25 0 t25 -2" fill="none" stroke="currentColor" strokeWidth={3} strokeDasharray="1 7" strokeLinecap="round" />
        </svg>
        Chưa mở
      </li>
    </ul>
  );
}

function NodeSheet({ node }: { node: Node }) {
  const unmet = node.prerequisites.filter((p) => !p.met);
  const next = node.next;
  const flow = useMilestoneFlow();
  const { pending } = flow;
  const { viewer, under16 } = useGate();
  const done = node.selfLevel >= node.maxLevel;
  // Khách đã đánh dấu vài mốc trên máy: `next` từ máy chủ không còn đúng → chỉ hiện tiến độ, chi tiết ở trang kỹ năng.
  const guestLevel = node.guestLevel ?? 0;
  return (
    <section
      aria-label={`Kỹ năng ${node.name}`}
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[560px] rounded-t-hero border border-b-0 border-border bg-sheet px-5 shadow-[var(--shadow-float)] pb-[max(env(safe-area-inset-bottom),16px)] pt-3"
    >
      <Link href={`/skills/${node.slug}`} className="-mx-2 flex min-h-11 items-center gap-1 rounded-ctl px-2 hover:bg-surface-3">
        <h2 className="-my-0.5 min-w-0 flex-1 truncate py-0.5 font-display text-title font-extrabold">{node.name}</h2>
        <span className="sr-only">Chi tiết</span>
        <ChevronRight size={20} className="text-muted" aria-hidden />
      </Link>
      <MilestoneBar value={node.selfLevel} max={node.maxLevel} verified={node.verifiedCount} showCount showNext={node.state !== "locked" && !done} className="mt-1" />

      {node.state === "locked" ? (
        <ul className="mt-4 flex flex-col gap-2" aria-label="Điều kiện mở">
          {unmet.map((p) => (
            <li key={p.skillId} className="flex items-center gap-2.5 text-sm">
              <Lock size={16} className="shrink-0 text-muted" aria-hidden />
              <span>
                <b className="font-semibold">{p.name}</b>
                <span className="sr-only">: xong mốc </span>
                <Flag size={13} className="mx-1.5 inline -translate-y-px text-accent" aria-hidden />
                {milestoneName(p.requiredLevelTitle, p.requiredLevel)}
              </span>
            </li>
          ))}
        </ul>
      ) : guestLevel > 0 ? (
        <p className={`tabular mt-3 flex items-center gap-2 text-sm font-semibold ${done ? "text-teal" : "text-text"}`}>
          <Check size={18} strokeWidth={3} className={done ? "" : "text-muted"} aria-hidden />
          {done ? `Xong cả ${node.maxLevel} mốc` : `Xong ${guestLevel} mốc trên máy này`}
        </p>
      ) : next ? (
        <div className="mt-3 flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3 className="text-body font-bold">
              <Flag size={15} className="mr-1 inline -translate-y-px text-accent" aria-hidden />
              <span className="sr-only">Mốc tiếp: </span>
              {milestoneName(next.title, next.level)}
            </h3>
            {next.task ? (
              <p className="flex items-start gap-2 text-sm leading-snug text-muted">
                <Video size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                <span className="line-clamp-2">{next.task}</span>
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-teal">
          <Check size={18} aria-hidden />
          Xong cả {node.maxLevel} mốc
        </p>
      )}

      {!viewer.signedIn ? (
        // Khách: đánh dấu mốc ở trang kỹ năng (nơi thấy đủ 5 mốc và tiến độ lưu tạm).
        <ButtonLink href={`/skills/${node.slug}`} className="mt-3 w-full">
          {guestLevel > 0 ? "Tiếp tục" : "Bắt đầu"}
        </ButtonLink>
      ) : node.state !== "locked" && next ? (
        <div className="mt-3 flex gap-2.5">
          <Button
            className="flex-1"
            disabled={pending}
            onClick={() =>
              flow.askCheck({
                skillLevelId: next.skillLevelId,
                level: next.level,
                name: milestoneName(next.title, next.level),
                task: next.task,
                slug: node.slug,
              })
            }
          >
            <Check size={18} strokeWidth={3} className={flow.celebrate === next.level ? "tick-pop" : ""} aria-hidden />
            Xong rồi
          </Button>
          {under16 ? null : node.pendingProof ? (
            <ButtonLink href={`/proofs/${node.pendingProof.proofId}`} variant="secondary">
              <Hourglass size={16} aria-hidden />
              Chờ duyệt
            </ButtonLink>
          ) : (
            <ButtonLink href={`/proof/new?skill=${node.slug}`} variant="secondary">
              <Video size={17} aria-hidden />
              Nhờ xác nhận
            </ButtonLink>
          )}
        </div>
      ) : null}
      {flow.sheet}
    </section>
  );
}
