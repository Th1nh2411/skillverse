import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parsePeriod, RecapScreen } from "@/components/retention/recap-screen";

type Params = { params: Promise<{ year: string; month: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { year, month } = await params;
  const p = parsePeriod(year, month);
  return { title: p ? `Tổng kết tháng ${p.month}, ${p.year}` : "Tổng kết", robots: { index: false } };
}

/** Tổng kết tháng của tôi (cần đăng nhập — proxy chuyển khách tới /login). */
export default async function RecapMonthPage({ params }: Params) {
  const { year, month } = await params;
  const p = parsePeriod(year, month);
  if (!p) notFound();
  return <RecapScreen year={p.year} month={p.month} />;
}
