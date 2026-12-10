import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parsePeriod, RecapScreen } from "@/components/retention/recap-screen";

type Params = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = parsePeriod((await params).year);
  return { title: p ? `Tổng kết năm ${p.year}` : "Tổng kết", robots: { index: false } };
}

/** Tổng kết cả năm của tôi, kèm lối vào từng tháng. */
export default async function RecapYearPage({ params }: Params) {
  const p = parsePeriod((await params).year);
  if (!p) notFound();
  return <RecapScreen year={p.year} month={null} />;
}
