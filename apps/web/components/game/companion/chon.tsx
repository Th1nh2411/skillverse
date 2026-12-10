import { Arms, BELLY, Blush, Eyes, Feet, FUR, INK, Mouth, SHADE, Tube, type SpeciesArt } from "./kit";

/** Chồn: thân dài, tai tròn, mõm sáng, mặt nạ sẫm quanh mắt, đuôi dài có khoang. Lớn lên: mặt nạ, khoang đuôi, sọc trán, ria. */
const TAIL = "M70 100 C94 106 108 92 101 77 C98 70 102 64 107 65";

export const chon: SpeciesArt = {
  key: "chon",
  tint: "#7a6a58",
  head: { cx: 60, cy: 41, r: 29 },
  anchors: {
    crown: { x: 60, y: 25, w: 12 },
    brow: { x: 60, y: 31, w: 17 },
    neck: { x: 60, y: 63, w: 11 },
    chest: { x: 60, y: 77 },
    hip: { x: 73, y: 93 },
  },
  Back: ({ stage }) =>
    stage === 1 ? (
      <Tube d="M70 100 q14 2 16 -8" w={6} />
    ) : (
      <>
        <Tube d={TAIL} w={8} />
        {stage >= 3 ? (
          <path d={TAIL} fill="none" stroke={SHADE} strokeWidth={8} strokeDasharray="4 7" strokeLinecap="butt" />
        ) : null}
      </>
    ),
  Body: ({ mood }) => (
    <>
      <Feet dx={9} rx={6.5} />
      <ellipse cx={60} cy={84} rx={15} ry={23} fill={FUR} />
      <ellipse cx={60} cy={88} rx={8.5} ry={16} fill={BELLY} stroke="none" />
      <Arms l={{ x: 47, y: 71 }} r={{ x: 73, y: 71 }} len={8} w={4.2} mood={mood} />
    </>
  ),
  Head: ({ stage, mood }) => (
    <>
      <circle cx={43} cy={29} r={7.5} fill={FUR} />
      <circle cx={77} cy={29} r={7.5} fill={FUR} />
      <circle cx={43} cy={29.5} r={3.4} fill={SHADE} stroke="none" />
      <circle cx={77} cy={29.5} r={3.4} fill={SHADE} stroke="none" />
      <ellipse cx={60} cy={44} rx={24} ry={19} fill={FUR} />
      {stage >= 4 ? <path d="M60 27 v7" fill="none" stroke={SHADE} strokeWidth={3.4} /> : null}
      {stage >= 2 ? (
        <path d="M38 42 Q60 32 82 42 Q82 49.5 71.5 49.5 Q60 43 48.5 49.5 Q38 49.5 38 42 Z" fill={SHADE} stroke="none" />
      ) : null}
      <ellipse cx={60} cy={53} rx={10} ry={7} fill={BELLY} stroke="none" />
      <path d="M57.6 49 h4.8 l-2.4 3 z" fill={INK} strokeWidth={1.2} />
      <Eyes l={{ x: 49, y: 43 }} r={{ x: 71, y: 43 }} size={3.3} mood={mood} />
      <Mouth x={60} y={54} w={3.5} mood={mood} />
      {stage === 5 ? (
        <path d="M47 54 l-8 -1.5 M47 57 l-7 1.5 M73 54 l8 -1.5 M73 57 l7 1.5" fill="none" strokeWidth={1.3} />
      ) : null}
      <Blush l={{ x: 43, y: 53.5 }} r={{ x: 77, y: 53.5 }} rx={3} />
    </>
  ),
};
