"use client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Check, Flag, Heart, Lightbulb, PlayCircle, ShieldCheck, X, Zap } from "lucide-react";
import { RulesBlock } from "@/components/community/rules-block";
import { errorText, reasonOf } from "@/lib/trpc-error";
import { NotebookArt } from "@/components/illustrations";
import { LevelPatch } from "@/components/ui/level-patch";
import { milestoneName } from "@/lib/milestone";
import { patchOf } from "@/lib/skill-visual";
import type { RouterOutputs } from "@skillverse/api";
import { REPORT_REASON_LABELS, reportReason, type ReportReasonValue } from "@skillverse/validation";
import { BackButton } from "@/components/ui/back-button";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { InfoSheet, Sheet } from "@/components/ui/sheet";
import { useTRPC } from "@/lib/trpc";
import { formatDuration } from "@/lib/video";
import { ReputationChip } from "../reputation-chip";

type Task = RouterOutputs["review"]["task"];

export function ReviewForm({ task }: { task: Task }) {
  const trpc = useTRPC();
  const submit = useMutation(trpc.review.submit.mutationOptions());
  const [marks, setMarks] = useState<Record<string, boolean>>(() =>
    Object.fromEntries((task.myReview?.marks ?? []).map((m) => [m.criterionId, m.met])),
  );
  // D85 "cổ vũ + xác nhận": lời khen (tùy chọn) và một mẹo (bắt buộc khi chưa đạt). Chip gợi ý điền sẵn vào ô chữ.
  const presets = useQuery(trpc.review.feedbackPresets.queryOptions(undefined, { staleTime: 10 * 60_000 }));
  const [praise, setPraise] = useState("");
  const [tip, setTip] = useState("");
  const [tipMissing, setTipMissing] = useState(false);
  const tipRef = useRef<HTMLTextAreaElement>(null);
  const [reported, setReported] = useState(task.reported);

  const marked = task.criteria.filter((c) => marks[c.id] !== undefined).length;
  const single = task.criteria.length === 1 ? task.criteria[0]! : null;
  const patch = patchOf(task.skill);
  const allMarked = marked === task.criteria.length;
  const allPass = allMarked && task.criteria.every((c) => marks[c.id]);

  if (submit.isSuccess) {
    return (
      <Done
        title="Đã gửi phiếu. Cảm ơn bạn đã xem giúp!"
        extra={
          submit.data.xpAwarded > 0 ? (
            <span className="tabular inline-flex items-center gap-1 text-body font-bold text-accent">
              <Zap size={16} aria-hidden />+{submit.data.xpAwarded} XP
            </span>
          ) : null
        }
      />
    );
  }
  if (reported && !task.reported) return <Done title="Đã báo cáo. Biên tập viên sẽ xem." icon="flag" />;

  const closed = !task.canSubmit;
  const failing = allMarked && !allPass;

  function send() {
    if (failing && !tip.trim()) {
      setTipMissing(true);
      tipRef.current?.focus();
      return;
    }
    submit.mutate(
      {
        assignmentId: task.assignmentId,
        verdict: allPass ? "pass" : "fail",
        marks: task.criteria.map((c) => ({ criterionId: c.id, met: Boolean(marks[c.id]) })),
        praise: praise.trim() || undefined,
        tip: failing ? tip.trim() || undefined : undefined,
      },
      {
        onError: (e) => {
          if (reasonOf(e) === "FEEDBACK_REQUIRED") {
            setTipMissing(true);
            tipRef.current?.focus();
          }
        },
      },
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-36">
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback="/review" />
        <h1 className="flex-1 font-display text-title font-extrabold">Duyệt</h1>
        <ReputationChip value={task.reviewerReputation} />
      </header>

      <section className="flex items-center gap-3 px-5 pt-2">
        <LevelPatch
          categorySlug={patch.categorySlug}
          rarity={patch.rarity}
          state="practicing"
          icon={patch.icon}
          size={44}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-meta text-muted">{task.skill.name}</span>
          <h2 className="truncate text-lead font-bold leading-snug">
            <span className="sr-only">Mốc </span>
            {milestoneName(task.levelTitle, task.targetLevel)}
          </h2>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5 text-caption text-muted">
          <span className="tabular inline-flex items-center gap-1">
            <ShieldCheck size={14} className="text-teal" aria-hidden />
            {task.anonymousCode}
            <InfoSheet title="Duyệt ẩn danh" label="Cách chọn người duyệt">
              Bạn được chọn ngẫu nhiên. Người gửi ẩn danh, không phải người bạn theo dõi hay từng gặp gần đây. Chỉ chấm theo việc
              cần làm trong video.
            </InfoSheet>
          </span>
          <span className="tabular">
            {task.votes}/{task.required} phiếu
          </span>
        </div>
      </section>

      <div className="relative mx-5 mt-3 overflow-hidden rounded-card bg-black">
        {task.video ? (
          <video src={task.video.url} controls playsInline preload="metadata" className="aspect-video w-full object-contain" />
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-surface-2 text-muted">
            <PlayCircle size={44} strokeWidth={1.5} aria-hidden />
            <span className="text-meta">Video không còn khả dụng</span>
          </div>
        )}
        {task.durationS ? (
          <span className="tabular pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 text-caption font-semibold text-white">
            {formatDuration(task.durationS)}
          </span>
        ) : null}
      </div>
      {task.caption ? <p className="mx-5 mt-2 text-sm leading-snug text-muted">{task.caption}</p> : null}

      <section aria-labelledby="crit" className="mx-5 mt-5 flex flex-col gap-3">
        {single ? (
          <h2 id="crit" className="text-lead font-bold leading-snug">
            <span className="block text-sm font-semibold text-muted">Video có làm được:</span>
            {single.text}?
          </h2>
        ) : (
          <h2 id="crit" className="text-lead font-bold">
            Video có làm được?
          </h2>
        )}
        {task.criteria.map((c) => {
          const v = marks[c.id];
          return (
            <div
              key={c.id}
              role="group"
              aria-label={c.text}
              className={`flex flex-col gap-2 ${single ? "" : "border-b border-border pb-3 last:border-0"}`}
            >
              {!single ? <span className="text-body leading-snug">{c.text}</span> : null}
              <div className="grid grid-cols-2 gap-2.5">
                <MarkButton big={!!single} disabled={closed} on={v === true} pass onClick={() => setMarks((m) => ({ ...m, [c.id]: true }))} />
                <MarkButton big={!!single} disabled={closed} on={v === false} onClick={() => setMarks((m) => ({ ...m, [c.id]: false }))} />
              </div>
            </div>
          );
        })}
      </section>

      {!closed ? (
        <>
          {allMarked ? (
            <div className="mx-5 mt-5 flex flex-col gap-5">
              {failing ? (
                <FeedbackField
                  id="fb-tip"
                  icon="tip"
                  title="Gợi ý một mẹo"
                  hint="Chưa đạt không sao. Một mẹo nhỏ giúp bạn ấy thử lại."
                  placeholder="Ví dụ: quay gần tay hơn…"
                  presets={presets.data?.tip ?? []}
                  value={tip}
                  onChange={(v) => {
                    setTip(v);
                    if (v.trim()) setTipMissing(false);
                  }}
                  inputRef={tipRef}
                  error={tipMissing ? "Thêm một mẹo để bạn ấy biết thử lại thế nào." : null}
                />
              ) : null}
              <FeedbackField
                id="fb-praise"
                icon="praise"
                title="Cổ vũ"
                placeholder="Một điểm bạn thấy hay…"
                presets={presets.data?.praise ?? []}
                value={praise}
                onChange={setPraise}
              />
              <RulesBlock context="review" />
            </div>
          ) : null}
          {!reported ? <ReportButton assignmentId={task.assignmentId} onReported={() => setReported(true)} /> : null}
        </>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[560px] flex-col gap-2 border-t border-border bg-bg px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
        {submit.error && reasonOf(submit.error) !== "FEEDBACK_REQUIRED" ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(submit.error, "Gửi phiếu không thành công. Thử lại.")}
          </p>
        ) : null}
        {closed ? (
          <p className="flex min-h-[52px] items-center justify-center text-body font-semibold text-muted">
            {task.myReview ? "Bạn đã chấm video này" : task.state === "expired" ? "Lượt duyệt đã hết hạn" : "Lượt duyệt đã đóng"}
          </p>
        ) : (
          <Button
            className="w-full"
            disabled={!allMarked || submit.isPending}
            onClick={send}
          >
            {submit.isPending ? (
              "Đang gửi…"
            ) : !allMarked ? (
              single ? (
                "Chọn kết quả"
              ) : (
                <span className="tabular">
                  Chấm {marked}/{task.criteria.length}
                </span>
              )
            ) : allPass ? (
              "Gửi: Đạt"
            ) : (
              "Gửi: Chưa đạt"
            )}
          </Button>
        )}
      </div>
    </main>
  );
}

function Done({ title, extra, icon }: { title: string; extra?: React.ReactNode; icon?: "flag" }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col gap-4 px-5 pt-[14vh]">
      <EmptyState
        icon={icon === "flag" ? Flag : undefined}
        art={icon === "flag" ? undefined : <NotebookArt size={150} />}
        title={title}
        action={
          <div className="flex flex-col items-center gap-4">
            {extra}
            <ButtonLink href="/review" size="md">
              Duyệt tiếp
            </ButtonLink>
          </div>
        }
      />
    </main>
  );
}

