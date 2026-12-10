import type { ReactNode } from "react";
import type { CompanionMood, CompanionSpecies } from "@skillverse/validation";

/**
 * Ngữ pháp hình chung của bạn đồng hành. MỌI loài vẽ trong cùng một khung:
 *   viewBox 0 0 120 120, mặt đất y = 108, trục giữa x = 60, nhân vật nhìn thẳng.
 * Mỗi loài chỉ vẽ MỘT lần ở cỡ trưởng thành (bậc 5); bậc 1–4 suy ra bằng hai phép co:
 *   - cả hình co quanh điểm chạm đất (60, 108) theo FIGURE_SCALE,
 *   - riêng đầu phóng quanh điểm cổ theo HEAD_SCALE (con non đầu to),
 * cộng với các chi tiết bật dần theo `stage` trong file của từng loài (đuôi, đốm, mào…).
 * Hợp đồng thay tranh: xem README.md cùng thư mục.
 */
export const VIEW = 120;
export const GROUND = 108;
export const CX = 60;

export type Stage = 1 | 2 | 3 | 4 | 5;
export const FIGURE_SCALE: Record<Stage, number> = { 1: 0.6, 2: 0.7, 3: 0.8, 4: 0.9, 5: 1 };
export const HEAD_SCALE: Record<Stage, number> = { 1: 1.3, 2: 1.2, 3: 1.12, 4: 1.05, 5: 1 };

export const clampStage = (n: number): Stage => Math.min(5, Math.max(1, Math.round(n) || 1)) as Stage;

export type Pt = { x: number; y: number };
/** Điểm neo phụ kiện, tọa độ ở cỡ trưởng thành. `w` = nửa bề ngang tại đó. */
export type Anchors = {
  /** Đỉnh đầu: mũ đội ở đây (không gian đầu). */
  crown: Pt & { w: number };
  /** Trán: băng trán (không gian đầu). */
  brow: Pt & { w: number; /** Độ cong của băng: âm = vồng lên theo đỉnh đầu (mặc định −4.5), dương = võng xuống. */ arc?: number };
  /** Cổ: khăn; cũng là tâm phóng của đầu. */
  neck: Pt & { w: number };
  /** Ngực: la bàn đeo cổ. */
  chest: Pt;
  /** Hông bên phải: túi kim chỉ. */
  hip: Pt;
};

export type ArtProps = { stage: Stage; mood: CompanionMood };

export type SpeciesArt = {
  key: CompanionSpecies;
  /** Một màu duy nhất của loài (token CSS). Thân = pha nhạt với giấy, mảng đậm = pha đậm hơn. */
  tint: string;
  /** Khung đầu ở cỡ trưởng thành, để cắt ảnh chân dung nhỏ. */
  head: { cx: number; cy: number; r: number };
  anchors: Anchors;
  /** Lớp sau thân (đuôi, mai). Không gian thân. */
  Back?: (p: ArtProps) => ReactNode;
  /** Thân, tay, chân. Không gian thân. */
  Body: (p: ArtProps) => ReactNode;
  /** Đầu và mặt. Không gian đầu. */
  Head: (p: ArtProps) => ReactNode;
  /**
   * Thay tranh vẽ tay / ảnh AI: trả URL ảnh vuông (khung 120×120, mặt đất ở y = 108) cho từng bậc + tâm trạng.
   * Có `raster` thì Back / Body / Head không được dùng; phụ kiện vẫn đặt theo `anchors` (hoặc `rasterAnchors`).
   */
  raster?: (stage: Stage, mood: CompanionMood) => string | null;
  /** Điểm neo theo từng bậc cho ảnh raster, tọa độ viewBox thật (đã co). Bỏ trống = suy ra từ `anchors`. */
  rasterAnchors?: Partial<Record<Stage, Anchors>>;
};

