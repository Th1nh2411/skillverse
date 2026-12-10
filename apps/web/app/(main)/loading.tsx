import { Skeleton } from "@/components/ui/misc";

/** Khung chờ của các màn chính: cùng nhịp với header + thẻ mốc tiếp + danh sách, để nội dung thật không làm nhảy bố cục. */
export default function Loading() {
  return (
    <div role="status" aria-label="Đang tải" className="flex flex-col px-5 pt-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-32" />
        <div className="flex gap-2">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="size-9 rounded-full" />
        </div>
      </div>
      <Skeleton className="mt-5 h-[124px] rounded-card" />
      <Skeleton className="mt-6 h-5 w-40" />
      <div className="mt-3 flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="size-11 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
