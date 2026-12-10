import { Arms, BELLY, Blush, Eyes, Feet, FUR, INK, Mouth, SHADE, Tube, type SpeciesArt } from "./kit";

/** Tắc kè: đầu bè, mắt lồi hai bên có con ngươi dọc, đuôi dài cuộn. Lớn lên: đuôi dài ra, có đốm, khoang đuôi, mào. */
const TAIL = "M72 98 C96 104 108 88 99 75 C94 68 85 72 89 80";

export const tacKe: SpeciesArt = {
  key: "tac_ke",
  tint: "#c4573f",
  head: { cx: 60, cy: 47, r: 31 },
  anchors: {
    crown: { x: 60, y: 31, w: 13 },
    brow: { x: 60, y: 36, w: 19 },
    neck: { x: 60, y: 70, w: 12 },
    chest: { x: 60, y: 82 },
    hip: { x: 76, y: 93 },
  },
  Back: ({ stage }) =>
    stage === 1 ? (
      <Tube d="M72 98 q13 3 15 -7" w={6} />
    ) : (
      <>
        <Tube d={TAIL} w={7} />
        {stage >= 4 ? (
          <path d={TAIL} fill="none" stroke={SHADE} strokeWidth={7} strokeDasharray="3 8" strokeLinecap="butt" />
        ) : null}
      </>
    ),
  Body: ({ mood }) => (
    <>
      <Feet dx={11} />
      <ellipse cx={60} cy={87} rx={18} ry={19} fill={FUR} />
      <ellipse cx={60} cy={90} rx={11} ry={13} fill={BELLY} stroke="none" />
      <Arms l={{ x: 44, y: 77 }} r={{ x: 76, y: 77 }} mood={mood} />
    </>
  ),
  Head: ({ stage, mood }) => (
    <>
      {stage === 5 ? <path d="M51 32 q2 -8 4.5 -1 q2 -9 4.5 -1 q2.5 -9 4.5 0 q2 -7 4.5 1 z" fill={SHADE} /> : null}
      <circle cx={38} cy={44} r={10} fill={FUR} />
      <circle cx={82} cy={44} r={10} fill={FUR} />
      <ellipse cx={60} cy={50} rx={27} ry={20} fill={FUR} />
      {stage >= 3 ? (
        <g fill={SHADE} stroke="none">
          <circle cx={52} cy={37} r={2.3} />
          <circle cx={60} cy={34.5} r={2.7} />
          <circle cx={68} cy={37} r={2.3} />
        </g>
      ) : null}
      <Eyes l={{ x: 39, y: 44 }} r={{ x: 81, y: 44 }} white={6.5} size={3.8} pupil="slit" mood={mood} />
      <g fill={INK} stroke="none">
        <circle cx={57.4} cy={51} r={0.9} />
        <circle cx={62.6} cy={51} r={0.9} />
      </g>
      <Mouth x={60} y={57} w={7} mood={mood} />
      <Blush l={{ x: 46, y: 58 }} r={{ x: 74, y: 58 }} />
    </>
  ),
};
