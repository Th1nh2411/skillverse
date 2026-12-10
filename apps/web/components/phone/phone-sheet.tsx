"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, RotateCw, ShieldCheck, Smartphone } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { normalizeVnPhone, PHONE_CODE_LENGTH } from "@skillverse/validation";
import { useFeatures } from "@/components/features";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { PHONE_EVENT, type PhoneRetry } from "@/lib/phone-gate";
import { useTRPC } from "@/lib/trpc";
import { errorText, reasonOf } from "@/lib/trpc-error";

type Pending = { maskedPhone: string | null; resendAt: Date; attemptsLeft: number | null };

/** Câu ngắn cho từng mã lỗi (D111). Mã sai dùng câu của máy chủ vì có số lần còn lại. */
const PHONE_ERRORS: Record<string, string> = {
  PHONE_CODE_EXPIRED: "Mã đã hết hạn. Gửi mã mới nhé.",
  PHONE_TOO_MANY_ATTEMPTS: "Nhập sai quá nhiều lần. Gửi mã mới nhé.",
  RATE_LIMITED: "Bạn thử hơi nhiều lần. Chờ một lát rồi thử lại.",
  PHONE_TAKEN: "Số này đã dùng cho tài khoản khác. Thử số khác nhé.",
  SMS_FAILED: "Chưa gửi được mã. Thử lại sau nhé.",
  FEATURE_DISABLED: "Phần này đang tạm tắt.",
};

export function phoneErrorText(e: unknown, fallback: string): string {
  const r = reasonOf(e);
  return (r && PHONE_ERRORS[r]) || errorText(e, fallback);
}

/** Số giây còn lại tới `until` (0 khi đã qua), tự đếm lùi mỗi giây. */
function useCountdown(until: Date | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until.getTime() - now) / 1000)) : 0;
}

/**
 * Sheet xác minh số điện thoại dùng chung (D111). Mở khi BẤT KỲ mutation nào lỗi `PHONE_REQUIRED` (xem providers.tsx)
 * hoặc từ Cài đặt. Bước 1: số di động → `phone.start`. Bước 2: mã 6 số → `phone.verify`. Xong thì chạy lại thao tác gốc.
 */
export function PhoneSheetHost() {
  const { phone_verification: enabled } = useFeatures();
  const [open, setOpen] = useState(false);
  const retry = useRef<PhoneRetry>(null);

  useEffect(() => {
    if (!enabled) return;
    const on = (e: Event) => {
      retry.current = (e as CustomEvent<PhoneRetry>).detail ?? null;
      setOpen(true);
    };
    window.addEventListener(PHONE_EVENT, on);
    return () => window.removeEventListener(PHONE_EVENT, on);
  }, [enabled]);

  const done = useCallback(() => {
    setOpen(false);
    const again = retry.current;
    retry.current = null;
    again?.();
  }, []);

  if (!enabled) return null;
  return (
    <Sheet open={open} onClose={() => setOpen(false)} title="Xác minh số điện thoại">
      {open ? <PhoneFlow onVerified={done} manual={retry.current === null} /> : null}
    </Sheet>
  );
}

function PhoneFlow({ onVerified, manual }: { onVerified: () => void; manual: boolean }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const toast = useToast();
  const status = useQuery(trpc.phone.status.queryOptions(undefined, { staleTime: 0 }));
  const [phone, setPhone] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    void qc.invalidateQueries({ queryKey: trpc.phone.status.queryKey() });
    // Không có thao tác để tự chạy lại (mở từ Cài đặt, hoặc luồng nhiều bước) → nói rõ để người dùng bấm lại.
    toast(manual ? "Đã xác minh số điện thoại" : "Đã xác minh. Đang gửi lại…");
    onVerified();
  }, [qc, trpc, toast, onVerified, manual]);

  // Đã xác minh từ trước (ở tab khác) → coi như xong.
  const verified = status.data?.verified === true;
  useEffect(() => {
    if (verified) finish();
  }, [verified, finish]);

  // Lượt đang chờ nhập mã (mở lại sheet giữa chừng) → vào thẳng bước nhập mã.
  const serverPending = status.data?.pending ?? null;
  const current: Pending | null = changing ? null : (pending ?? serverPending);

  if (status.isPending) return <div aria-hidden className="skeleton mt-2 h-[52px]" />;
  if (verified) return null;

  return current ? (
    <CodeStep
      pending={current}
      phone={phone}
      note={note}
      onResent={(p) => {
        setPending(p);
        setNote(null);
      }}
      onChangeNumber={(msg) => {
        setPending(null);
        setChanging(true);
        setNote(msg ?? null);
      }}
      onVerified={finish}
    />
  ) : (
    <PhoneStep
      phone={phone}
      setPhone={setPhone}
      note={note}
      onSent={(p) => {
        setPending(p);
        setChanging(false);
        setNote(null);
      }}
      onVerified={finish}
    />
  );
}

