import { Skeleton } from "@/components/ui/misc";

/**
 * Khung chờ chung cho màn chi tiết: nút quay lại, dải tiêu đề, rồi các hàng nội dung.
 * KHÔNG đặt ở `app/loading.tsx` (D120): khung chờ ở gốc làm mọi trang phát theo luồng, nên `notFound()` của trang công khai
 * trả HTTP 200. Mỗi nhánh RIÊNG TƯ tự có `loading.tsx` xuất lại component này; trang công khai (kỹ năng, mẹo, hồ sơ, thẻ
 * chia sẻ) dựng xong mới gửi để trả đúng 404.
 */
export function PageLoading() {
  return (
    <div role="status" aria-label="Đang tải" className="mx-auto flex max-w-[560px] flex-col px-5 pt-4">
      <Skeleton className="size-9 rounded-full" />
      <div className="mt-4 flex items-center gap-4">
        <Skeleton className="size-[72px] shrink-0 rounded-card" />
        <div className="flex flex-1 flex-col gap-2.5">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="mt-6 h-[104px] rounded-card" />
      <div className="mt-5 flex flex-col gap-3">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    </div>
  );
}
