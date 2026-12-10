import Link from "next/link";
import { cache } from "react";
import { BackButton } from "@/components/ui/back-button";
import { orNotFound } from "@/lib/server-errors";
import { getServerCaller } from "@/lib/server/trpc";
import { RecapDeck } from "./recap-deck";

/** "2026" / "11" → số nguyên hợp lệ, không thì null (→ 404). */
export function parsePeriod(year: string, month?: string): { year: number; month: number | null } | null {
  if (!/^\d{4}$/.test(year)) return null;
  if (month === undefined) return { year: Number(year), month: null };
  if (!/^\d{1,2}$/.test(month)) return null;
  const m = Number(month);
  return m >= 1 && m <= 12 ? { year: Number(year), month: m } : null;
}

/** Một lần gọi cho cả generateMetadata lẫn trang (recap.month ghi `recap_view` ở server mỗi lần gọi). */
export const loadRecap = cache(async (year: number, month: number | null) => {
  const api = await getServerCaller();
  return api.recap.month({ year, month });
});

const chip =
  "tabular inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-btn-line bg-btn px-3 text-sm font-semibold text-text hover:bg-btn-hover";

/** Màn tổng kết của tôi (tháng hoặc cả năm). Kỳ chưa bắt đầu / sai định dạng → 404. */
export async function RecapScreen({ year, month }: { year: number; month: number | null }) {
  const recap = await orNotFound(loadRecap(year, month));
  // Giờ Việt Nam: chỉ mời xem những tháng đã bắt đầu.
  const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const lastMonth = year < nowVn.getUTCFullYear() ? 12 : year === nowVn.getUTCFullYear() ? nowVn.getUTCMonth() + 1 : 0;
  return (
    <main className="mx-auto flex h-dvh max-h-[920px] min-h-[560px] max-w-[560px] flex-col pb-[max(env(safe-area-inset-bottom),12px)]">
      <header className="flex items-center gap-1 px-3 pb-2 pt-3">
        <BackButton fallback="/profile" />
        <h1 className="font-display text-title font-extrabold">Tổng kết</h1>
        {month !== null ? (
          <Link href={`/recap/${year}`} prefetch={false} className={`${chip} ml-auto mr-2`}>
            Cả năm {year}
          </Link>
        ) : null}
      </header>
      <RecapDeck recap={recap} />
      {month === null && lastMonth > 0 ? (
        <nav aria-label="Từng tháng" className="no-scrollbar flex gap-2 overflow-x-auto px-5 pt-1">
          {Array.from({ length: lastMonth }, (_, i) => i + 1).map((m) => (
            <Link key={m} href={`/recap/${year}/${m}`} prefetch={false} aria-label={`Tháng ${m}`} className={chip}>
              T{m}
            </Link>
          ))}
        </nav>
      ) : null}
    </main>
  );
}
