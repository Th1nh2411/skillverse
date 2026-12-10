"use client";
import { MailCheck, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { GoogleMark, GoogleOneTap } from "@/components/google-one-tap";
import { InAppBanner } from "@/components/inapp-banner";
import { Button, ButtonLink } from "@/components/ui/button";
import { markEmailLoginStart, markLoginStart } from "@/lib/analytics";
import { verifyEmailCode } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { signInEmail, signInFacebook, signInGoogle, signInZalo } from "./actions";

/** Email và đích đến chỉ giữ trong sessionStorage của tab này (không lên URL) để màn nhập mã dùng lại. */
const EMAIL_KEY = "sv.login.email";
const NEXT_KEY = "sv.login.next";
const CODE_LEN = 6;

function ssGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function ssSet(key: string, value: string): boolean {
  try {
    window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    // Không lưu được: màn nhập mã sẽ chỉ nhắc mở link trong email.
    return false;
  }
}
const noop = () => () => undefined;

export function LoginForm({
  next,
  sent,
  error,
  googleEnabled,
  facebookEnabled = false,
  zaloEnabled = false,
  googleClientId,
  devHandles,
}: {
  next: string;
  sent: boolean;
  error: boolean;
  googleEnabled: boolean;
  /** D113: nút chỉ hiện khi server có khóa của nhà cung cấp. */
  facebookEnabled?: boolean;
  zaloEnabled?: boolean;
  googleClientId: string | null;
  devHandles: { handle: string; name: string }[];
}) {
  // Sau khi gửi email, Auth.js đưa về /login không kèm `next` → lấy lại từ sessionStorage.
  const storedNext = useSyncExternalStore(noop, () => ssGet(NEXT_KEY), () => null);
  const target = sent ? safeNext(storedNext, next) : next;

  return (
    <>
      <InAppBanner action="login" className="mt-6" />
      {sent ? (
        <CodeStep next={target} />
      ) : (
        <div className="mt-8 flex flex-col gap-4">
          {error ? (
            <p role="alert" className="flex items-start gap-2 text-sm text-danger">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" aria-hidden />
              Không đăng nhập được. Thử lại hoặc dùng cách khác.
            </p>
          ) : null}

          {googleEnabled ? (
            <form action={signInGoogle} onSubmit={() => markLoginStart("google")}>
              <input type="hidden" name="next" value={next} />
              <Button type="submit" className="w-full">
                <GoogleMark />
                Tiếp tục với Google
              </Button>
            </form>
          ) : null}
          {zaloEnabled || facebookEnabled ? (
            <div className={zaloEnabled && facebookEnabled ? "grid grid-cols-2 gap-2.5" : "flex flex-col"}>
              {zaloEnabled ? (
                <form action={signInZalo} onSubmit={() => markLoginStart("zalo")}>
                  <input type="hidden" name="next" value={next} />
                  <Button type="submit" variant="secondary" className="w-full" aria-label="Tiếp tục với Zalo" data-login="zalo">
                    <ProviderMark letter="Z" color="#0068ff" />
                    Zalo
                  </Button>
                </form>
              ) : null}
              {facebookEnabled ? (
                <form action={signInFacebook} onSubmit={() => markLoginStart("facebook")}>
                  <input type="hidden" name="next" value={next} />
                  <Button type="submit" variant="secondary" className="w-full" aria-label="Tiếp tục với Facebook" data-login="facebook">
                    <ProviderMark letter="f" color="#1877f2" />
                    Facebook
                  </Button>
                </form>
              ) : null}
            </div>
          ) : null}

          <form
            action={signInEmail}
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              const email = new FormData(e.currentTarget).get("email");
              const saved = typeof email === "string" && ssSet(EMAIL_KEY, email.trim());
              ssSet(NEXT_KEY, next);
              // Một lần gửi email = một login_start; nhập mã sau đó không gửi thêm (xem lib/analytics).
              markEmailLoginStart(saved);
            }}
          >
            <input type="hidden" name="next" value={next} />
            <label htmlFor="email" className="text-meta font-semibold text-muted">
              Email
            </label>
            <div className="flex gap-2">
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                placeholder="ban@email.com"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                className="min-h-[52px] min-w-0 flex-1 field px-4"
              />
              <Button type="submit" variant={googleEnabled ? "secondary" : "primary"} className="shrink-0">
                Gửi mã
              </Button>
            </div>
          </form>
          {googleClientId ? <GoogleOneTap clientId={googleClientId} next={next} /> : null}
        </div>
      )}

      {devHandles.length > 0 ? (
        <section aria-labelledby="dev-login" className="mt-auto flex flex-col gap-2 border-t border-dashed border-border pt-5">
          <h2 id="dev-login" className="text-meta font-semibold text-muted">
            Đăng nhập thử (dev)
          </h2>
          <div className="flex flex-wrap gap-2">
            {devHandles.map((u) => (
              <form key={u.handle} action="/api/dev/login" method="post" onSubmit={() => markLoginStart("dev")}>
                <input type="hidden" name="handle" value={u.handle} />
                <input type="hidden" name="next" value={next} />
                <Button type="submit" variant="ghost" size="sm" className="border border-border">
                  {u.name}
                </Button>
              </form>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Màn nhập mã 6 số: tự nhảy ô, dán được cả mã, bàn phím số, tự điền mã từ tin nhắn/email (one-time-code). */
function CodeStep({ next }: { next: string }) {
  const email = useSyncExternalStore(noop, () => ssGet(EMAIL_KEY), () => null);
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: CODE_LEN }, () => ""));
  const [state, setState] = useState<{ kind: "idle" | "checking" | "done" } | { kind: "error"; message: string }>({ kind: "idle" });
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const busy = state.kind === "checking" || state.kind === "done";

  useEffect(() => {
    refs.current[0]?.focus();
  }, [email]);

  async function submit(code: string) {
    if (!email) return;
    setState({ kind: "checking" });
    const r = await verifyEmailCode(email, code);
    if (r.ok) {
      setState({ kind: "done" });
      try {
        window.sessionStorage.removeItem(EMAIL_KEY);
        window.sessionStorage.removeItem(NEXT_KEY);
      } catch {
        // bỏ qua
      }
      window.location.assign(next);
      return;
    }
    setState({ kind: "error", message: r.message });
    setDigits(Array.from({ length: CODE_LEN }, () => ""));
    refs.current[0]?.focus();
  }

  /** Điền `text` (một hay nhiều chữ số) bắt đầu từ ô `from`; đủ 6 số thì gửi luôn. */
  function fill(from: number, text: string) {
    const clean = text.replace(/\D/g, "");
    if (!clean) return;
    const next = [...digits];
    let i = from;
    for (const ch of clean) {
      if (i >= CODE_LEN) break;
      next[i] = ch;
      i += 1;
    }
    setDigits(next);
    if (state.kind === "error") setState({ kind: "idle" });
    refs.current[Math.min(i, CODE_LEN - 1)]?.focus();
    if (next.every((d) => d !== "")) void submit(next.join(""));
  }

  return (
    <div className="mt-8 flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <MailCheck size={24} className="mt-0.5 shrink-0 text-teal" aria-hidden />
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lead font-bold">{email ? "Nhập mã 6 số" : "Mở email để vào"}</h2>
          <p className="text-sm text-muted">{email ? "Link trong email cũng dùng được." : "Bấm link đăng nhập trong email vừa gửi."}</p>
        </div>
      </div>

      {email ? (
        <form
          aria-label="Mã đăng nhập"
          onSubmit={(e) => {
            e.preventDefault();
            if (digits.every((d) => d !== "")) void submit(digits.join(""));
          }}
          className="flex flex-col gap-3"
        >
          <div role="group" aria-label="Mã 6 số" className="flex justify-between gap-2">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                value={d}
                disabled={busy}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                // Ô đầu nhận cả mã khi trình duyệt tự điền; các ô khác một chữ số.
                maxLength={i === 0 ? CODE_LEN : 1}
                aria-label={`Chữ số ${i + 1}`}
                aria-invalid={state.kind === "error"}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "") {
                    const nextDigits = [...digits];
                    nextDigits[i] = "";
                    setDigits(nextDigits);
                    return;
                  }
                  // Gõ đè lên ô đã có số: lấy ký tự mới nhất.
                  fill(i, v.length > 1 && d && v.length === 2 ? v.replace(d, "") || v.slice(-1) : v);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !digits[i] && i > 0) {
                    e.preventDefault();
                    const nextDigits = [...digits];
                    nextDigits[i - 1] = "";
                    setDigits(nextDigits);
                    refs.current[i - 1]?.focus();
                  } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
                  else if (e.key === "ArrowRight" && i < CODE_LEN - 1) refs.current[i + 1]?.focus();
                }}
                onPaste={(e) => {
                  e.preventDefault();
                  fill(0, e.clipboardData.getData("text"));
                }}
                onFocus={(e) => e.currentTarget.select()}
                className={`tabular h-14 w-full min-w-0 max-w-[52px] rounded-ctl field text-center font-display text-title font-extrabold disabled:opacity-60 ${
                  state.kind === "error" ? "border-danger" : ""
                }`}
              />
            ))}
          </div>
          <p aria-live="polite" className={`min-h-5 text-sm ${state.kind === "error" ? "text-danger" : "text-muted"}`}>
            {state.kind === "error" ? state.message : state.kind === "checking" || state.kind === "done" ? "Đang kiểm tra…" : ""}
          </p>
        </form>
      ) : null}

      <ButtonLink href="/login" variant="ghost" size="md" className="-ml-4 self-start text-muted">
        Dùng email khác
      </ButtonLink>
    </div>
  );
}

/** Dấu nhận diện trung tính của nhà cung cấp (không nạp ảnh hay script của bên thứ ba — CSP giữ nguyên, D113). */
function ProviderMark({ letter, color }: { letter: string; color: string }) {
  return (
    <span aria-hidden className="inline-flex size-5 items-center justify-center rounded-full text-[0.75rem] font-extrabold leading-none text-white" style={{ background: color }}>
      {letter}
    </span>
  );
}
