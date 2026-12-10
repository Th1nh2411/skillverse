import { Arms, BELLY, Blush, Eyes, Feet, FUR, Mouth, SHADE, type SpeciesArt } from "./kit";

/** Rùa: mai tròn sau lưng như ba lô, yếm sáng, đầu tròn không tai. Lớn lên: vân mai, vạch yếm, đốm đầu, rồi một mầm lá trên đầu. */
export const rua: SpeciesArt = {
  key: "rua",
  tint: "#3d7fa3",
  head: { cx: 60, cy: 45, r: 27 },
  anchors: {
    crown: { x: 60, y: 28, w: 11 },
    brow: { x: 60, y: 34, w: 15 },
    neck: { x: 60, y: 66, w: 11 },
    chest: { x: 60, y: 80 },
    hip: { x: 77, y: 93 },
  },
  Back: ({ stage }) => (
    <>
      <path d="M80 99 l9 3.5 l-8 4" fill={FUR} />
      <circle cx={60} cy={84} r={25} fill={SHADE} />
      {stage >= 3 ? (
        <path d="M38.5 74 l6.5 3 M81.5 74 l-6.5 3 M36 90 l7 -1 M84 90 l-7 -1" fill="none" strokeWidth={1.6} opacity={0.7} />
      ) : null}
    </>
  ),
  Body: ({ stage, mood }) => (
    <>
      <Feet dx={12} rx={7.5} ry={4.5} />
      <ellipse cx={60} cy={86} rx={17} ry={19} fill={BELLY} />
      {stage >= 3 ? (
        <path
          d={`M60 69 v34 M44.5 81 h31${stage >= 4 ? " M45.5 93 h29" : ""}`}
          fill="none"
          stroke={SHADE}
          strokeWidth={1.6}
          opacity={0.8}
        />
      ) : null}
      <Arms l={{ x: 43, y: 75 }} r={{ x: 77, y: 75 }} len={8} w={5} mood={mood} />
    </>
  ),
  Head: ({ stage, mood }) => (
    <>
      {stage === 5 ? (
        <>
          <path d="M60 28 q0 -6 3 -8.5" fill="none" />
          <path d="M63 19.5 q7 -5 9.5 1.5 q-6.5 4.5 -9.5 -1.5 z" fill={SHADE} />
        </>
      ) : null}
      <ellipse cx={60} cy={46} rx={21} ry={19} fill={FUR} />
      {stage >= 4 ? (
        <g fill={SHADE} stroke="none">
          <circle cx={51} cy={32.5} r={2} />
          <circle cx={60} cy={30.5} r={1.8} />
          <circle cx={68.5} cy={32.5} r={2.3} />
        </g>
      ) : null}
      <Eyes l={{ x: 51, y: 45 }} r={{ x: 69, y: 45 }} size={3.4} mood={mood} />
      <Mouth x={60} y={52.5} w={5} mood={mood} />
      <Blush l={{ x: 45, y: 53 }} r={{ x: 75, y: 53 }} />
    </>
  ),
};
