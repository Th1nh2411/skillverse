import {
  COMPANION_SPECIES,
  COMPANION_SPECIES_NAMES,
  type CompanionAccessory,
  type CompanionMood,
  type CompanionSpecies,
} from "@skillverse/validation";
import { AccessoriesOver, AccessoriesUnder } from "./accessories";
import { useId } from "react";
import { clampStage, figureTransform, FIGURE_SCALE, HEAD_SCALE, headTransform, InkFilter, place, stageAnchors, VIEW } from "./kit";
import { SPECIES_ART } from "./registry";
import "../game.css";

export type CompanionLike = {
  species: CompanionSpecies;
  stage: number;
  mood?: CompanionMood;
  accessories?: readonly CompanionAccessory[];
  name?: string | null;
};

const STAGE_NAMES = ["mới nở", "bé", "đang lớn", "trưởng thành", "lão luyện"];

/** Tên truy cập: "Lửa Nhỏ, tắc kè đang lớn". */
export function companionLabel(c: CompanionLike): string {
  const species = COMPANION_SPECIES_NAMES[c.species];
  const stage = STAGE_NAMES[clampStage(c.stage) - 1];
  return c.name ? `${c.name}, ${species.toLowerCase()} ${stage}` : `${species} ${stage}`;
}

function tintVars(tint: string) {
  return {
    "--cmp-fur": `color-mix(in srgb, ${tint} 36%, var(--cmp-paper))`,
    "--cmp-shade": `color-mix(in srgb, ${tint} 76%, var(--cmp-paper))`,
    "--cmp-belly": "var(--cmp-paper)",
  } as React.CSSProperties;
}

type Props = CompanionLike & {
  /** Cạnh hiển thị (px). Dưới 32px dùng <CompanionAvatar>. */
  size?: number;
  /** Bỏ trống = hình trang trí (aria-hidden); chữ bên cạnh mang nghĩa. */
  label?: string;
  className?: string;
  /** Tắt thở / chớp mắt / nhún (danh sách dài, ảnh tĩnh). */
  still?: boolean;
  /** Vẽ vạch đất dưới chân. */
  ground?: boolean;
};

/**
 * Bạn đồng hành: SVG nội tuyến, khung 120×120. Chỉ ba tâm trạng (ăn mừng, nghỉ, bình thường), không có tâm trạng buồn.
 * Tranh từng loài nằm ở file riêng trong thư mục này; phụ kiện vẽ đè theo điểm neo.
 */
export function Companion({
  species,
  stage: stageIn,
  mood = "idle",
  accessories = [],
  size = 120,
  label,
  className = "",
  still = false,
  ground = true,
}: Props) {
  const art = SPECIES_ART[species];
  const stage = clampStage(stageIn);
  const k = FIGURE_SCALE[stage];
  const kHead = k * HEAD_SCALE[stage];
  const a = stageAnchors(art, stage);
  const has = (key: CompanionAccessory) => accessories.includes(key);
  const raster = art.raster?.(stage, mood) ?? null;
  const hc = place(stage, { x: art.head.cx, y: art.head.cy }, art.anchors.neck, true);
  const hr = art.head.r * kHead;
  const a11y = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true as const };
  const inkId = `ink${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const ink = `url(#${inkId})`;

  return (
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      width={size}
      height={size}
      fill="none"
      stroke="var(--cmp-ink)"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={tintVars(art.tint)}
      className={`${still ? "" : "cmp-live"} cmp-${mood} shrink-0 overflow-visible text-[color:var(--cmp-ink)] ${className}`}
      {...a11y}
    >
      <defs>
        <InkFilter id={inkId} seed={COMPANION_SPECIES.indexOf(species) + 2} />
      </defs>
      {ground ? (
        <path d="M26 110.5 q17 -2.6 34 0 t34 0" stroke="var(--color-border-strong)" strokeWidth={1.6} opacity={0.8} />
      ) : null}
      {/* cmp-edge: mép nhãn dán màu giấy ở giao diện tối; cmp-figure: nhún khi ăn mừng; bộ lọc mực nằm ở lớp trong cùng. */}
      <g className="cmp-edge">
        <g className="cmp-figure">
          {raster ? (
            <image href={raster} x={0} y={0} width={VIEW} height={VIEW} />
          ) : (
            <g transform={figureTransform(stage)} strokeWidth={2.1 / k} filter={ink}>
              {art.Back ? art.Back({ stage, mood }) : null}
              {art.Body({ stage, mood })}
            </g>
          )}
          <g filter={raster ? undefined : ink}>
            <AccessoriesUnder a={a} has={has} />
          </g>
          {raster ? null : (
            <g transform={figureTransform(stage)} strokeWidth={2.1 / kHead}>
              <g transform={headTransform(stage, art.anchors.neck)}>
                <g filter={ink}>{art.Head({ stage, mood })}</g>
              </g>
            </g>
          )}
          <g filter={raster ? undefined : ink}>
            <AccessoriesOver a={a} has={has} />
          </g>
        </g>
      </g>
      {mood === "celebrating" ? (
        <g stroke="var(--color-teal)" strokeWidth={2}>
          <path className="cmp-spark" d={spark(hc.x - hr * 1.12, hc.y - hr * 0.55, 4.5)} />
          <path className="cmp-spark" d={spark(hc.x + hr * 1.18, hc.y - hr * 0.8, 3.6)} />
          <path className="cmp-spark" d={spark(hc.x + hr * 0.35, hc.y - hr * 1.35, 3)} />
        </g>
      ) : null}
      {mood === "resting" ? (
        <g stroke="var(--color-muted)" strokeWidth={1.8}>
          <path d={zed(hc.x + hr * 0.95, hc.y - hr * 0.95, 5)} />
          <path d={zed(hc.x + hr * 0.95 + 9, hc.y - hr * 0.95 - 10, 3.6)} />
        </g>
      ) : null}
    </svg>
  );
}