/** Phép co của cả hình và của đầu, dạng thuộc tính transform của SVG. */
export function figureTransform(stage: Stage): string {
  const k = FIGURE_SCALE[stage];
  return `translate(${CX} ${GROUND}) scale(${k}) translate(${-CX} ${-GROUND})`;
}
export function headTransform(stage: Stage, neck: Pt): string {
  const h = HEAD_SCALE[stage];
  return `translate(${neck.x} ${neck.y}) scale(${h}) translate(${-neck.x} ${-neck.y})`;
}

/** Điểm ở cỡ trưởng thành → tọa độ viewBox thật của bậc `stage`. */
export function place(stage: Stage, p: Pt, neck: Pt, inHead: boolean): Pt {
  const k = FIGURE_SCALE[stage];
  const h = inHead ? HEAD_SCALE[stage] : 1;
  const hx = neck.x + (p.x - neck.x) * h;
  const hy = neck.y + (p.y - neck.y) * h;
  return { x: CX + (hx - CX) * k, y: GROUND + (hy - GROUND) * k };
}

export function stageAnchors(art: SpeciesArt, stage: Stage): Anchors & { k: number; kHead: number } {
  const k = FIGURE_SCALE[stage];
  const kHead = k * HEAD_SCALE[stage];
  const fixed = art.rasterAnchors?.[stage];
  if (fixed) return { ...fixed, k, kHead };
  const a = art.anchors;
  return {
    crown: { ...place(stage, a.crown, a.neck, true), w: a.crown.w * kHead },
    brow: { ...place(stage, a.brow, a.neck, true), w: a.brow.w * kHead, arc: a.brow.arc },
    neck: { ...place(stage, a.neck, a.neck, false), w: a.neck.w * k },
    chest: place(stage, a.chest, a.neck, false),
    hip: place(stage, a.hip, a.neck, false),
    k,
    kHead,
  };
}

// ---------------------------------------------------------------------------
// Màu: mực (currentColor) + giấy + MỘT màu của loài
// ---------------------------------------------------------------------------
export const INK = "currentColor";
export const FUR = "var(--cmp-fur)";
export const SHADE = "var(--cmp-shade)";
export const BELLY = "var(--cmp-belly)";
export const POP = "var(--color-teal)";

/**
 * Nét mực vẽ tay: làm đường nét gợn và dày mỏng không đều một chút (feTurbulence + feDisplacementMap), không cần vẽ lại.
 * Đặt trong <defs> của từng SVG; nhóm cần "phác tay" dùng `filter="url(#id)"`. Hình tĩnh mới nên dùng: bộ lọc tính lại
 * mỗi khi nội dung bên trong đổi.
 */
export function InkFilter({ id, seed = 3, amount = 1.7 }: { id: string; seed?: number; amount?: number }) {
  return (
    <filter id={id} x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves={2} seed={seed} result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale={amount} xChannelSelector="R" yChannelSelector="G" />
    </filter>
  );
}

// ---------------------------------------------------------------------------
// Bộ phận dùng chung
// ---------------------------------------------------------------------------

/** Ống có viền (đuôi, khăn): vẽ nét mực dày rồi nét màu mỏng hơn đè lên. */
export function Tube({ d, w, fill = FUR, sw = 2 }: { d: string; w: number; fill?: string; sw?: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={INK} strokeWidth={w + sw * 2} />
      <path d={d} fill="none" stroke={fill} strokeWidth={w} />
    </>
  );
}

type EyesProps = {
  l: Pt;
  r: Pt;
  /** Bán kính con ngươi. */
  size?: number;
  mood: CompanionMood;
  /** Bán kính tròng trắng (ếch, tắc kè, cú); 0 = không vẽ. */
  white?: number;
  pupil?: "round" | "slit";
};

/**
 * Mắt theo tâm trạng: idle = mở, có đốm sáng (chớp nhẹ); celebrating = cong lên cười; resting = nhắm, cong xuống.
 * Không có kiểu mắt buồn.
 */
