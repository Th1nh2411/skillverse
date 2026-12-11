"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Share, SquarePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BellArt } from "@/components/illustrations";
import { useGate } from "@/components/gate";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { track } from "@/lib/analytics";
import { useTRPC } from "@/lib/trpc";
import {
  permission,
  promptSnoozed,
  pushSupport,
  requestAndSubscribe,
  RESUB_KEY,
  subscribeSilently,
  snoozePrompt,
  valueMoment,
  VALUE_MOMENT_EVENT,
  type ValueMoment,
} from "./push-client";

const SEEN_KEY = "sv.push.seen.v1";
/** Chờ lời chúc mừng của khoảnh khắc đó diễn xong rồi mới mời (màn lên cấp có chuỗi khâu huy hiệu dài hơn). */
const DELAY_MS: Record<ValueMoment, number> = { milestone: 1600, tip_saved: 1200, verified: 3600 };

/**
 * Lời mời bật thông báo, kiểu mềm (D92): một bottom sheet có hình và một dòng chữ, CHỈ hiện sau một khoảnh khắc có
 * giá trị (`valueMoment(...)`), không bao giờ ở lần ghé đầu tiên trên máy, không hiện lại trong 14 ngày sau khi hiện.
 * Người dùng đồng ý ở đây rồi mới tới hộp hỏi quyền của trình duyệt. iPhone chưa cài lên màn hình chính → hướng dẫn cài.
 * Trình duyệt nhúng, máy chủ chưa bật push, đã tắt push trong Cài đặt → không hiện gì.
 */
export function PushPromptHost() {
  const { viewer } = useGate();
  return viewer.signedIn ? <Host /> : null;
}

