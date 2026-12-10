"use client";
import { useEffect, useRef } from "react";

/** Phần tử canh cuối danh sách: lọt vào màn hình thì gọi `load` (cuộn vô hạn). Luôn kèm nút "Xem thêm" cho bàn phím. */
export function useSentinel(enabled: boolean, load: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(load);
  useEffect(() => {
    cb.current = load;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && cb.current(), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [enabled]);
  return ref;
}
