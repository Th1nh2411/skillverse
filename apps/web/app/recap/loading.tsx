import { Skeleton } from "@/components/ui/misc";

/** Khung chờ của tổng kết (cũng là ranh giới để liên kết không tải trước cả trang — mỗi lượt xem ghi một `recap_view`). */
export default function RecapLoading() {
  return (
    <main className="mx-auto flex h-dvh max-h-[920px] min-h-[560px] max-w-[560px] flex-col gap-3 px-3 pb-6 pt-16" aria-busy>
      <Skeleton className="mx-2 h-1" />
      <Skeleton className="flex-1 rounded-hero" />
    </main>
  );
}
