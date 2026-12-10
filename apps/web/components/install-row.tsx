"use client";
import { Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { InAppBanner, useInAppBrowser } from "@/components/inapp-banner";
import { track } from "@/lib/analytics";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallEvent | null = null;
const waiters = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    waiters.forEach((w) => w());
  });
}

/**
 * Dòng "Cài lên màn hình chính" trong Cài đặt. Chỉ hiện khi trình duyệt cho cài (beforeinstallprompt);
 * trong trình duyệt nhúng thì thay bằng dải "Mở bằng trình duyệt" vì ở đó không cài được.
 */
export function InstallRow({ className }: { className: string }) {
  const inApp = useInAppBrowser();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const on = () => setReady(deferred !== null);
    on();
    waiters.add(on);
    return () => {
      waiters.delete(on);
    };
  }, []);

  if (inApp) return <InAppBanner action="install" className="my-1" />;
  if (!ready) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        const ev = deferred;
        if (!ev) return;
        track("install_prompt", { step: "shown" });
        try {
          await ev.prompt();
          const { outcome } = await ev.userChoice;
          track("install_prompt", { step: outcome });
        } catch {
          // Trình duyệt từ chối hiện hộp cài đặt: bỏ qua.
        }
        deferred = null;
        setReady(false);
      }}
    >
      <Smartphone size={20} className="text-muted" aria-hidden />
      Cài lên màn hình chính
    </button>
  );
}