function Host() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<"ask" | "ios" | null>(null);
  const last = useRef<"ask" | "ios">("ask");
  if (mode) last.current = mode;
  const key = useRef<string | null>(null);
  const firstVisit = useRef(false);
  const busy = useRef(false);
  const subscribe = useMutation(trpc.push.subscribe.mutationOptions());
  const [working, setWorking] = useState(false);

  // Đăng nhập lại trên máy đã cho quyền thông báo: nối lại đăng ký trong im lặng nếu người dùng vẫn để push bật (D122).
  // Mỗi tab chỉ thử một lần; `push.subscribe` là upsert theo endpoint nên gọi lại không tạo bản trùng.
  const { mutateAsync: subscribeAsync } = subscribe;
  useEffect(() => {
    if (pushSupport() !== "ok" || permission() !== "granted") return;
    try {
      if (window.sessionStorage.getItem(RESUB_KEY)) return;
      window.sessionStorage.setItem(RESUB_KEY, "1");
    } catch {
      return;
    }
    void (async () => {
      try {
        const [pk, prefs] = await Promise.all([
          qc.fetchQuery(trpc.push.publicKey.queryOptions(undefined, { staleTime: 10 * 60_000 })),
          qc.fetchQuery(trpc.user.notificationPrefs.queryOptions(undefined, { staleTime: 60_000 })),
        ]);
        if (!pk.enabled || !pk.publicKey || !prefs.pushEnabled) return;
        const sub = await subscribeSilently(pk.publicKey);
        if (sub) await subscribeAsync(sub);
      } catch {
        // Không nối lại được: Cài đặt thông báo vẫn bật tay được.
      }
    })();
  }, [qc, trpc, subscribeAsync]);

  useEffect(() => {
    try {
      firstVisit.current = window.localStorage.getItem(SEEN_KEY) === null;
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {
      firstVisit.current = true;
    }
    let timer: number | undefined;
    const on = (e: Event) => {
      const moment = (e as CustomEvent<ValueMoment>).detail;
      if (busy.current || firstVisit.current) return;
      const support = pushSupport();
      if (support === "inapp" || support === "unsupported") return;
      if (support === "ok" && permission() !== "default") return;
      if (promptSnoozed()) return;
      busy.current = true;
      void (async () => {
        try {
          const [pk, prefs] = await Promise.all([
            qc.fetchQuery(trpc.push.publicKey.queryOptions(undefined, { staleTime: 10 * 60_000 })),
            qc.fetchQuery(trpc.user.notificationPrefs.queryOptions(undefined, { staleTime: 60_000 })),
          ]);
          if (!pk.enabled || !pk.publicKey || !prefs.pushEnabled) return;
          key.current = pk.publicKey;
          timer = window.setTimeout(() => {
            // Đang có hộp thoại khác (xác nhận mốc, mời đăng bài…) thì thôi, để dịp sau.
            if (document.querySelector("dialog[open]")) return;
            snoozePrompt();
            const variant = support === "ok" ? "ask" : "ios";
            track("push_prompt_shown", { moment, variant });
            setMode(variant);
          }, DELAY_MS[moment] ?? 1500);
        } catch {
          // Không hỏi được máy chủ: bỏ qua lần này.
        } finally {
          busy.current = false;
        }
      })();
    };
    window.addEventListener(VALUE_MOMENT_EVENT, on);
    return () => {
      window.removeEventListener(VALUE_MOMENT_EVENT, on);
      window.clearTimeout(timer);
    };
  }, [qc, trpc]);

  async function accept() {
    if (!key.current) return;
    setWorking(true);
    const r = await requestAndSubscribe(key.current);
    if (r.status === "granted") {
      try {
        await subscribe.mutateAsync(r.sub);
        track("push_granted", { from: "prompt" });
        toast("Đã bật thông báo");
      } catch {
        toast("Chưa bật được thông báo. Thử lại trong Cài đặt nhé.", "error");
      }
    } else if (r.status === "denied") {
      track("push_denied", { from: "prompt" });
    } else {
      toast("Chưa bật được thông báo. Thử lại trong Cài đặt nhé.", "error");
    }
    setWorking(false);
    setMode(null);
  }

  const ios = last.current === "ios";
  return (
    <Sheet open={mode !== null} onClose={() => setMode(null)} title={ios ? "Nhận thông báo trên iPhone" : "Bật thông báo nhé?"}>
      <div className="flex flex-col items-center gap-3 pt-1 text-center">
        <BellArt size={132} className="text-muted" />
        {ios ? (
          <IosInstallSteps />
        ) : (
          <p className="max-w-[30ch] text-body text-text text-pretty">Có người xem video hay lưu mẹo của bạn là báo liền.</p>
        )}
        <div className="mt-2 flex w-full flex-col gap-1.5">
          {ios ? (
            <Button className="w-full" onClick={() => setMode(null)}>
              Đã hiểu
            </Button>
          ) : (
            <>
              <Button className="w-full" disabled={working} onClick={accept}>
                Bật thông báo
              </Button>
              <Button variant="ghost" size="md" className="w-full" onClick={() => setMode(null)}>
                Để sau
              </Button>
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** iPhone / iPad: push chỉ chạy khi đã thêm vào màn hình chính. Hai bước bằng icon, đọc trong một nhịp. */
export function IosInstallSteps({ className = "" }: { className?: string }) {
  return (
    <ol className={`flex w-full flex-col gap-2 text-left text-text ${className}`} aria-label="Cài lên màn hình chính">
      <li className="flex min-h-11 items-center gap-3 rounded-ctl bg-surface-2 px-3">
        <Share size={20} className="shrink-0 text-accent" aria-hidden />
        <span className="text-body">
          Bấm <b className="font-bold">Chia sẻ</b> trong Safari
        </span>
      </li>
      <li className="flex min-h-11 items-center gap-3 rounded-ctl bg-surface-2 px-3">
        <SquarePlus size={20} className="shrink-0 text-accent" aria-hidden />
        <span className="text-body">
          Chọn <b className="font-bold">Thêm vào Màn hình chính</b>
        </span>
      </li>
    </ol>
  );
}

/** Đặt ở màn vừa mang lại một điều đáng nhớ (vd. màn lên cấp của chính chủ) để mời bật thông báo đúng lúc. */
export function ValueMomentMark({ kind }: { kind: ValueMoment }) {
  useEffect(() => {
    // Hiệu ứng của trang con chạy trước khi PushPromptHost kịp lắng nghe → báo trễ một nhịp.
    const t = window.setTimeout(() => valueMoment(kind), 400);
    return () => window.clearTimeout(t);
  }, [kind]);
  return null;
}