function PhoneStep({
  phone,
  setPhone,
  note,
  onSent,
  onVerified,
}: {
  phone: string;
  setPhone: (v: string) => void;
  note: string | null;
  onSent: (p: Pending) => void;
  onVerified: () => void;
}) {
  const trpc = useTRPC();
  const id = useId();
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(note);
  const valid = normalizeVnPhone(phone) !== null;
  const start = useMutation(
    trpc.phone.start.mutationOptions({
      onSuccess: (r) => onSent({ maskedPhone: r.maskedPhone, resendAt: r.resendAt, attemptsLeft: null }),
      onError: (e) => {
        if (reasonOf(e) === "PHONE_ALREADY_VERIFIED") onVerified();
        else setError(phoneErrorText(e, "Chưa gửi được mã. Thử lại nhé."));
      },
    }),
  );
  const invalid = touched && phone.trim() !== "" && !valid;
  const message = invalid ? "Nhập số di động Việt Nam, ví dụ 0912 345 678." : error;
  return (
    <form
      noValidate
      className="flex flex-col gap-3 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (valid) start.mutate({ phone });
      }}
    >
      <p className="flex items-start gap-2.5 text-sm leading-snug">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-teal" aria-hidden />
        Một lần thôi, để mọi người biết bạn là người thật. Số của bạn không hiện với ai.
      </p>
      <label htmlFor={id} className="sr-only">
        Số di động
      </label>
      <div className="relative">
        <Smartphone size={19} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id={id}
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={24}
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            setError(null);
          }}
          onBlur={() => setTouched(true)}
          aria-invalid={invalid}
          aria-describedby={message ? `${id}-err` : undefined}
          placeholder="0912 345 678"
          className="tabular min-h-[52px] w-full field pl-11 pr-4 text-lead font-semibold"
        />
      </div>
      {message ? (
        <p id={`${id}-err`} role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
      <Button type="submit" disabled={start.isPending || phone.trim() === ""} className="w-full">
        {start.isPending ? "Đang gửi…" : "Gửi mã"}
      </Button>
    </form>
  );
}

function CodeStep({
  pending,
  phone,
  note,
  onResent,
  onChangeNumber,
  onVerified,
}: {
  pending: Pending;
  phone: string;
  note: string | null;
  onResent: (p: Pending) => void;
  onChangeNumber: (message?: string) => void;
  onVerified: () => void;
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(note);
  const [left, setLeft] = useState<number | null>(pending.attemptsLeft);
  const wait = useCountdown(pending.resendAt);

  useEffect(() => {
    input.current?.focus();
  }, []);

  const verify = useMutation(
    trpc.phone.verify.mutationOptions({
      onSuccess: () => onVerified(),
      onError: async (e) => {
        const r = reasonOf(e);
        setCode("");
        if (r === "PHONE_ALREADY_VERIFIED") return onVerified();
        if (r === "PHONE_TAKEN") return onChangeNumber(PHONE_ERRORS.PHONE_TAKEN);
        setError(phoneErrorText(e, "Mã chưa đúng. Thử lại nhé."));
        input.current?.focus();
        if (r === "PHONE_CODE_INVALID") {
          // Số lần còn lại lấy từ máy chủ (bộ đếm tăng trước khi so mã).
          const s = await qc.fetchQuery(trpc.phone.status.queryOptions(undefined, { staleTime: 0 })).catch(() => null);
          setLeft(s?.pending?.attemptsLeft ?? null);
        } else {
          setLeft(null);
        }
      },
    }),
  );
  const resend = useMutation(
    trpc.phone.start.mutationOptions({
      onSuccess: (r) => {
        setError(null);
        setLeft(null);
        setCode("");
        onResent({ maskedPhone: r.maskedPhone, resendAt: r.resendAt, attemptsLeft: null });
        input.current?.focus();
      },
      onError: (e) => {
        if (reasonOf(e) === "PHONE_ALREADY_VERIFIED") onVerified();
        else setError(phoneErrorText(e, "Chưa gửi được mã. Thử lại nhé."));
      },
    }),
  );

  const submit = (value: string) => {
    if (value.length === PHONE_CODE_LENGTH && !verify.isPending) verify.mutate({ code: value });
  };
  // Mở lại sheet giữa chừng thì không còn số gốc trong bộ nhớ → "gửi lại" quay về bước nhập số.
  const canResendHere = normalizeVnPhone(phone) !== null;

  return (
    <form
      noValidate
      className="flex flex-col gap-3 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit(code);
      }}
    >
      <p className="text-sm leading-snug">
        Nhập mã 6 số vừa gửi tới <b className="tabular font-semibold text-text">{pending.maskedPhone ?? "số của bạn"}</b>.
      </p>
      <label htmlFor={id} className="sr-only">
        Mã xác minh
      </label>
      <input
        ref={input}
        id={id}
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={PHONE_CODE_LENGTH}
        value={code}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, "").slice(0, PHONE_CODE_LENGTH);
          setCode(v);
          if (v) setError(null);
          submit(v);
        }}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-msg`}
        placeholder="••••••"
        className="tabular min-h-[56px] w-full field px-4 text-center text-title font-bold tracking-[0.4em]"
      />
      <p id={`${id}-msg`} aria-live="polite" className="min-h-5 text-sm">
        {error ? (
          <span role="alert" className="text-danger">
            {error}
          </span>
        ) : left !== null ? (
          <span className="text-muted">Còn {left} lần thử.</span>
        ) : null}
      </p>
      <Button type="submit" disabled={code.length !== PHONE_CODE_LENGTH || verify.isPending} className="w-full">
        <Check size={18} strokeWidth={3} aria-hidden />
        {verify.isPending ? "Đang kiểm tra…" : "Xác minh"}
      </Button>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChangeNumber()}
          className="pressable -ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-2 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text"
        >
          <ArrowLeft size={16} aria-hidden />
          Đổi số
        </button>
        <button
          type="button"
          disabled={wait > 0 || resend.isPending}
          onClick={() => (canResendHere ? resend.mutate({ phone }) : onChangeNumber())}
          className="pressable tabular -mr-2 inline-flex min-h-11 items-center gap-1.5 rounded-ctl px-2 text-sm font-semibold text-text hover:bg-surface-2 disabled:text-muted"
        >
          <RotateCw size={16} aria-hidden />
          {wait > 0 ? `Gửi lại sau ${wait}s` : "Gửi lại mã"}
        </button>
      </div>
    </form>
  );
}
