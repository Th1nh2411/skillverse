"use client";
import { useMutation } from "@tanstack/react-query";
import { Bookmark, Cake, Check, Mail, MessageCircle, Sprout, UserPlus, Video } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { signInGoogle } from "@/app/login/actions";
import { GoogleMark, GoogleOneTap } from "@/components/google-one-tap";
import { InAppBanner } from "@/components/inapp-banner";
import { Button, ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { markLoginStart, track } from "@/lib/analytics";
import { ageErrorOf, birthYears, type AgeBand } from "@/lib/age";
import { clearGuest, markWallSeen, readGuest } from "@/lib/guest-progress";
import { loginHref, safeNext } from "@/lib/safe-next";
import { useTRPC } from "@/lib/trpc";

export type Viewer = {
  signedIn: boolean;
  onboarded: boolean;
  ageBand: AgeBand;
  /** Client id của Google Identity Services; null = không bật One Tap. */
  googleClientId: string | null;
  googleEnabled: boolean;
};

/** Vì sao mời đăng nhập: quyết định dòng ngữ cảnh trong sheet. */
export type WallReason = "progress" | "save" | "verify" | "comment" | "follow" | "message" | "cheer" | "report";

const REASON: Record<WallReason, { text: string; Icon: typeof Bookmark }> = {
  progress: { text: "Mốc bạn vừa xong đang lưu tạm trên máy này.", Icon: Sprout },
  save: { text: "Đăng nhập để lưu lại và xem sau.", Icon: Bookmark },
  verify: { text: "Đăng nhập để quay video và nhờ mọi người xác nhận.", Icon: Video },
  comment: { text: "Đăng nhập để bình luận.", Icon: MessageCircle },
  follow: { text: "Đăng nhập để theo dõi.", Icon: UserPlus },
  message: { text: "Đăng nhập để nhắn tin.", Icon: MessageCircle },
  cheer: { text: "Đăng nhập để cổ vũ.", Icon: Sprout },
  report: { text: "Đăng nhập để báo cáo.", Icon: Sprout },
};

type Gate = {
  viewer: Viewer;
  /** Đã đăng nhập → true. Chưa → mở sheet "Giữ tiến độ của bạn" kèm dòng ngữ cảnh, trả false. */
  requireAccount: (reason: WallReason) => boolean;
  /** Người dưới 16 tuổi: ẩn lối vào đăng bài / bình luận / nhắn tin / duyệt. */
  under16: boolean;
  /** Lỗi AGE_REQUIRED / AGE_RESTRICTED từ máy chủ → mở sheet phù hợp, trả true (đã xử lý). */
  handleAgeError: (e: unknown) => boolean;
};

const GUEST: Viewer = { signedIn: false, onboarded: false, ageBand: null, googleClientId: null, googleEnabled: false };
const Ctx = createContext<Gate>({
  viewer: GUEST,
  requireAccount: () => false,
  under16: false,
  handleAgeError: () => false,
});

export function useGate() {
  return useContext(Ctx);
}

const AGE_EVENT = "sv:age-error";
/** Giới hạn của `milestone.syncGuest` (D79: skillLevelIds ≤ 20). */
const SYNC_CHUNK = 20;

/** Gọi từ MutationCache (nằm ngoài GateProvider): báo lỗi tuổi để sheet hiện ngay tại màn đang đứng. */
export function reportAgeError(e: unknown): void {
  const kind = ageErrorOf(e);
  if (kind && typeof window !== "undefined") window.dispatchEvent(new CustomEvent(AGE_EVENT, { detail: kind }));
}

export function GateProvider({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const [wall, setWall] = useState<WallReason | null>(null);
  const [age, setAge] = useState<"required" | "restricted" | null>(null);

  const requireAccount = useCallback(
    (reason: WallReason) => {
      if (viewer.signedIn) return true;
      setWall(reason);
      track("signup_wall_shown", { reason });
      return false;
    },
    [viewer.signedIn],
  );

  const handleAgeError = useCallback((e: unknown) => {
    const kind = ageErrorOf(e);
    if (!kind) return false;
    setAge(kind);
    return true;
  }, []);

  useEffect(() => {
    const on = (e: Event) => {
      const kind = (e as CustomEvent<unknown>).detail;
      if (kind === "required" || kind === "restricted") setAge(kind);
    };
    window.addEventListener(AGE_EVENT, on);
    return () => window.removeEventListener(AGE_EVENT, on);
  }, []);

  const value = useMemo<Gate>(
    () => ({ viewer, requireAccount, under16: viewer.ageBand === "u16", handleAgeError }),
    [viewer, requireAccount, handleAgeError],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {viewer.signedIn ? (
        <>
          <AfterLogin onboarded={viewer.onboarded} />
          <AgeSheet mode={age} onClose={() => setAge(null)} onBand={(b) => setAge(b === "u16" ? "restricted" : null)} />
        </>
      ) : (
        <SoftWall reason={wall} viewer={viewer} onClose={() => setWall(null)} />
      )}
    </Ctx.Provider>
  );
}

/** Sheet mềm, đóng được: "Giữ tiến độ của bạn". Nút từ chối là "Để sau" kín đáo. */
function SoftWall({ reason, viewer, onClose }: { reason: WallReason | null; viewer: Viewer; onClose: () => void }) {
  const pathname = usePathname();
  const next = safeNext(pathname);
  const open = reason !== null;
  // Giữ nội dung cuối trong lúc sheet đóng lại.
  const last = useRef<WallReason>("progress");
  if (reason) last.current = reason;
  const { text, Icon } = REASON[last.current];

  useEffect(() => {
    if (open) markWallSeen();
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="Giữ tiến độ của bạn">
      <p className="flex items-start gap-2.5 pt-1 text-body leading-snug text-text">
        <Icon size={19} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        {text}
      </p>
      <InAppBanner action="login" className="mt-3" />
      <div className="flex flex-col gap-2.5 pt-4">
        {viewer.googleEnabled ? (
          <form action={signInGoogle} onSubmit={() => markLoginStart("google")}>
            <input type="hidden" name="next" value={next} />
            <Button type="submit" className="w-full">
              <GoogleMark />
              Tiếp tục với Google
            </Button>
          </form>
        ) : null}
        <ButtonLink href={loginHref(next)} variant={viewer.googleEnabled ? "secondary" : "primary"} className="w-full">
          <Mail size={18} aria-hidden />
          Đăng nhập
        </ButtonLink>
        <button
          type="button"
          onClick={onClose}
          className="pressable mx-auto inline-flex min-h-11 items-center rounded-ctl px-4 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text"
        >
          Để sau
        </button>
      </div>
      {open && viewer.googleClientId ? <GoogleOneTap clientId={viewer.googleClientId} next={next} /> : null}
    </Sheet>
  );
}

/**
 * Chạy một lần sau khi có phiên và đã onboarding xong: đồng bộ các mốc khách đã đánh dấu
 * (`milestone.syncGuest`) rồi xóa dữ liệu tạm trên máy.
 */
function AfterLogin({ onboarded }: { onboarded: boolean }) {
  const trpc = useTRPC();
  const router = useRouter();
  const toast = useToast();
  const sync = useMutation(trpc.milestone.syncGuest.mutationOptions());
  const started = useRef(false);

  const { mutateAsync } = sync;
  useEffect(() => {
    if (!onboarded || started.current) return;
    // Mốc thấp trước: máy chủ áp theo thứ tự cấp trong từng lần gọi, nên các lô cũng phải đi từ thấp lên cao.
    const ids = [...readGuest().ticks].sort((a, b) => a.level - b.level).map((t) => t.id);
    if (ids.length === 0) return;
    started.current = true;
    void (async () => {
      let applied = 0;
      try {
        // `milestone.syncGuest` nhận tối đa SYNC_CHUNK id mỗi lần → chia lô, gửi lần lượt.
        for (let i = 0; i < ids.length; i += SYNC_CHUNK) {
          const r = await mutateAsync({ skillLevelIds: ids.slice(i, i + SYNC_CHUNK) });
          applied += r.applied;
        }
        clearGuest();
      } catch {
        // Lỗi mạng giữa chừng: giữ nguyên dữ liệu trên máy, lần mở sau thử lại (mốc đã áp bị máy chủ lặng lẽ bỏ qua).
        started.current = false;
      }
      if (applied > 0) {
        toast(`Đã giữ ${applied} mốc của bạn`);
        router.refresh();
      }
    })();
  }, [onboarded, mutateAsync, toast, router]);

  return null;
}

/** Hỏi năm sinh (trung tính, một câu) hoặc giải thích nhẹ nhàng khi chưa đủ 16 tuổi. */
function AgeSheet({
  mode,
  onClose,
  onBand,
}: {
  mode: "required" | "restricted" | null;
  onClose: () => void;
  onBand: (band: AgeBand) => void;
}) {
  const last = useRef<"required" | "restricted">("required");
  if (mode) last.current = mode;
  const shown = last.current;
  return (
    <Sheet open={mode !== null} onClose={onClose} title={shown === "required" ? "Bạn sinh năm nào?" : "Phần này mở khi bạn đủ 16 tuổi"}>
      {shown === "required" ? (
        <BirthYearForm onDone={onBand} />
      ) : (
        <>
          <p className="flex items-start gap-2.5 pt-1 text-body leading-snug text-text">
            <Sprout size={19} className="mt-0.5 shrink-0 text-teal" aria-hidden />
            Bạn vẫn học, đánh dấu mốc và lưu thoải mái.
          </p>
          <p className="pt-2">Đăng video, bình luận và nhắn tin sẽ mở khi bạn đủ 16 tuổi.</p>
          <Button variant="secondary" className="mt-4 w-full" onClick={onClose}>
            Đã hiểu
          </Button>
        </>
      )}
    </Sheet>
  );
}

/**
 * Chọn năm sinh: một câu hỏi trung tính, không gợi ý ngưỡng tuổi. Chỉ nhóm tuổi được lưu.
 * Dùng trong onboarding (bước riêng) và trong sheet khi máy chủ trả AGE_REQUIRED.
 */
export function BirthYearForm({ onDone, submitLabel = "Xong" }: { onDone: (band: AgeBand) => void; submitLabel?: string }) {
  const trpc = useTRPC();
  const router = useRouter();
  const [year, setYear] = useState("");
  // Form này có thể xuất hiện hai lần trên một trang (bước onboarding + sheet tuổi đang đóng) → id phải riêng.
  const fieldId = useId();
  const years = useMemo(() => birthYears(new Date().getFullYear()), []);
  const save = useMutation(
    trpc.user.setBirthYear.mutationOptions({
      onSuccess: (r) => {
        router.refresh();
        onDone(r.ageBand);
      },
    }),
  );
  return (
    <form
      className="flex flex-col gap-3 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (year) save.mutate({ year: Number(year) });
      }}
    >
      <p className="flex items-start gap-2.5 text-sm leading-snug">
        <Cake size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        Để nội dung hợp với tuổi của bạn. Chỉ nhóm tuổi được lưu.
      </p>
      <label htmlFor={fieldId} className="sr-only">
        Năm sinh
      </label>
      <select
        id={fieldId}
        name="year"
        required
        value={year}
        onChange={(e) => setYear(e.target.value)}
        autoComplete="bday-year"
        className="tabular min-h-[52px] w-full field px-4 text-lead font-semibold"
      >
        <option value="" disabled>
          Chọn năm
        </option>
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
      {save.error ? (
        <p role="alert" className="text-sm text-danger">
          {save.error.message || "Chưa lưu được. Thử lại nhé."}
        </p>
      ) : null}
      <Button type="submit" disabled={!year || save.isPending} className="w-full">
        <Check size={18} strokeWidth={3} aria-hidden />
        {save.isPending ? "Đang lưu…" : submitLabel}
      </Button>
    </form>
  );
}
