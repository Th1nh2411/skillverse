"use client";
import { useEffect } from "react";
import { markLoginStart } from "@/lib/analytics";
import { verifyGoogleCredential } from "@/lib/auth-client";
import { detectInAppBrowser } from "@/lib/inapp-browser";

type Gsi = {
  accounts: {
    id: {
      initialize: (o: Record<string, unknown>) => void;
      prompt: () => void;
      cancel: () => void;
    };
  };
};

const GSI_SRC = "https://accounts.google.com/gsi/client";
let loading: Promise<Gsi | null> | null = null;

/** Nạp script Google Identity Services đúng một lần. Bị chặn (CSP, trình chặn quảng cáo, mất mạng) → null. */
function loadGsi(): Promise<Gsi | null> {
  loading ??= new Promise((resolve) => {
    const ready = () => resolve((window as unknown as { google?: Gsi }).google ?? null);
    const s = document.createElement("script");
    s.src = GSI_SRC;
    s.async = true;
    s.onload = ready;
    s.onerror = () => {
      loading = null;
      resolve(null);
    };
    document.head.appendChild(s);
  });
  return loading;
}

/**
 * Google One Tap: chỉ gắn ở màn đăng nhập và sheet "Giữ tiến độ", chỉ khi có client id.
 * Không hiện trong trình duyệt nhúng (Google chặn đăng nhập ở đó). Hỏng thì im lặng: nút Google thường vẫn dùng được.
 */
export function GoogleOneTap({ clientId, next }: { clientId: string; next: string }) {
  useEffect(() => {
    if (detectInAppBrowser(navigator.userAgent)) return;
    let cancelled = false;
    let gsi: Gsi | null = null;
    void loadGsi().then((g) => {
      if (!g || cancelled) return;
      gsi = g;
      try {
        g.accounts.id.initialize({
          client_id: clientId,
          auto_select: false,
          cancel_on_tap_outside: true,
          use_fedcm_for_prompt: true,
          itp_support: true,
          callback: (res: { credential?: string }) => {
            if (!res.credential) return;
            markLoginStart("one_tap");
            void verifyGoogleCredential(res.credential).then((r) => {
              if (r.ok) window.location.assign(next);
            });
          },
        });
        g.accounts.id.prompt();
      } catch {
        // One Tap không chạy được: bỏ qua.
      }
    });
    return () => {
      cancelled = true;
      try {
        gsi?.accounts.id.cancel();
      } catch {
        // bỏ qua
      }
    };
  }, [clientId, next]);
  return null;
}

export function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden>
      <path fill="currentColor" d="M21.6 12.23c0-.71-.06-1.4-.18-2.05H12v3.88h5.39a4.6 4.6 0 0 1-2 3.02v2.5h3.24c1.9-1.75 2.97-4.32 2.97-7.35Z" />
      <path fill="currentColor" opacity=".8" d="M12 22c2.7 0 4.97-.9 6.63-2.42l-3.24-2.5c-.9.6-2.04.95-3.39.95-2.6 0-4.81-1.76-5.6-4.12H3.06v2.59A10 10 0 0 0 12 22Z" />
      <path fill="currentColor" opacity=".6" d="M6.4 13.91a6 6 0 0 1 0-3.82V7.5H3.06a10 10 0 0 0 0 9l3.34-2.59Z" />
      <path fill="currentColor" opacity=".9" d="M12 5.97c1.47 0 2.79.5 3.83 1.5l2.87-2.88A9.6 9.6 0 0 0 12 2 10 10 0 0 0 3.06 7.5l3.34 2.59C7.19 7.73 9.4 5.97 12 5.97Z" />
    </svg>
  );
}
