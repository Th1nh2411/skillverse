"use client";
import { useQuery } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { useFeatures } from "@/components/features";
import { openPhoneSheet } from "@/lib/phone-gate";
import { useTRPC } from "@/lib/trpc";

/**
 * Cài đặt: số điện thoại (D111). Đã xác minh → bản che `•••• ••• 123`; chưa → "Chưa xác minh", chạm để mở sheet.
 * Cờ `phone_verification` tắt → không vẽ gì.
 */
export function PhoneSettingsRow({ className = "" }: { className?: string }) {
  const { phone_verification: enabled } = useFeatures();
  const trpc = useTRPC();
  const status = useQuery(trpc.phone.status.queryOptions(undefined, { enabled }));
  if (!enabled || !status.data) return null;
  const s = status.data;
  const inner = (
    <>
      <Smartphone size={20} className="text-muted" aria-hidden />
      <span className="flex-1 text-left">Số điện thoại</span>
      <span className={`tabular text-sm font-semibold ${s.verified ? "text-muted" : "text-accent"}`}>
        {s.verified ? (s.maskedPhone ?? "Đã xác minh") : "Chưa xác minh"}
      </span>
    </>
  );
  return s.verified ? (
    <div className={className} data-phone="verified">
      {inner}
    </div>
  ) : (
    <button type="button" aria-haspopup="dialog" onClick={openPhoneSheet} className={className} data-phone="unverified">
      {inner}
    </button>
  );
}
