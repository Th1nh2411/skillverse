"use client";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Footprints,
  Heart,
  Lightbulb,
  Link2Off,
  Share2,
  ShieldCheck,
  Sprout,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { track } from "@/lib/analytics";
import { skillIcon } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";
import { HighlightArt } from "./recap-art";
import { highlightLine, STAT_LABEL, type RecapStatKey } from "./recap-copy";

type Recap = RouterOutputs["recap"]["month"];

/**
 * Tổng kết tháng / năm của tôi: vuốt ngang từng trang, mỗi trang một con số lớn + icon + nhãn 1–3 từ.
 * Cuộn bằng scroll-snap gốc của trình duyệt (vuốt, bàn phím, trình đọc màn hình đều dùng được); hai nút mũi tên cho chuột.
 * Trang nào toàn số 0 thì bỏ, nên tháng yên ắng chỉ còn bìa + lời chào.
 */
export function RecapDeck({ recap }: { recap: Recap }) {
  const yearly = recap.month === null;
  const slides: { key: string; label: string; node: ReactNode }[] = [
    {
      key: "cover",
      label: recap.monthLabel,
      node: (
        <Slide>
          <HighlightArt highlight={recap.highlight} size={210} className="text-muted" />
          <p className="font-display text-display font-extrabold">{recap.monthLabel}</p>
          <p className="max-w-[22ch] font-hand text-lead text-text text-pretty">{highlightLine(recap.highlight, yearly)}</p>
        </Slide>
      ),
    },
  ];
  if (recap.milestonesDone > 0 || recap.verified > 0) {
    slides.push({
      key: "milestones",
      label: "Mốc",
      node: (
        <Slide>
          <Big icon={Flag} value={recap.milestonesDone} stat="milestonesDone" />
          {recap.verified > 0 ? <Small icon={ShieldCheck} value={recap.verified} stat="verified" tone="teal" /> : null}
        </Slide>
      ),
    });
  }
  if (recap.practicedWeeks > 0) {
    slides.push({
      key: "rhythm",
      label: "Nhịp tuần",
      node: (
        <Slide>
          <Big icon={Sprout} value={recap.practicedWeeks} stat="practicedWeeks" />
          {recap.practiceCheckins > 0 ? <Small icon={Footprints} value={recap.practiceCheckins} stat="practiceCheckins" /> : null}
        </Slide>
      ),
    });
  }
  if (recap.tipsPosted > 0 || recap.savesReceived > 0 || recap.likesReceived > 0) {
    slides.push({
      key: "tips",
      label: "Mẹo",
      node: (
        <Slide>
          <Big icon={Lightbulb} value={recap.tipsPosted} stat="tipsPosted" />
          <div className="flex gap-6">
            <Small icon={Bookmark} value={recap.savesReceived} stat="savesReceived" />
            <Small icon={Heart} value={recap.likesReceived} stat="likesReceived" />
          </div>
        </Slide>
      ),
    });
  }
  if (recap.topSkill) {
    const Icon = skillIcon(recap.topSkill.slug);
    slides.push({
      key: "skill",
      label: "Kỹ năng nổi bật",
      node: (
        <Slide>
          <span className="edge-stitch flex size-28 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Icon size={52} strokeWidth={1.8} aria-hidden />
          </span>
          <p className="flex flex-col items-center gap-1">
            <span className="text-meta font-semibold text-muted">Luyện nhiều nhất</span>
            <Link href={`/skills/${recap.topSkill.slug}`} className="font-display text-display font-extrabold text-balance">
              {recap.topSkill.name}
            </Link>
          </p>
          {recap.newSkillsStarted > 0 ? <Small icon={Sprout} value={recap.newSkillsStarted} stat="newSkillsStarted" prefix="+" /> : null}
        </Slide>
      ),
    });
  }
  slides.push({
    key: "share",
    label: "Chia sẻ",
    node: (
      <Slide>
        <HighlightArt highlight={recap.highlight} size={150} className="text-muted" />
        <ShareBlock recap={recap} />
      </Slide>
    ),
  });

  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = slides.length;

  // Trang đang cuộn tới (bấm mũi tên liên tiếp khi còn đang trượt thì cộng dồn, không giẫm lên nhau).
  const pending = useRef<number | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
        if (pending.current === i) pending.current = null;
        setIndex(i);
      });
    };
    el.addEventListener("scroll", on, { passive: true });
    return () => {
      el.removeEventListener("scroll", on);
      cancelAnimationFrame(raf);
    };
  }, []);

  const step = useCallback(
    (delta: number) => {
      const el = scroller.current;
      if (!el) return;
      const from = pending.current ?? Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
      const to = Math.min(count - 1, Math.max(0, from + delta));
      pending.current = to;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ left: to * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
    },
    [count],
  );

  return (
    <section aria-roledescription="carousel" aria-label={`Tổng kết ${recap.monthLabel}`} className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-1 px-5" aria-hidden>
        {slides.map((s, i) => (
          <span key={s.key} className={`h-1 flex-1 rounded-full transition-colors duration-200 ${i <= index ? "bg-accent" : "bg-surface-3"}`} />
        ))}
      </div>
      <div
        ref={scroller}
        tabIndex={0}
        className="no-scrollbar mt-3 flex flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-hero outline-offset-[-2px]"
      >
        {slides.map((s, i) => (
          <div
            key={s.key}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1}/${count}: ${s.label}`}
            className="flex w-full shrink-0 snap-center snap-always px-3"
          >
            {s.node}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between px-3 pt-2">
        <NavButton label="Trang trước" icon={ChevronLeft} disabled={index === 0} onClick={() => step(-1)} />
        <span className="tabular text-meta font-semibold text-muted" aria-live="polite">
          {index + 1}/{count}
        </span>
        <NavButton label="Trang sau" icon={ChevronRight} disabled={index >= count - 1} onClick={() => step(1)} />
      </div>
    </section>
  );
}

function Slide({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full flex-col items-center justify-center gap-5 rounded-hero border border-border bg-surface bg-dotgrid px-5 py-8 text-center">
      {children}
    </div>
  );
}

function Big({ icon: Icon, value, stat }: { icon: LucideIcon; value: number; stat: RecapStatKey }) {
  return (
    <p className="flex flex-col items-center gap-1">
      <Icon size={34} className="text-accent" aria-hidden />
      <span className="tabular font-display text-[5.5rem] font-extrabold leading-none">{value}</span>
      <span className="text-lead font-semibold text-muted">{STAT_LABEL[stat]}</span>
    </p>
  );
}

function Small({
  icon: Icon,
  value,
  stat,
  tone = "accent",
  prefix = "",
}: {
  icon: LucideIcon;
  value: number;
  stat: RecapStatKey;
  tone?: "accent" | "teal";
  prefix?: string;
}) {
  return (
    <p className="flex flex-col items-center gap-0.5">
      <span className={`tabular inline-flex items-center gap-1.5 font-display text-display font-extrabold leading-none ${tone === "teal" ? "text-teal" : "text-text"}`}>
        <Icon size={22} className={tone === "teal" ? "text-teal" : "text-accent"} aria-hidden />
        {prefix}
        {value}
      </span>
      <span className="text-meta text-muted">{STAT_LABEL[stat]}</span>
    </p>
  );
}

function NavButton({ label, icon: Icon, disabled, onClick }: { label: string; icon: LucideIcon; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="pressable inline-flex size-11 items-center justify-center rounded-ctl text-text hover:bg-surface-2 disabled:text-border-strong disabled:hover:bg-transparent"
    >
      <Icon size={22} aria-hidden />
    </button>
  );
}

/** Chia sẻ thẻ tổng kết: tạo mã (chỉ kỳ đã khép) → Web Share / sao chép link công khai; thu hồi được bất cứ lúc nào. */
function ShareBlock({ recap }: { recap: Recap }) {
  const trpc = useTRPC();
  const toast = useToast();
  const [token, setToken] = useState(recap.shareToken);
  const [copied, setCopied] = useState(false);
  const period = { year: recap.year, month: recap.month };
  const create = useMutation(trpc.recap.createShare.mutationOptions());
  const revoke = useMutation(
    trpc.recap.revokeShare.mutationOptions({
      onSuccess: () => {
        setToken(null);
        toast("Đã thu hồi link");
      },
      onError: (e) => toast(e.message || "Chưa thu hồi được. Thử lại nhé.", "error"),
    }),
  );

  async function share() {
    let t = token;
    if (!t) {
      try {
        t = (await create.mutateAsync(period)).token;
        setToken(t);
      } catch (e) {
        // Lỗi tuổi đã có sheet riêng (GateProvider); lỗi khác báo bằng toast.
        const msg = e instanceof Error ? e.message : "";
        if (!/AGE_/.test(msg)) toast(msg || "Chưa tạo được link. Thử lại nhé.", "error");
        return;
      }
    }
    const url = new URL(`/recap/s/${t}`, window.location.origin).toString();
    const title = `Tổng kết ${recap.monthLabel} trên SkillVerse`;
    track("share", { via: typeof navigator.share === "function" ? "native" : "copy", what: "recap" });
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Sao chép link", url);
    }
  }

  if (!recap.complete) {
    return <p className="max-w-[24ch] text-body text-muted text-pretty">{recap.month === null ? "Hết năm" : "Hết tháng"} là chia sẻ được thẻ này.</p>;
  }
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <Button className="w-full" disabled={create.isPending} onClick={share}>
        {copied ? <Check size={20} aria-hidden /> : <Share2 size={20} aria-hidden />}
        <span aria-live="polite">{copied ? "Đã sao chép link" : "Chia sẻ"}</span>
      </Button>
      {token ? (
        <Button variant="ghost" size="md" disabled={revoke.isPending} onClick={() => revoke.mutate(period)}>
          <Link2Off size={17} aria-hidden />
          Thu hồi link
        </Button>
      ) : null}
    </div>
  );
}
