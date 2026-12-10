"use client";
import { useEffect } from "react";
import { useGate } from "@/components/gate";
import { track } from "@/lib/analytics";
import { PushPromptHost } from "./push-prompt";

const SOURCES = new Set(["email_activity", "email_digest", "push"]);

/**
 * Người quay lại từ email / thông báo đẩy mang `?src=email_activity|email_digest|push`: ghi MỘT sự kiện kèm nguồn
 * rồi gỡ tham số khỏi URL (không để lại trong lịch sử, không bị chia sẻ theo link).
 * Dùng tên sự kiện có sẵn `guest_landing` với `{ from: "reengage", src }` như trang chia sẻ đang làm.
 */
function SourceTracker() {
  const { viewer } = useGate();
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const src = url.searchParams.get("src");
      if (src === null || !SOURCES.has(src)) return;
      url.searchParams.delete("src");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      track("guest_landing", { from: "reengage", src, guest: !viewer.signedIn });
    } catch {
      // URL lạ: bỏ qua.
    }
    // Chỉ chạy một lần khi trang vừa mở.
  }, []);
  return null;
}

/** Mọi thứ của vòng quay lại cần sống ở gốc ứng dụng: đo nguồn quay lại + lời mời bật thông báo. */
export function RetentionHost() {
  return (
    <>
      <SourceTracker />
      <PushPromptHost />
    </>
  );
}
