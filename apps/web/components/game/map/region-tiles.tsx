import Link from "next/link";
import { CategoryArt } from "@/components/illustrations";

const BG: Record<string, string> = {
  "sinh-ton": "bg-region-sinh-ton",
  "ky-nang-di": "bg-region-ky-nang-di",
  "thu-cong": "bg-region-thu-cong",
  "the-chat": "bg-region-the-chat",
};
const LINE: Record<string, string> = {
  "sinh-ton": "var(--color-region-sinh-ton-line)",
  "ky-nang-di": "var(--color-region-ky-nang-di-line)",
  "thu-cong": "var(--color-region-thu-cong-line)",
  "the-chat": "var(--color-region-the-chat-line)",
};

/**
 * Bốn vùng của bản đồ đường mòn dưới dạng bốn mảnh ghép màu vùng. Không ghi tên (bộ lọc ngay phía trên đã có tên,
 * hình và màu vùng nói phần còn lại); tên nằm trong tên truy cập.
 */
export function RegionTiles({ regions, className = "" }: { regions: { slug: string; name: string }[]; className?: string }) {
  return (
    <ul className={`grid grid-cols-4 gap-2 ${className}`}>
      {regions.map((r, i) => (
        <li key={r.slug}>
          <Link
            href={`/skills/tree/${r.slug}`}
            aria-label={`Bản đồ ${r.name}`}
            title={r.name}
            className={`pressable flex aspect-[4/5] items-center justify-center overflow-hidden rounded-card border border-border ${BG[r.slug] ?? "bg-surface-2"} ${
              i % 2 ? "translate-y-1.5" : ""
            }`}
            style={{ color: LINE[r.slug] }}
          >
            <CategoryArt slug={r.slug} size={92} className="max-w-none shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