const spark = (x: number, y: number, s: number) => `M${x - s} ${y}h${2 * s}M${x} ${y - s}v${2 * s}`;
const zed = (x: number, y: number, s: number) => `M${x} ${y}h${s}l${-s} ${s * 1.15}h${s}`;

/**
 * Chân dung nhỏ (≥ 28px) cho danh sách: cắt quanh đầu, nền tròn màu của loài. Bậc lớn lên vẫn đọc được qua chi tiết đầu
 * (chỏm tai, đốm, mào) và có trong tên truy cập.
 */
export function CompanionAvatar({
  species,
  stage: stageIn,
  size = 32,
  label,
  className = "",
}: {
  species: CompanionSpecies;
  stage: number;
  size?: number;
  label?: string;
  className?: string;
}) {
  const art = SPECIES_ART[species];
  const stage = clampStage(stageIn);
  const k = FIGURE_SCALE[stage];
  const kHead = k * HEAD_SCALE[stage];
  const c = place(stage, { x: art.head.cx, y: art.head.cy }, art.anchors.neck, true);
  const r = art.head.r * kHead * 1.06;
  const raster = art.raster?.(stage, "idle") ?? null;
  const a11y = { role: "img" as const, "aria-label": label ?? companionLabel({ species, stage }) };
  // Nét đậm hơn khi thu nhỏ để vẫn đọc được ở 28–32px.
  const sw = Math.max(2, (2.4 * r) / size) ;
  return (
    <svg
      viewBox={`${c.x - r} ${c.y - r} ${2 * r} ${2 * r}`}
      width={size}
      height={size}
      fill="none"
      stroke="var(--cmp-ink)"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ ...tintVars(art.tint), background: `color-mix(in srgb, ${art.tint} 22%, var(--color-surface-2))` }}
      className={`shrink-0 rounded-full ${className}`}
      {...a11y}
    >
      {raster ? (
        <image href={raster} x={0} y={0} width={VIEW} height={VIEW} />
      ) : (
        <g className="cmp-edge">
          <g transform={figureTransform(stage)} strokeWidth={sw / k}>
            {art.Back ? art.Back({ stage, mood: "idle" }) : null}
            {art.Body({ stage, mood: "idle" })}
          </g>
          <g transform={figureTransform(stage)} strokeWidth={sw / kHead}>
            <g transform={headTransform(stage, art.anchors.neck)}>{art.Head({ stage, mood: "idle" })}</g>
          </g>
        </g>
      )}
    </svg>
  );
}
