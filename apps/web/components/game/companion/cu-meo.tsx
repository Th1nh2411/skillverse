import { Arms, BELLY, Blush, Eyes, Feet, FUR, SHADE, type SpeciesArt } from "./kit";

/** Cú mèo: thân tròn, hai đĩa mặt sáng, mỏ nhỏ, cánh ôm thân. Lớn lên: mọc chỏm tai, lông ngực, chỏm tai dài hơn. */
export const cuMeo: SpeciesArt = {
  key: "cu_meo",
  tint: "#5a5fb0",
  head: { cx: 60, cy: 45, r: 31 },
  anchors: {
    crown: { x: 60, y: 26, w: 13 },
    brow: { x: 60, y: 32, w: 19 },
    neck: { x: 60, y: 68, w: 15 },
    chest: { x: 60, y: 82 },
    hip: { x: 78, y: 93 },
  },
  Body: ({ stage, mood }) => (
    <>
      <Feet dx={8} rx={6} ry={3.5} fill={SHADE} />
      <ellipse cx={60} cy={86} rx={20} ry={21} fill={FUR} />
      <ellipse cx={60} cy={89} rx={13} ry={15} fill={BELLY} stroke="none" />
      {stage >= 3 ? (
        <path
          d={`M53 83 l2.5 2.5 l2.5 -2.5 M62 83 l2.5 2.5 l2.5 -2.5 M57.5 91 l2.5 2.5 l2.5 -2.5${
            stage >= 4 ? " M51 91 l2 2 l2 -2 M65 91 l2 2 l2 -2" : ""
          }`}
          fill="none"
          stroke={SHADE}
          strokeWidth={1.6}
        />
      ) : null}
      <Arms l={{ x: 42, y: 73 }} r={{ x: 78, y: 73 }} len={12} w={6.5} fill={SHADE} mood={mood} />
    </>
  ),
  Head: ({ stage, mood }) => {
    const tip = stage >= 4 ? 16 : 22;
    return (
      <>
        {stage >= 2 ? (
          <>
            <path d={`M39 40 L35 ${tip} L53 30 Z`} fill={FUR} />
            <path d={`M81 40 L85 ${tip} L67 30 Z`} fill={FUR} />
          </>
        ) : null}
        <ellipse cx={60} cy={48} rx={27} ry={23} fill={FUR} />
        <circle cx={48} cy={50} r={12} fill={BELLY} stroke="none" />
        <circle cx={72} cy={50} r={12} fill={BELLY} stroke="none" />
        {stage === 5 ? (
          <path d="M55 33 l2.5 2.5 l2.5 -2.5 l2.5 2.5 l2.5 -2.5" fill="none" stroke={SHADE} strokeWidth={1.6} />
        ) : null}
        <Eyes l={{ x: 48, y: 50 }} r={{ x: 72, y: 50 }} size={4.6} mood={mood} />
        <path d="M56.5 55.5 Q60 53.5 63.5 55.5 L60 61.5 Z" fill={SHADE} />
        <Blush l={{ x: 39, y: 60 }} r={{ x: 81, y: 60 }} rx={3} />
      </>
    );
  },
};
