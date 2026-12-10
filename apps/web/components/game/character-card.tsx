import { CalendarCheck, Flag, ShieldCheck, Sprout, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { categoryIcon, formatNumber } from "@/lib/skill-visual";
import "./game.css";

type Character = RouterOutputs["character"]["me"];

const LINE: Record<string, string> = {
  "sinh-ton": "var(--color-region-sinh-ton-line)",
  "ky-nang-di": "var(--color-region-ky-nang-di-line)",
  "thu-cong": "var(--color-region-thu-cong-line)",
  "the-chat": "var(--color-region-the-chat-line)",
};
const TINT: Record<string, string> = {
  "sinh-ton": "var(--color-region-sinh-ton)",
  "ky-nang-di": "var(--color-region-ky-nang-di)",
  "thu-cong": "var(--color-region-thu-cong)",
  "the-chat": "var(--color-region-the-chat)",
};

const C = 90;
const R = 54;

/**
 * Hoa la bàn: mỗi danh mục một hướng, màu trục = màu vùng, đầu trục là biểu tượng danh mục (không ghi tên).
 * Hình chỉ số luôn có lõi nhỏ để người mới (0 điểm) vẫn thấy một ngôi sao la bàn chứ không phải một dấu chấm.
 */
function CompassRose({ stats }: { stats: Character["stats"] }) {
  const n = Math.max(3, stats.length);
  const dir = (i: number) => {
    const a = (-90 + (i * 360) / n) * (Math.PI / 180);
    return { x: Math.cos(a), y: Math.sin(a) };
  };
  const at = (i: number, r: number) => ({ x: C + dir(i).x * r, y: C + dir(i).y * r });
  const ring = (f: number) => stats.map((_, i) => at(i, R * f)).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + " Z";
  const reach = (score: number) => R * (0.24 + 0.76 * Math.min(1, Math.max(0, score / 100)));
  // Ngôi sao la bàn: đỉnh theo điểm từng trục, eo thắt giữa hai trục.
  const star = stats
    .flatMap((s, i) => {
      const tip = at(i, reach(s.score));
      const next = stats[(i + 1) % stats.length]!;
      const waist = Math.max(R * 0.12, Math.min(reach(s.score), reach(next.score)) * 0.42);
      const a = (-90 + ((i + 0.5) * 360) / n) * (Math.PI / 180);
      return [tip, { x: C + Math.cos(a) * waist, y: C + Math.sin(a) * waist }];
    })
    .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ") + " Z";

  return (
    <svg viewBox="0 0 180 180" className="h-auto w-full max-w-[190px]" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <g stroke="var(--color-border-strong)" strokeWidth={1.2}>
        <path d={ring(1)} strokeDasharray="2 5" />
        <path d={ring(0.5)} strokeDasharray="1 5" opacity={0.7} />
      </g>
      {stats.map((s, i) => {
        const end = at(i, R);
        return <path key={s.categorySlug} d={`M${C} ${C} L${end.x} ${end.y}`} stroke={LINE[s.categorySlug] ?? "var(--color-muted)"} strokeWidth={1.6} opacity={0.55} />;
      })}
      <path d={star} fill="color-mix(in srgb, var(--color-text) 12%, transparent)" stroke="var(--color-text)" strokeWidth={2} />
      {stats.map((s, i) => {
        const tip = at(i, reach(s.score));
        const icon = at(i, R + 21);
        const Icon = categoryIcon(s.categorySlug);
        const color = LINE[s.categorySlug] ?? "var(--color-muted)";
        return (
          <g key={s.categorySlug}>
            <circle cx={tip.x} cy={tip.y} r={3.6} fill={color} stroke="var(--color-surface)" strokeWidth={1.6} />
            <circle cx={icon.x} cy={icon.y} r={13.5} fill={TINT[s.categorySlug] ?? "var(--color-surface-2)"} />
            <Icon x={icon.x - 8.5} y={icon.y - 8.5} width={17} height={17} strokeWidth={2.1} color={color} />
          </g>
        );
      })}
      <circle cx={C} cy={C} r={2.2} fill="var(--color-text)" />
    </svg>
  );
}

function Num({ icon: Icon, value, label, tone = "" }: { icon: LucideIcon; value: number; label: string; tone?: string }) {
  return (
    <div className="flex items-center justify-center gap-1.5">
      <dt>
        <Icon size={17} className={tone || "text-muted"} aria-hidden />
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="tabular font-display text-title font-extrabold leading-none">{formatNumber(value)}</dd>
    </div>
  );
}

/**
 * Thẻ nhân vật (D102): nghề bằng chữ danh hiệu, hoa la bàn 4 chỉ số, hành trình bằng icon + số, bạn đồng hành đứng cạnh.
 * Không câu chữ, không thứ hạng, không so với người khác.
 */
export function CharacterCard({
  character,
  companion,
  className = "",
}: {
  character: Character;
  /** Bạn đồng hành (đã dựng sẵn: <Companion> hoặc <CompanionSpot>). */
  companion?: ReactNode;
  className?: string;
}) {
  const { stats, journey } = character;
  return (
    <section
      aria-label="Thẻ nhân vật"
      className={`relative rounded-card border border-border bg-surface p-1.5 ${className}`}
    >
      <div className="rounded-[11px] border-[1.5px] border-dashed border-border-strong/70 px-3 pb-3 pt-3.5">
        <h2 className="text-center font-label text-title font-extrabold leading-tight tracking-[0.01em] text-balance">
          {character.class.title}
        </h2>

        <div className="mt-1 flex items-end justify-center gap-1">
          <div className="flex min-w-0 flex-1 justify-center">
            <CompassRose stats={stats} />
          </div>
          {companion ? <div className="-ml-3 shrink-0 pb-1">{companion}</div> : null}
        </div>
        <ul className="sr-only">
          {stats.map((s) => (
            <li key={s.categorySlug}>
              {s.categoryName}: {s.score} điểm, {s.done} mốc, {s.verified} đã xác nhận
            </li>
          ))}
        </ul>

        <dl className="mt-2 grid grid-cols-4 divide-x divide-border border-t border-border pt-3">
          <Num icon={Sprout} value={journey.skillsStarted} label="Kỹ năng đã bắt đầu" />
          <Num icon={Flag} value={journey.milestonesDone} label="Mốc đã xong" tone="text-accent" />
          <Num icon={ShieldCheck} value={journey.verifiedCount} label="Mốc đã xác nhận" tone="text-teal" />
          <Num icon={CalendarCheck} value={journey.weeksPracticed ?? 0} label="Tuần có luyện" />
        </dl>
      </div>
    </section>
  );
}
