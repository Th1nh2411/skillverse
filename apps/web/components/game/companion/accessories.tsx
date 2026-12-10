import type { CompanionAccessory } from "@skillverse/validation";
import { Tube, type Anchors } from "./kit";

const INK = "var(--cmp-ink)";
const PAPER = "var(--cmp-paper)";
const POP = "var(--cmp-pop)";

type Placed = Anchors & { k: number; kHead: number };

/**
 * Phụ kiện vẽ đè theo điểm neo của loài (tọa độ viewBox thật của bậc hiện tại). Mỗi món: mực + giấy + một điểm teal.
 * Thứ tự lớp: `under` vẽ TRƯỚC đầu (khăn, la bàn, túi), `over` vẽ SAU đầu (băng trán, mũ).
 */
export function AccessoriesUnder({ a, has }: { a: Placed; has: (k: CompanionAccessory) => boolean }) {
  const w = a.neck.w / a.k;
  return (
    <>
      {has("tui_kim_chi") ? (
        <g transform={`translate(${a.hip.x} ${a.hip.y}) scale(${a.k})`} strokeWidth={1.8}>
          <path d="M3 -5 L9 -13" fill="none" stroke={INK} />
          <path d="M9 -13 q4 2 0.5 6" fill="none" stroke={POP} strokeWidth={1.5} />
          <path d="M-6 -3.5 h12 v6.5 q0 4.5 -4.5 4.5 h-3 q-4.5 0 -4.5 -4.5 z" fill={PAPER} />
          <path d="M-6 -3.5 q6 5.5 12 0" fill="none" />
          <path d="M-2 2.5 l4 3.6 M2 2.5 l-4 3.6" fill="none" stroke={POP} strokeWidth={1.6} />
        </g>
      ) : null}
      {has("la_ban") ? (
        <>
          <path
            d={`M${a.neck.x - a.neck.w * 0.8} ${a.neck.y} L${a.chest.x} ${a.chest.y - 5 * a.k} L${a.neck.x + a.neck.w * 0.8} ${a.neck.y}`}
            fill="none"
            strokeWidth={1.3}
          />
          <g transform={`translate(${a.chest.x} ${a.chest.y}) scale(${a.k})`} strokeWidth={1.8}>
            <circle cx={0} cy={-7} r={1.6} fill={PAPER} strokeWidth={1.4} />
            <circle r={6.4} fill={PAPER} />
            <path d="M0 -4.2 L2 0 L-2 0 Z" fill={POP} stroke="none" />
            <path d="M0 4.2 L2 0 L-2 0 Z" fill={INK} stroke="none" />
          </g>
        </>
      ) : null}
      {has("khan_sang_lap") ? (
        <g transform={`translate(${a.neck.x} ${a.neck.y}) scale(${a.k})`}>
          <path d={`M${-w * 0.5} 3 l-2.5 12 l6.5 1.2 l1.5 -12 z`} fill={POP} />
          <path d={`M${-w * 0.5 - 1.7} 11 l6.3 1.2`} fill="none" stroke={PAPER} strokeWidth={1.5} />
          <Tube d={`M${-w} -1 Q0 6.5 ${w} -1`} w={5.5} fill={POP} />
          <path d={`M${-w * 0.25} 2.6 l1 0.2 M${w * 0.35} 2.2 l1 -0.3`} fill="none" stroke={PAPER} strokeWidth={5} strokeLinecap="butt" />
        </g>
      ) : null}
    </>
  );
}

export function AccessoriesOver({ a, has }: { a: Placed; has: (k: CompanionAccessory) => boolean }) {
  const bw = a.brow.w / a.kHead;
  const arc = a.brow.arc ?? -4.5;
  return (
    <>
      {has("bang_tran") ? (
        <g transform={`translate(${a.brow.x} ${a.brow.y}) scale(${a.kHead})`}>
          <Tube d={`M${bw} 0.5 l6.5 -4 M${bw} 0.5 l7 3.5`} w={2.6} fill={POP} sw={1.6} />
          <Tube d={`M${-bw} 1 Q0 ${arc} ${bw} 1`} w={4.4} fill={POP} />
          <circle cx={bw} cy={0.8} r={2.6} fill={POP} strokeWidth={1.6} />
        </g>
      ) : null}
      {has("mu_ao_thuat") ? (
        <g transform={`translate(${a.crown.x} ${a.crown.y}) scale(${a.kHead}) rotate(-9)`}>
          <path d="M-8.5 1 L-9.5 -15 Q0 -18.5 9.5 -15 L8.5 1 Z" fill={POP} />
          <path d="M-9 -5.5 Q0 -2.6 9 -5.5" fill="none" stroke={PAPER} strokeWidth={3} strokeLinecap="butt" />
          <ellipse cx={0} cy={1.5} rx={14} ry={3.6} fill={POP} />
        </g>
      ) : null}
    </>
  );
}