export function Eyes({ l, r, size = 3.4, mood, white = 0, pupil = "round" }: EyesProps) {
  const whites =
    white > 0
      ? [l, r].map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={white} fill={BELLY} stroke={INK} />)
      : null;
  if (mood === "celebrating") {
    const s = Math.max(size, white * 0.62) * 1.15;
    return (
      <>
        {whites}
        {[l, r].map((p, i) => (
          <path key={i} d={`M${p.x - s} ${p.y + s * 0.45} q${s} ${-s * 1.5} ${s * 2} 0`} fill="none" strokeWidth={2.4} />
        ))}
      </>
    );
  }
  if (mood === "resting") {
    const s = Math.max(size, white * 0.62) * 1.1;
    return (
      <>
        {whites}
        {[l, r].map((p, i) => (
          <path key={i} d={`M${p.x - s} ${p.y - s * 0.1} q${s} ${s * 1.2} ${s * 2} 0`} fill="none" strokeWidth={2.2} />
        ))}
      </>
    );
  }
  return (
    <>
      {whites}
      <g className="cmp-blink">
        {[l, r].map((p, i) => (
          <g key={i}>
            <ellipse
              cx={p.x}
              cy={p.y}
              rx={pupil === "slit" ? size * 0.62 : size}
              ry={size * 1.18}
              fill={INK}
              stroke="none"
            />
            <circle cx={p.x + size * 0.3} cy={p.y - size * 0.45} r={size * 0.32} fill={BELLY} stroke="none" />
          </g>
        ))}
      </g>
    </>
  );
}

/** Miệng: idle / resting = cười mỉm; celebrating = cười há. `w` = nửa bề ngang. */
export function Mouth({ x, y, w = 4, mood }: { x: number; y: number; w?: number; mood: CompanionMood }) {
  if (mood === "celebrating") {
    return <path d={`M${x - w} ${y - 0.5} q${w} ${w * 1.9} ${w * 2} 0 z`} fill={INK} strokeWidth={1.6} />;
  }
  const dip = mood === "resting" ? w * 0.5 : w * 0.8;
  return <path d={`M${x - w} ${y} q${w} ${dip} ${w * 2} 0`} fill="none" />;
}

/** Má hồng bằng màu của loài. */
export function Blush({ l, r, rx = 3.6 }: { l: Pt; r: Pt; rx?: number }) {
  return (
    <>
      {[l, r].map((p, i) => (
        <ellipse key={i} cx={p.x} cy={p.y} rx={rx} ry={rx * 0.6} fill={SHADE} stroke="none" opacity={0.75} />
      ))}
    </>
  );
}

/**
 * Hai tay: buông khi idle / resting, giơ lên khi celebrating. `l`, `r` = vai.
 */
export function Arms({
  l,
  r,
  len = 9,
  w = 4.6,
  mood,
  fill = FUR,
}: {
  l: Pt;
  r: Pt;
  len?: number;
  w?: number;
  mood: CompanionMood;
  fill?: string;
}) {
  const a = mood === "celebrating" ? 148 : mood === "resting" ? 8 : 22;
  return (
    <>
      <ellipse cx={l.x} cy={l.y + len} rx={w} ry={len} fill={fill} transform={`rotate(${a} ${l.x} ${l.y})`} />
      <ellipse cx={r.x} cy={r.y + len} rx={w} ry={len} fill={fill} transform={`rotate(${-a} ${r.x} ${r.y})`} />
    </>
  );
}

/** Hai bàn chân đặt trên mặt đất. */
export function Feet({ dx = 10, rx = 7, ry = 4, fill = FUR }: { dx?: number; rx?: number; ry?: number; fill?: string }) {
  return (
    <>
      <ellipse cx={CX - dx} cy={GROUND - ry + 1} rx={rx} ry={ry} fill={fill} />
      <ellipse cx={CX + dx} cy={GROUND - ry + 1} rx={rx} ry={ry} fill={fill} />
    </>
  );
}
