import Link from "next/link";
import { CalendarHeart, ChevronRight, Sprout } from "lucide-react";
import { getServerCaller } from "@/lib/server/trpc";
import { PracticeLogButton } from "./practice-log";
import { RhythmNumeral, WeekMarks } from "./rhythm-marks";

/** Thẻ "Tổng kết tháng trước" hiện trong ngần này ngày đầu tháng (giờ Việt Nam). Thông báo `recap_ready` đi kèm do cron tạo. */
const RECAP_CARD_DAYS = 7;

/**
 * Phần "quay lại" trên hồ sơ của tôi: nhịp tuần dạng gọn (con số + tám dấu tuần) kèm lối vào sổ luyện tập riêng tư,
 * và đầu tháng có thêm một thẻ nhỏ dẫn tới tổng kết tháng trước. Tự lấy dữ liệu (rhythm.me) để trang hồ sơ chỉ cần một dòng.
 */
export async function ProfileRetention({ className = "" }: { className?: string }) {
  const api = await getServerCaller();
  const rhythm = await api.rhythm.me().catch(() => null);
  if (!rhythm) return null;
  const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const m0 = nowVn.getUTCMonth();
  const prev = m0 === 0 ? { year: nowVn.getUTCFullYear() - 1, month: 12 } : { year: nowVn.getUTCFullYear(), month: m0 };
  // Đầu tháng mới hỏi máy chủ tháng trước có gì để tổng kết không (`recap.available`, D119 — không ghi lượt xem).
  const showRecap =
    nowVn.getUTCDate() <= RECAP_CARD_DAYS && (await api.recap.available(prev).then((r) => r.available && r.complete).catch(() => false));

  return (
    <div className={`flex flex-col gap-2.5 ${className}`}>
      <section aria-labelledby="profile-rhythm" className="flex items-center gap-3 rounded-card border border-border bg-surface py-2 pl-3.5 pr-1.5">
        <h2 id="profile-rhythm" className="sr-only">
          Nhịp tuần
        </h2>
        <RhythmNumeral weeks={rhythm.currentWeeks} size="md" />
        <WeekMarks weeks={rhythm.weeks} className="min-w-0 flex-1" />
        <PracticeLogButton />
      </section>
      {showRecap ? <RecapEntryCard year={prev.year} month={prev.month} /> : null}
    </div>
  );
}

/** Lối vào tổng kết tháng (đầu tháng trên hồ sơ). Không tải trước: mỗi lượt mở trang tổng kết ghi một `recap_view`. */
export function RecapEntryCard({ year, month }: { year: number; month: number }) {
  return (
    <Link
      href={`/recap/${year}/${month}`}
      prefetch={false}
      className="flex min-h-14 items-center gap-3 rounded-card border border-accent-line bg-accent-soft px-4 py-2.5 transition-colors hover:border-accent"
    >
      <CalendarHeart size={22} className="shrink-0 text-accent" aria-hidden />
      <span className="flex-1 text-body font-semibold">Tổng kết tháng {month}</span>
      <ChevronRight size={18} className="text-accent" aria-hidden />
    </Link>
  );
}

/** Nhịp tuần của người khác: chỉ một con số công khai (profile.byHandle().rhythm.currentWeeks), không có chi tiết. */
export function RhythmChip({ weeks }: { weeks: number }) {
  if (weeks <= 0) return null;
  return (
    <div className="flex items-center gap-1">
      <Sprout size={15} className="text-accent" aria-hidden />
      <dd className="font-bold">{weeks}</dd>
      <dt className="text-muted">tuần giữ nhịp</dt>
    </div>
  );
}
