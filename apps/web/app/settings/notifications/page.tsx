import type { Metadata } from "next";
import { BackButton } from "@/components/ui/back-button";
import { NotificationSettings } from "@/components/retention/notification-settings";

export const metadata: Metadata = { title: "Cài đặt thông báo" };

export default function NotificationSettingsPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-10">
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback="/profile" />
        <h1 className="font-display text-title font-extrabold">Cài đặt thông báo</h1>
      </header>
      <NotificationSettings />
    </main>
  );
}
