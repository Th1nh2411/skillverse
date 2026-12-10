/**
 * Cầu nối giữa MutationCache (ngoài cây React) và sheet xác minh số điện thoại (D111, D116).
 * Mọi mutation lỗi FORBIDDEN `PHONE_REQUIRED` → mở MỘT sheet dùng chung; xác minh xong thì chạy lại đúng thao tác đó.
 */
import { reasonOf } from "@/lib/trpc-error";

export const PHONE_EVENT = "sv:phone-required";
export type PhoneRetry = (() => void) | null;

export function isPhoneRequired(e: unknown): boolean {
  return reasonOf(e) === "PHONE_REQUIRED";
}

/** `retry` = chạy lại thao tác vừa bị chặn (null khi không tự chạy lại được, ví dụ luồng nhiều bước). */
export function reportPhoneRequired(e: unknown, retry: PhoneRetry): boolean {
  if (!isPhoneRequired(e) || typeof window === "undefined") return false;
  window.dispatchEvent(new CustomEvent<PhoneRetry>(PHONE_EVENT, { detail: retry }));
  return true;
}

/** Mở sheet chủ động (từ Cài đặt). */
export function openPhoneSheet(): void {
  window.dispatchEvent(new CustomEvent<PhoneRetry>(PHONE_EVENT, { detail: null }));
}