/**
 * Một ô phản hồi: chip gợi ý một chạm (điền sẵn vào ô chữ, sửa được) + ô chữ tự do ≤ 200 ký tự.
 * `icon="tip"`: mẹo (bóng đèn); `icon="praise"`: lời cổ vũ (trái tim).
 */
function FeedbackField({
  id,
  icon,
  title,
  hint,
  placeholder,
  presets,
  value,
  onChange,
  inputRef,
  error,
}: {
  id: string;
  icon: "tip" | "praise";
  title: string;
  hint?: string;
  placeholder: string;
  presets: string[];
  value: string;
  onChange: (v: string) => void;
  inputRef?: React.Ref<HTMLTextAreaElement>;
  error?: string | null;
}) {
  const Icon = icon === "tip" ? Lightbulb : Heart;
  return (
    <div data-feedback-field={icon} className="flex flex-col gap-2">
      <label htmlFor={id} className="flex items-center gap-2 text-body font-bold">
        <Icon size={18} className={icon === "tip" ? "text-accent" : "text-danger"} aria-hidden />
        {title}
      </label>
      {hint ? <p className="-mt-1 text-meta text-muted">{hint}</p> : null}
      {presets.length > 0 ? (
        <div role="group" aria-label={`Gợi ý: ${title}`} className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
          {presets.map((p) => {
            const on = value === p;
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? "" : p)}
                className={`pressable inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-semibold ${
                  on ? "border-accent bg-accent-soft text-accent" : "border-btn-line bg-btn text-text hover:bg-btn-hover"
                }`}
              >
                {p}
              </button>
            );
          })}
        </div>
      ) : null}
      <textarea
        ref={inputRef}
        id={id}
        name={id}
        aria-label={title}
        rows={2}
        maxLength={200}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-err` : undefined}
        placeholder={placeholder}
        className="min-h-[64px] resize-none field px-4 py-2.5"
      />
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function MarkButton({
  on,
  pass,
  big,
  disabled,
  onClick,
}: {
  on: boolean;
  pass?: boolean;
  big?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-ctl px-3 font-semibold transition-colors disabled:opacity-60 ${
        big ? "min-h-14 text-lead" : "min-h-11 text-sm"
      } ${
        on
          ? pass
            ? "bg-teal text-bg"
            : "bg-danger text-bg"
          : "border border-border text-text hover:bg-surface-2"
      }`}
    >
      {pass ? <Check size={big ? 20 : 16} aria-hidden /> : <X size={big ? 20 : 16} aria-hidden />}
      {pass ? "Đạt" : "Chưa đạt"}
    </button>
  );
}

