"use client";
import { Check, Copy, ExternalLink } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { track, trackOnce } from "@/lib/analytics";
import { detectInAppBrowser, escapeUrl, IN_APP_LABEL, type InAppInfo } from "@/lib/inapp-browser";

const noop = () => () => undefined;
let cached: { ua: string; info: InAppInfo | null } | null = null;
function snapshot(): InAppInfo | null {
  const ua = navigator.userAgent;
  if (!cached || cached.ua !== ua) cached = { ua, info: detectInAppBrowser(ua) };
  return cached.info;
}

/** Thông tin trình duyệt nhúng hiện tại (null khi là trình duyệt thường; phía server luôn null). */
export function useInAppBrowser(): InAppInfo | null {
  return useSyncExternalStore(noop, snapshot, () => null);
}

type Action = "login" | "record" | "install";
const LINE: Record<Action, string> = {
  login: "Đăng nhập hay lỗi trong",
  record: "Quay video hay lỗi trong",
  install: "Chưa cài được từ",
};

/**
 * Dải mỏng chỉ hiện trong trình duyệt nhúng, ở những việc hay hỏng tại đó (đăng nhập, quay video, cài đặt).
 * "Mở bằng trình duyệt": Android thử `intent://`, iOS thử `x-safari-https://`; vẫn còn ở lại thì hiện hướng dẫn
 * có hình (••• rồi "Mở bằng trình duyệt") và nút sao chép link.
 */
export function InAppBanner({ action, className = "" }: { action: Action; className?: string }) {
  const info = useInAppBrowser();
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (info) trackOnce("inapp_browser_detected", { app: info.app, os: info.os });
  }, [info]);

  if (!info) return null;
  const app = IN_APP_LABEL[info.app];

  function open() {
    if (!info) return;
    track("inapp_escape_click", { app: info.app, os: info.os, action });
    const target = escapeUrl(window.location.href, info.os);
    if (!target) {
      setHelp(true);
      return;
    }
    // Thoát được thì trang này bị ẩn; còn nhìn thấy sau 1,2 giây nghĩa là không thoát được → hướng dẫn tay.
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") setHelp(true);
    }, 1200);
    const cancel = () => {
      if (document.visibilityState === "hidden") window.clearTimeout(timer);
    };
    document.addEventListener("visibilitychange", cancel, { once: true });
    try {
      window.location.href = target;
    } catch {
      window.clearTimeout(timer);
      setHelp(true);
    }
  }

  return (
    <>
      <div
        role="note"
        className={`flex items-center gap-2 rounded-[14px] border border-accent-line bg-accent-soft py-1 pl-3.5 pr-1 ${className}`}
      >
        <p className="min-w-0 flex-1 text-[13px] leading-snug text-text">
          {LINE[action]} {app}.
        </p>
        <button
          type="button"
          onClick={open}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-bold text-accent hover:bg-surface-2"
        >
          <ExternalLink size={16} aria-hidden />
          Mở bằng trình duyệt
        </button>
      </div>
      <Sheet open={help} onClose={() => setHelp(false)} title="Mở bằng trình duyệt">
        <EscapeSteps ios={info.os === "ios"} />
        <CopyLinkButton />
      </Sheet>
    </>
  );
}

/** Hai bước có hình: bấm ••• ở góc, rồi chọn "Mở bằng Safari" / "Mở bằng trình duyệt". */
function EscapeSteps({ ios }: { ios: boolean }) {
  const target = ios ? "Mở bằng Safari" : "Mở bằng trình duyệt";
  return (
    <ol className="flex flex-col gap-3 pt-1 text-text">
      <li className="flex items-center gap-3">
        <svg viewBox="0 0 96 56" width={96} height={56} aria-hidden className="shrink-0 text-muted">
          <rect x="1" y="1" width="94" height="54" rx="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
          <rect x="10" y="12" width="46" height="8" rx="4" fill="currentColor" opacity=".35" />
          <circle cx="76" cy="16" r="11" fill="none" stroke="var(--color-accent)" strokeWidth="2" />
          <circle cx="71" cy="16" r="1.8" fill="var(--color-accent)" />
          <circle cx="76" cy="16" r="1.8" fill="var(--color-accent)" />
          <circle cx="81" cy="16" r="1.8" fill="var(--color-accent)" />
          <rect x="10" y="30" width="76" height="5" rx="2.5" fill="currentColor" opacity=".2" />
          <rect x="10" y="40" width="54" height="5" rx="2.5" fill="currentColor" opacity=".2" />
        </svg>
        <span className="text-[15px] leading-snug">
          <b className="tabular font-bold">1.</b> Bấm <b className="font-bold">•••</b> ở góc màn hình
        </span>
      </li>
      <li className="flex items-center gap-3">
        <svg viewBox="0 0 96 56" width={96} height={56} aria-hidden className="shrink-0 text-muted">
          <rect x="1" y="1" width="94" height="54" rx="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
          <rect x="10" y="9" width="62" height="5" rx="2.5" fill="currentColor" opacity=".2" />
          <rect x="6" y="20" width="84" height="16" rx="6" fill="var(--color-accent-soft)" stroke="var(--color-accent)" strokeWidth="1.5" />
          <circle cx="17" cy="28" r="4.5" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" />
          <path d="M15 30l4-4m0 0h-3m3 0v3" fill="none" stroke="var(--color-accent)" strokeWidth="1.2" strokeLinecap="round" />
          <rect x="27" y="25.5" width="50" height="5" rx="2.5" fill="var(--color-accent)" />
          <rect x="10" y="43" width="48" height="5" rx="2.5" fill="currentColor" opacity=".2" />
        </svg>
        <span className="text-[15px] leading-snug">
          <b className="tabular font-bold">2.</b> Chọn <b className="font-bold">{target}</b>
        </span>
      </li>
    </ol>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);
  async function copy() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Sao chép link", url);
    }
  }
  return (
    <Button variant="secondary" className="mt-4 w-full" onClick={copy}>
      {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
      <span aria-live="polite">{copied ? "Đã sao chép" : "Sao chép link"}</span>
    </Button>
  );
}
