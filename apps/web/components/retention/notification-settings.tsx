"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Mail, Moon, Newspaper, Send, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { InAppBanner } from "@/components/inapp-banner";
import { Button } from "@/components/ui/button";
import { QueryError, Skeleton } from "@/components/ui/misc";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { track } from "@/lib/analytics";
import { useTRPC } from "@/lib/trpc";
import { IosInstallSteps } from "./push-prompt";
import { currentEndpoint, dropLocalSubscription, permission, pushSupport, requestAndSubscribe, type PushSupport } from "./push-client";

type Prefs = RouterOutputs["user"]["notificationPrefs"];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

/**
 * Cài đặt thông báo (D89): ba công tắc + giờ yên lặng + "Gửi thử".
 * Công tắc "Thông báo đẩy" = tùy chọn phía máy chủ (mọi thiết bị) VÀ đăng ký của riêng máy này:
 * bật → hỏi quyền trình duyệt rồi `push.subscribe`; tắt → `push.unsubscribe` + hủy đăng ký trên máy.
 * Máy chủ chưa cấu hình push (`push.publicKey().enabled = false`) → ẩn hẳn phần push.
 */
export function NotificationSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const toast = useToast();
  const prefs = useQuery(trpc.user.notificationPrefs.queryOptions());
  const pk = useQuery(trpc.push.publicKey.queryOptions(undefined, { staleTime: 10 * 60_000 }));
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [deviceOn, setDeviceOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    setSupport(pushSupport());
    void currentEndpoint().then((e) => setDeviceOn(e !== null && permission() === "granted"));
  }, []);

  const prefsKey = trpc.user.notificationPrefs.queryKey();
  const update = useMutation(
    trpc.user.updateNotificationPrefs.mutationOptions({
      onMutate: async (patch) => {
        await qc.cancelQueries({ queryKey: prefsKey });
        const before = qc.getQueryData(prefsKey);
        if (before) {
          qc.setQueryData(prefsKey, {
            ...before,
            ...(patch.emailActivity !== undefined ? { emailActivity: patch.emailActivity } : {}),
            ...(patch.emailDigest !== undefined ? { emailDigest: patch.emailDigest } : {}),
            ...(patch.pushEnabled !== undefined ? { pushEnabled: patch.pushEnabled } : {}),
            ...(patch.quietHours !== undefined ? { quietHours: patch.quietHours } : {}),
          });
        }
        return { before };
      },
      onError: (e, _patch, ctx) => {
        if (ctx?.before) qc.setQueryData(prefsKey, ctx.before);
        toast(e.message || "Chưa lưu được. Thử lại nhé.", "error");
      },
      onSuccess: (next) => qc.setQueryData(prefsKey, next),
    }),
  );
  const subscribe = useMutation(trpc.push.subscribe.mutationOptions());
  const unsubscribe = useMutation(trpc.push.unsubscribe.mutationOptions());
  const test = useMutation(
    trpc.push.test.mutationOptions({
      onSuccess: (r) =>
        r.sent > 0 ? toast("Đã gửi. Xem thử nhé") : toast("Máy này chưa nhận được. Bật lại thông báo đẩy rồi thử nhé.", "error"),
      onError: (e) => toast(e.message || "Chưa gửi được. Thử lại nhé.", "error"),
    }),
  );

  if (prefs.isPending) {
    return (
      <div className="flex flex-col gap-2 px-5 pt-4">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  }
  if (prefs.error || !prefs.data) {
    return (
      <div className="px-5 pt-4">
        <QueryError onRetry={() => prefs.refetch()} />
      </div>
    );
  }
  const p: Prefs = prefs.data;
  const pushAvailable = Boolean(pk.data?.enabled && pk.data.publicKey);
  const pushOn = p.pushEnabled && deviceOn;
  const quiet = p.quietHours ?? p.defaultQuietHours;

  async function turnPushOn() {
    const key = pk.data?.publicKey;
    if (!key) return;
    if (support === "ios-install") return setIosHelp(true);
    if (support !== "ok") return toast("Trình duyệt này chưa nhận được thông báo đẩy.", "error");
    if (permission() === "denied") return toast("Thông báo đang bị chặn. Mở cài đặt trang của trình duyệt để cho phép lại.", "error");
    setBusy(true);
    const r = await requestAndSubscribe(key);
    if (r.status === "granted") {
      try {
        await subscribe.mutateAsync(r.sub);
        if (!p.pushEnabled) await update.mutateAsync({ pushEnabled: true });
        setDeviceOn(true);
        track("push_granted", { from: "settings" });
      } catch {
        toast("Chưa bật được thông báo. Thử lại nhé.", "error");
      }
    } else if (r.status === "denied") {
      track("push_denied", { from: "settings" });
      toast("Bạn chưa cho phép thông báo trên trình duyệt.", "error");
    } else {
      toast("Chưa bật được thông báo. Thử lại nhé.", "error");
    }
    setBusy(false);
  }

  async function turnPushOff() {
    setBusy(true);
    setDeviceOn(false);
    const endpoint = await dropLocalSubscription();
    if (endpoint) await unsubscribe.mutateAsync({ endpoint }).catch(() => undefined);
    await update.mutateAsync({ pushEnabled: false }).catch(() => undefined);
    setBusy(false);
  }

  return (
    <div className="flex flex-col px-5 pt-3">
      {p.hasEmail ? (
        <>
          <SwitchRow
            icon={Mail}
            label="Email hoạt động"
            hint="Có người xem video, lưu mẹo, bình luận"
            checked={p.emailActivity}
            onChange={(v) => update.mutate({ emailActivity: v })}
          />
          <SwitchRow
            icon={Newspaper}
            label="Bản tin tuần"
            hint="Chủ nhật, theo kỹ năng bạn chọn"
            checked={p.emailDigest}
            onChange={(v) => update.mutate({ emailDigest: v })}
          />
        </>
      ) : (
        // Tài khoản Zalo / Facebook không có email (D114): không có gì để bật, chỉ nói ngắn gọn vì sao.
        <p data-no-email className="flex min-h-14 items-center gap-3 border-b border-border py-2 text-sm text-muted">
          <Mail size={20} className="shrink-0" aria-hidden />
          Tài khoản này chưa có email nên bạn nhận tin qua thông báo trong ứng dụng.
        </p>
      )}
      {support === "inapp" && pushAvailable ? <InAppBanner action="install" className="my-2" /> : null}
      {pushAvailable && support !== "inapp" ? (
        <>
          <SwitchRow
            icon={BellRing}
            label="Thông báo đẩy"
            hint="Trên máy này"
            checked={pushOn}
            disabled={busy}
            onChange={(v) => void (v ? turnPushOn() : turnPushOff())}
          />
          {pushOn ? (
            <>
              <div className="flex min-h-14 items-center gap-3 border-b border-border py-2">
                <Moon size={20} className="shrink-0 text-muted" aria-hidden />
                <span className="flex-1 text-body font-semibold" id="quiet-label">
                  Giờ yên lặng
                </span>
                <div role="group" aria-labelledby="quiet-label" className="tabular flex items-center gap-1.5">
                  <HourSelect
                    label="Giờ yên lặng bắt đầu"
                    value={quiet.startHour}
                    onChange={(startHour) => update.mutate({ quietHours: { startHour, endHour: quiet.endHour } })}
                  />
                  <span aria-hidden className="text-muted">
                    –
                  </span>
                  <HourSelect
                    label="Giờ yên lặng kết thúc"
                    value={quiet.endHour}
                    onChange={(endHour) => update.mutate({ quietHours: { startHour: quiet.startHour, endHour } })}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 pt-3">
                {p.quietHours ? (
                  <Button variant="ghost" size="sm" className="-ml-3" onClick={() => update.mutate({ quietHours: null })}>
                    Về mặc định {hh(p.defaultQuietHours.startHour)}–{hh(p.defaultQuietHours.endHour)}
                  </Button>
                ) : (
                  <span />
                )}
                <Button variant="secondary" size="md" disabled={test.isPending} onClick={() => test.mutate()}>
                  <Send size={17} aria-hidden />
                  Gửi thử
                </Button>
              </div>
            </>
          ) : null}
        </>
      ) : null}
      <Sheet open={iosHelp} onClose={() => setIosHelp(false)} title="Nhận thông báo trên iPhone">
        <IosInstallSteps className="pt-2" />
      </Sheet>
    </div>
  );
}

function SwitchRow({
  icon: Icon,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-16 w-full items-center gap-3 border-b border-border py-2 text-left disabled:opacity-60"
    >
      <Icon size={20} className="shrink-0 text-muted" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-semibold">{label}</span>
        {hint ? <span className="truncate text-meta text-muted">{hint}</span> : null}
      </span>
      <span
        aria-hidden
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${
          checked ? "bg-honey shadow-[inset_0_0_0_1px_var(--color-honey-edge)]" : "bg-surface-3 outline outline-1 outline-border-strong"
        }`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full transition-transform duration-200 ease-[var(--ease-out)] ${
            checked ? "translate-x-[18px] bg-on-honey" : "translate-x-0.5 bg-text"
          }`}
        />
      </span>
    </button>
  );
}

function HourSelect({ label, value, onChange }: { label: string; value: number; onChange: (h: number) => void }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="field min-h-11 rounded-ctl px-2 text-[1rem] font-semibold"
    >
      {HOURS.map((h) => (
        <option key={h} value={h}>
          {hh(h)}
        </option>
      ))}
    </select>
  );
}