function ReportButton({ assignmentId, onReported }: { assignmentId: string; onReported: () => void }) {
  const trpc = useTRPC();
  const report = useMutation(
    trpc.review.report.mutationOptions({
      onSuccess: () => {
        setOpen(false);
        onReported();
      },
    }),
  );
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReasonValue | null>(null);
  const [details, setDetails] = useState("");

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mx-5 mt-3 inline-flex min-h-11 items-center gap-2 self-start rounded-ctl px-1 text-sm font-semibold text-danger"
      >
        <Flag size={16} aria-hidden />
        Báo cáo
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Báo cáo video">
        <fieldset className="flex flex-col pt-1">
          <legend className="sr-only">Lý do</legend>
          {reportReason.options.map((r) => (
            <label key={r} className="flex min-h-12 cursor-pointer items-center gap-3 text-body text-text">
              <input
                type="radio"
                name="reason"
                value={r}
                checked={reason === r}
                onChange={() => setReason(r)}
                className="size-5 accent-[var(--color-danger)]"
              />
              {REPORT_REASON_LABELS[r]}
            </label>
          ))}
        </fieldset>
        <textarea
          aria-label="Mô tả thêm"
          rows={2}
          maxLength={500}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder={reason === "other" ? "Mô tả ngắn" : "Thêm chi tiết (không bắt buộc)"}
          className="mt-2 w-full resize-none field px-4 py-3"
        />
        {report.error ? (
          <p role="alert" className="pt-2 text-danger">
            {report.error.message || "Gửi không thành công. Thử lại."}
          </p>
        ) : null}
        <Button
          variant="danger"
          className="mt-3 w-full"
          disabled={!reason || (reason === "other" && details.trim().length < 5) || report.isPending}
          onClick={() => reason && report.mutate({ assignmentId, reason, details: details.trim() || undefined })}
        >
          {report.isPending ? "Đang gửi…" : "Gửi báo cáo"}
        </Button>
      </Sheet>
    </>
  );
}
