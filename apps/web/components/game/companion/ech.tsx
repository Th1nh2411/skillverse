import { Arms, BELLY, Blush, Eyes, Feet, FUR, Mouth, SHADE, Tube, type SpeciesArt } from "./kit";

/** Ếch: đầu bè, hai mắt lồi trên đỉnh đầu, miệng rộng, chân sau to. Bậc 1 còn đuôi nòng nọc; lớn lên có đốm và vằn bụng. */
export const ech: SpeciesArt = {
  key: "ech",
  tint: "#5a9440",
  head: { cx: 60, cy: 46, r: 31 },
  anchors: {
    crown: { x: 60, y: 30, w: 9 },
    brow: { x: 60, y: 27.5, w: 24, arc: 2.5 },
    neck: { x: 60, y: 70, w: 14 },
    chest: { x: 60, y: 83 },
    hip: { x: 79, y: 92 },
  },
  Back: ({ stage }) => (stage === 1 ? <Tube d="M74 100 q13 3 15 -7" w={6} /> : null),
  Body: ({ stage, mood }) => (
    <>
      <ellipse cx={40} cy={98} rx={10} ry={8} fill={FUR} />
      <ellipse cx={80} cy={98} rx={10} ry={8} fill={FUR} />
      <Feet dx={17} rx={10} ry={3.6} />
      <ellipse cx={60} cy={89} rx={21} ry={17} fill={FUR} />
      <ellipse cx={60} cy={92} rx={14} ry={12} fill={BELLY} stroke="none" />
      {stage === 5 ? (
        <path d="M52 90 q8 4 16 0 M54 96 q6 3 12 0" fill="none" stroke={SHADE} strokeWidth={1.6} />
      ) : null}
      <Arms l={{ x: 43, y: 79 }} r={{ x: 77, y: 79 }} len={8} mood={mood} />
    </>
  ),
  Head: ({ stage, mood }) => (
    <>
      <circle cx={45} cy={36} r={10} fill={FUR} />
      <circle cx={75} cy={36} r={10} fill={FUR} />
      <ellipse cx={60} cy={51} rx={28} ry={19} fill={FUR} />
      {stage >= 3 ? (
        <g fill={SHADE} stroke="none">
          <circle cx={36.5} cy={49} r={2.3} />
          <circle cx={83.5} cy={49} r={2.3} />
          {stage >= 4 ? <circle cx={60} cy={37.5} r={2.6} /> : null}
        </g>
      ) : null}
      <Eyes l={{ x: 45, y: 36 }} r={{ x: 75, y: 36 }} white={6.5} size={3.5} mood={mood} />
      {mood === "celebrating" ? (
        <Mouth x={60} y={55} w={9} mood={mood} />
      ) : (
        <path d="M43 55 Q60 66 77 55" fill="none" />
      )}
      <Blush l={{ x: 40, y: 59 }} r={{ x: 80, y: 59 }} />
    </>
  ),
};
