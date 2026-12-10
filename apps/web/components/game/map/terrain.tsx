import { seededUnit } from "./seed";

/** Hình địa hình nhỏ rải trên nền vùng (nét mảnh, màu `region-*-line`). Mỗi vùng một loại: nhìn nền là biết vùng nào. */
const GLYPHS: Record<string, string[]> = {
  // rừng: cây thông, bụi
  "sinh-ton": [
    "M0 -12 L7 0 H3 L9 9 H-9 L-3 0 H-7 Z M0 9 V14",
    "M0 -9 L6 1 H2 L7 8 H-7 L-2 1 H-6 Z M0 8 V12",
    "M-8 6 q2 -8 5 -1 q2 -10 5 -1 q3 -7 5 2",
  ],
  // đêm chàm: sao, trăng khuyết
  "ky-nang-di": [
    "M0 -7 V7 M-7 0 H7",
    "M0 -5 V5 M-5 0 H5 M-3 -3 L3 3 M3 -3 L-3 3",
    "M3 -9 a9 9 0 1 0 6 14 a7 7 0 1 1 -6 -14 Z",
  ],
  // gỗ: gốc cây có vân, cuộn chỉ
  "thu-cong": [
    "M-9 -3 a9 4 0 1 0 18 0 a9 4 0 1 0 -18 0 M-9 -3 V6 a9 4 0 0 0 18 0 V-3 M-4 -3 a4 1.6 0 1 0 8 0",
    "M0 0 a2 2 0 1 1 3 2 a5 5 0 1 1 -7 -5 a8 8 0 1 1 11 9",
    "M-8 5 L8 -5 M-8 -1 l4 6 M4 -5 l4 6",
  ],
  // đất nung: núi, đá
  "the-chat": [
    "M-13 9 L-3 -9 L3 1 L7 -5 L14 9 Z M-6 -3 l3 3 l3 -3",
    "M-9 7 L0 -8 L9 7 Z M-3 -3 l3 3 l3 -3",
    "M-7 6 q-2 -8 4 -9 q8 0 8 9 Z",
  ],
};

export function Terrain({
  slug,
  width,
  height,
  avoid,
}: {
  slug: string;
  width: number;
  height: number;
  /** Tâm các địa điểm: hình nền tránh ra để không rối. */
  avoid: { x: number; y: number }[];
}) {
  const glyphs = GLYPHS[slug] ?? GLYPHS["sinh-ton"]!;
  const n = Math.round(height / 40);
  const items: { x: number; y: number; d: string; s: number }[] = [];
  for (let i = 0; i < n * 6 && items.length < n; i++) {
    const x = 16 + seededUnit(`${slug}:x:${i}`) * (width - 32);
    const y = 18 + seededUnit(`${slug}:y:${i}`) * (height - 36);
    if (avoid.some((p) => Math.abs(p.x - x) < 52 && y > p.y - 44 && y < p.y + 74)) continue;
    if (items.some((p) => Math.hypot(p.x - x, p.y - y) < 34)) continue;
    items.push({ x, y, d: glyphs[i % glyphs.length]!, s: 0.85 + seededUnit(`${slug}:s:${i}`) * 0.4 });
  }
  const rows = Math.max(2, Math.round(height / 170));
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {/* đường đồng mức: vài nét gợn chạy ngang */}
      <g strokeWidth={1.4} opacity={0.22}>
        {Array.from({ length: rows }, (_, i) => {
          const y = ((i + 0.6) / rows) * height;
          const a = 10 + seededUnit(`${slug}:c:${i}`) * 14;
          return (
            <path
              key={i}
              d={`M-6 ${y} q${width / 8} ${-a} ${width / 4} 0 t${width / 4} ${a * 0.4} t${width / 4} ${-a * 0.6} t${width / 4 + 12} 0`}
            />
          );
        })}
      </g>
      <g strokeWidth={1.6} opacity={0.5}>
        {items.map((g, i) => (
          <path key={i} d={g.d} transform={`translate(${g.x.toFixed(1)} ${g.y.toFixed(1)}) scale(${g.s.toFixed(2)})`} />
        ))}
      </g>
    </g>
  );
}
