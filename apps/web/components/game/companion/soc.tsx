import { Arms, BELLY, Blush, Eyes, Feet, FUR, INK, Mouth, SHADE, Tube, type SpeciesArt } from "./kit";

/** Sóc: tai nhọn, mõm sáng, răng thỏ, đuôi bông cong sau lưng. Lớn lên: đuôi bông to dần rồi cuộn ngọn, tai có chỏm lông. */
const TAIL_BIG = "M72 99 C102 102 108 70 94 56 C87 48 93 37 102 42";

export const soc: SpeciesArt = {
  key: "soc",
  tint: "#a8672f",
  head: { cx: 60, cy: 44, r: 31 },
  anchors: {
    crown: { x: 60, y: 28, w: 12 },
    brow: { x: 60, y: 34, w: 18 },
    neck: { x: 60, y: 69, w: 12 },
    chest: { x: 60, y: 82 },
    hip: { x: 75, y: 93 },
  },
  Back: ({ stage }) =>
    stage === 1 ? (
      <Tube d="M72 99 C86 99 92 90 88 80" w={9} />
    ) : stage <= 3 ? (
      <Tube d="M72 99 C98 101 104 76 93 62" w={13} />
    ) : (
      <>
        <Tube d={TAIL_BIG} w={16} />
        <path d={TAIL_BIG} fill="none" stroke={SHADE} strokeWidth={5} opacity={0.8} />
      </>
    ),
  Body: ({ mood }) => (
    <>
      <Feet dx={10} />
      <ellipse cx={60} cy={87} rx={17} ry={19} fill={FUR} />
      <ellipse cx={60} cy={90} rx={10} ry={13} fill={BELLY} stroke="none" />
      <Arms l={{ x: 45, y: 77 }} r={{ x: 75, y: 77 }} len={8} mood={mood} />
    </>
  ),
  Head: ({ stage, mood }) => (
    <>
      <path d="M41 37 L38 17 L55 29 Z" fill={FUR} />
      <path d="M79 37 L82 17 L65 29 Z" fill={FUR} />
      <path d="M43 31 L41.5 23 L48 28 Z M77 31 L78.5 23 L72 28 Z" fill={SHADE} stroke="none" />
      {stage >= 4 ? <path d="M38 17 l-2.5 -5 M38 17 l1.5 -5.5 M82 17 l2.5 -5 M82 17 l-1.5 -5.5" fill="none" strokeWidth={1.6} /> : null}
      <ellipse cx={60} cy={49} rx={25} ry={21} fill={FUR} />
      <ellipse cx={60} cy={57.5} rx={11} ry={7.5} fill={BELLY} stroke="none" />
      <ellipse cx={60} cy={52.5} rx={2.2} ry={1.6} fill={INK} stroke="none" />
      <Eyes l={{ x: 48, y: 46 }} r={{ x: 72, y: 46 }} size={3.6} mood={mood} />
      <Mouth x={60} y={56.5} w={3.5} mood={mood} />
      {stage >= 2 && mood !== "celebrating" ? (
        <rect x={58} y={59} width={4} height={3.4} rx={1} fill={BELLY} strokeWidth={1.4} />
      ) : null}
      <Blush l={{ x: 42, y: 55 }} r={{ x: 78, y: 55 }} />
    </>
  ),
};
