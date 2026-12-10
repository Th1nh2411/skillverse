"use client";
import { useCallback } from "react";
import { useTRPCClient } from "@/lib/trpc";
import { dropLocalSubscription } from "./push-client";

/**
 * Gọi TRƯỚC khi đăng xuất: hủy đăng ký push của máy này ở trình duyệt và báo máy chủ xóa endpoint,
 * để người dùng sau trên cùng máy không nhận thông báo của tài khoản cũ. Không bao giờ chặn việc đăng xuất.
 */
export function usePushSignOut(): () => Promise<void> {
  const client = useTRPCClient();
  return useCallback(async () => {
    try {
      const endpoint = await dropLocalSubscription();
      if (endpoint) await client.push.unsubscribe.mutate({ endpoint });
    } catch {
      // Lỗi mạng / máy chủ: vẫn đăng xuất bình thường.
    }
  }, [client]);
}
