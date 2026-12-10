"use client";
import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Flag, ImagePlus, ListOrdered, Plus, Upload, Video, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { tipBody, tipStep, tipTitle } from "@skillverse/validation";
import { CameraRecorder } from "@/components/camera-recorder";
import { RulesBlock } from "@/components/community/rules-block";
import { useGate } from "@/components/gate";
import { InAppBanner } from "@/components/inapp-banner";
import { BackButton } from "@/components/ui/back-button";
import { Button } from "@/components/ui/button";
import { LevelPatch } from "@/components/ui/level-patch";
import { ageErrorOf } from "@/lib/age";
import { capturePoster, compressImage, putBlob } from "@/lib/image";
import { milestoneName } from "@/lib/milestone";
import { skillIcon, type Rarity } from "@/lib/skill-visual";
import { useTRPC } from "@/lib/trpc";
import { errorText, fieldErrorsOf, reasonOf } from "@/lib/trpc-error";
import { baseType, durationLimitLabel, formatDuration, readVideoMeta, type MediaLimits } from "@/lib/video";

export type TipComposerLimits = {
  titleMax: number;
  bodyMax: number;
  maxSteps: number;
  stepMax: number;
  maxPerDay: number;
  image: { maxMb: number; maxBytes: number; allowedTypes: string[] };
  clip: MediaLimits;
};

type Props = {
  limits: TipComposerLimits;
  skill: { id: string; slug: string; name: string; categorySlug: string; rarity: Rarity };
  levels: { skillLevelId: string; level: number; title: string | null }[];
  initialLevelId: string | null;
  /** Sửa mẹo (trong 24 giờ): chỉ chữ, các bước và mốc — không đổi hình / clip. */
  edit?: { id: string; title: string; body: string; steps: string[]; hasMedia: boolean };
};

type Picked =
  | { kind: "image"; blob: Blob; type: string; url: string }
  | { kind: "clip"; file: File; url: string; durationS: number };

type Phase = { kind: "idle" } | { kind: "uploading"; pct: number } | { kind: "saving" };
type Step = { key: number; text: string };

const label = "text-meta font-semibold text-muted";
const mediaBtn =
  "pressable inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-ctl border border-btn-line bg-btn px-2 text-sm font-semibold text-text hover:bg-btn-hover";

export function TipComposer({ limits, skill, levels, initialLevelId, edit }: Props) {
  const router = useRouter();
  const trpc = useTRPC();
  const { handleAgeError } = useGate();
  const ids = useId();
  // Bước giữa của luồng đăng: xác minh số xong không tự chạy lại riêng bước này (D116) — người dùng bấm "Đăng" lại.
  const presign = useMutation(trpc.tip.presignMedia.mutationOptions({ meta: { phoneRetry: false } }));
  const create = useMutation(trpc.tip.create.mutationOptions({ meta: { phoneRetry: false } }));
  const update = useMutation(trpc.tip.update.mutationOptions());

  const [title, setTitle] = useState(edit?.title ?? "");
  const [body, setBody] = useState(edit?.body ?? "");
  const seq = useRef(0);
  const [steps, setSteps] = useState<Step[]>(() => (edit?.steps ?? []).map((text) => ({ key: ++seq.current, text })));
  const [levelId, setLevelId] = useState<string | null>(initialLevelId);
  const [media, setMedia] = useState<Picked | null>(null);
  const [camera, setCamera] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const clipRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const busy = phase.kind !== "idle";
  const dirty = !busy && (title.trim() !== (edit?.title ?? "") || body.trim() !== (edit?.body ?? "") || media !== null);

  useEffect(
    () => () => {
      if (media) URL.revokeObjectURL(media.url);
    },
    [media],
  );

  // Rời trang khi đang viết dở → trình duyệt hỏi lại.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function onImage(f: File | undefined) {
    if (!f) return;
    setNotice(null);
    try {
      const c = await compressImage(f, { maxBytes: limits.image.maxBytes, maxSide: 1600, allowedTypes: limits.image.allowedTypes });
      setMedia({ kind: "image", blob: c.blob, type: c.type, url: URL.createObjectURL(c.blob) });
    } catch (e) {
      setNotice(e instanceof Error && e.message ? e.message : "Không đọc được ảnh này. Thử ảnh khác.");
    }
  }

  async function onClip(f: File | undefined) {
    if (!f) return;
    setNotice(null);
    const url = URL.createObjectURL(f);
    const fail = (msg: string) => {
      URL.revokeObjectURL(url);
      setNotice(msg);
    };
    if (!limits.clip.allowedTypes.includes(baseType(f.type))) return fail("Chỉ nhận clip MP4, WebM hoặc MOV.");
    if (f.size > limits.clip.maxMb * 1024 * 1024) return fail(`Clip tối đa ${limits.clip.maxMb} MB.`);
    try {
      const meta = await readVideoMeta(url);
      if (meta.durationS > limits.clip.maxSeconds) return fail(`Clip tối đa ${durationLimitLabel(limits.clip.maxSeconds)}.`);
      setMedia({ kind: "clip", file: f, url, durationS: meta.durationS });
    } catch {
      fail("Không đọc được clip này. Thử file khác.");
    }
  }

  function validate(): { title: string; body: string; steps: string[] } | null {
    const errs: Record<string, string> = {};
    const t = tipTitle.safeParse(title);
    if (!t.success) errs.title = t.error.issues[0]?.message ?? "Tiêu đề chưa hợp lệ";
    const b = tipBody.safeParse(body);
    if (!b.success) errs.body = b.error.issues[0]?.message ?? "Nội dung chưa hợp lệ";
    const cleanSteps: string[] = [];
    steps.forEach((s) => {
      if (!s.text.trim()) return; // bước bỏ trống thì bỏ qua
      const r = tipStep.safeParse(s.text);
      if (r.success) cleanSteps.push(r.data);
      else errs[`step-${s.key}`] = r.error.issues[0]?.message ?? "Bước chưa hợp lệ";
    });
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      // Đưa con trỏ tới lỗi đầu tiên.
      if (errs.title) titleRef.current?.focus();
      else if (errs.body) bodyRef.current?.focus();
      else document.getElementById(`${ids}-${Object.keys(errs)[0]}`)?.focus();
      return null;
    }
    return { title: t.data!, body: b.data!, steps: cleanSteps };
  }

  async function uploadMedia(m: Picked) {
    if (m.kind === "image") {
      const up = await presign.mutateAsync({ kind: "image", contentType: m.type, sizeBytes: m.blob.size });
      await putBlob(up.uploadUrl, m.blob, up.headers, (pct) => setPhase({ kind: "uploading", pct }));
      return { kind: "image" as const, key: up.key };
    }
    const type = baseType(m.file.type);
    const up = await presign.mutateAsync({ kind: "clip", contentType: type, sizeBytes: m.file.size });
    await putBlob(up.uploadUrl, m.file, up.headers, (pct) => setPhase({ kind: "uploading", pct }));
    // Ảnh bìa: có thì tốt, lỗi thì bỏ qua (clip vẫn đăng được).
    let posterKey: string | undefined;
    try {
      const poster = await capturePoster(m.url);
      if (poster && poster.size <= limits.image.maxBytes) {
        const pu = await presign.mutateAsync({ kind: "poster", contentType: "image/jpeg", sizeBytes: poster.size });
        await putBlob(pu.uploadUrl, poster, pu.headers);
        posterKey = pu.key;
      }
    } catch {
      posterKey = undefined;
    }
    return { kind: "clip" as const, key: up.key, posterKey, durationS: Math.max(1, m.durationS) };
  }

  async function submit() {
    if (busy) return;
    setFormError(null);
    const v = validate();
    if (!v) return;
    try {
      if (edit) {
        setPhase({ kind: "saving" });
        await update.mutateAsync({ id: edit.id, title: v.title, body: v.body, steps: v.steps, skillLevelId: levelId });
        router.replace(`/tips/${edit.id}`);
        router.refresh();
        return;
      }
      let uploaded: Awaited<ReturnType<typeof uploadMedia>> | undefined;
      if (media) {
        setPhase({ kind: "uploading", pct: 0 });
        uploaded = await uploadMedia(media);
      }
      setPhase({ kind: "saving" });
      const res = await create.mutateAsync({
        skillId: skill.id,
        skillLevelId: levelId ?? undefined,
        title: v.title,
        body: v.body,
        steps: v.steps.length > 0 ? v.steps : undefined,
        media: uploaded,
      });
      router.replace(`/tips/${res.tipId}`);
    } catch (e) {
      setPhase({ kind: "idle" });
      // Lỗi tuổi: sheet chung (GateProvider) đã lo, không lặp bằng chữ đỏ.
      if (ageErrorOf(e)) {
        handleAgeError(e);
        return;
      }
      // Chưa xác minh số: sheet chung đã mở; xong thì bấm "Đăng" lại (nội dung đang soạn vẫn còn nguyên).
      if (reasonOf(e) === "PHONE_REQUIRED") return;
      const fields = fieldErrorsOf(e);
      if (fields.title || fields.body) setErrors((x) => ({ ...x, ...fields }));
      const reason = reasonOf(e);
      setFormError(
        reason === "RATE_LIMITED"
          ? "Bạn thao tác hơi nhanh. Chờ một chút rồi thử lại."
          : errorText(e, edit ? "Chưa lưu được. Thử lại nhé." : "Chưa đăng được. Thử lại nhé."),
      );
      if (reason === "TIP_MEDIA_INVALID") setMedia(null);
    }
  }

  const moveStep = (i: number, d: -1 | 1) =>
    setSteps((xs) => {
      const j = i + d;
      if (j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-36">
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback={edit ? `/tips/${edit.id}` : `/skills/${skill.slug}`} label="Đóng" />
        <h1 className="font-display text-title font-extrabold">{edit ? "Sửa mẹo" : "Viết mẹo"}</h1>
      </header>

      <form
        noValidate
        className="flex flex-col gap-5 px-5 pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-center gap-3">
          <LevelPatch categorySlug={skill.categorySlug} rarity={skill.rarity} state="practicing" icon={skillIcon(skill.slug, skill.categorySlug)} size={40} />
          <span className="min-w-0 flex-1 truncate text-body font-semibold">{skill.name}</span>
        </div>

        {levels.length > 0 ? (
          <div role="group" aria-label="Mẹo này giúp mốc nào" className="no-scrollbar -mx-5 -mt-2 flex gap-2 overflow-x-auto px-5">
            {levels.map((l) => {
              const on = levelId === l.skillLevelId;
              return (
                <button
                  key={l.skillLevelId}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setLevelId(on ? null : l.skillLevelId)}
                  className={`pressable inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${
                    on ? "border-accent bg-accent-soft text-accent" : "border-btn-line bg-btn text-text hover:bg-btn-hover"
                  }`}
                >
                  <Flag size={14} aria-hidden />
                  {milestoneName(l.title, l.level)}
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${ids}-title`} className={label}>
              Tiêu đề
            </label>
            <span className="tabular text-caption text-muted" aria-hidden>
              {title.length}/{limits.titleMax}
            </span>
          </div>
          <input
            ref={titleRef}
            id={`${ids}-title`}
            name="title"
            type="text"
            autoComplete="off"
            maxLength={limits.titleMax}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errors.title) setErrors(({ title: _t, ...rest }) => rest);
            }}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? `${ids}-title-err` : undefined}
            placeholder="Ví dụ: Giữ lửa khi trời gió…"
            className="min-h-[52px] field px-4"
          />
          {errors.title ? (
            <p id={`${ids}-title-err`} role="alert" className="text-meta text-danger">
              {errors.title}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor={`${ids}-body`} className={label}>
              Mẹo của bạn
            </label>
            <span className="tabular text-caption text-muted" aria-hidden>
              {body.length}/{limits.bodyMax}
            </span>
          </div>
          <textarea
            ref={bodyRef}
            id={`${ids}-body`}
            name="body"
            aria-label="Mẹo của bạn"
            rows={4}
            autoComplete="off"
            maxLength={limits.bodyMax}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              if (errors.body) setErrors(({ body: _b, ...rest }) => rest);
            }}
            aria-invalid={Boolean(errors.body)}
            aria-describedby={errors.body ? `${ids}-body-err` : undefined}
            placeholder="Kể ngắn gọn điều giúp bạn làm được…"
            className="min-h-[112px] resize-none field px-4 py-3"
          />
          {errors.body ? (
            <p id={`${ids}-body-err`} role="alert" className="text-meta text-danger">
              {errors.body}
            </p>
          ) : null}
        </div>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className={`${label} flex items-center gap-1.5 pb-1.5`}>
            <ListOrdered size={15} aria-hidden />
            Các bước
            <span className="tabular font-normal">
              {steps.length}/{limits.maxSteps}
            </span>
          </legend>
          {steps.map((s, i) => {
            const err = errors[`step-${s.key}`];
            return (
              <div key={s.key} className="flex flex-col gap-1">
                <div className="relative flex items-center">
                  <span
                    aria-hidden
                    className="tabular pointer-events-none absolute left-2 flex size-6 items-center justify-center rounded-full border border-accent-line bg-accent-soft text-caption font-bold text-accent"
                  >
                    {i + 1}
                  </span>
                  <input
                    id={`${ids}-step-${s.key}`}
                    name={`step-${i + 1}`}
                    type="text"
                    autoComplete="off"
                    aria-label={`Bước ${i + 1}`}
                    aria-invalid={Boolean(err)}
                    maxLength={limits.stepMax}
                    value={s.text}
                    onChange={(e) => setSteps((xs) => xs.map((x) => (x.key === s.key ? { ...x, text: e.target.value } : x)))}
                    placeholder={`Bước ${i + 1}…`}
                    className="min-h-11 min-w-0 flex-1 field pl-10 pr-3"
                  />
                  <div className="flex shrink-0">
                    <StepBtn label={`Đưa bước ${i + 1} lên`} disabled={i === 0} onClick={() => moveStep(i, -1)} Icon={ArrowUp} />
                    <StepBtn label={`Đưa bước ${i + 1} xuống`} disabled={i === steps.length - 1} onClick={() => moveStep(i, 1)} Icon={ArrowDown} />
                    <StepBtn label={`Xóa bước ${i + 1}`} onClick={() => setSteps((xs) => xs.filter((x) => x.key !== s.key))} Icon={X} />
                  </div>
                </div>
                {err ? (
                  <p role="alert" className="pl-2 text-meta text-danger">
                    {err}
                  </p>
                ) : null}
              </div>
            );
          })}
          {steps.length < limits.maxSteps ? (
            <button
              type="button"
              onClick={() => setSteps((xs) => [...xs, { key: ++seq.current, text: "" }])}
              className="pressable inline-flex min-h-11 items-center gap-1.5 self-start rounded-ctl border border-dashed border-border-strong px-3.5 text-sm font-semibold text-text hover:bg-surface-2"
            >
              <Plus size={16} aria-hidden />
              Thêm bước
            </button>
          ) : null}
        </fieldset>

        {edit ? null : (
          <section aria-label="Hình hoặc clip" className="flex flex-col gap-2">
            <InAppBanner action="record" />
            {media ? (
              <div className="relative overflow-hidden rounded-card border border-border bg-black">
                {media.kind === "image" ? (
                  <img src={media.url} alt="Ảnh đã chọn" width={800} height={600} className="aspect-[4/3] w-full object-cover" />
                ) : (
                  <>
                    <video src={media.url} controls playsInline className="aspect-video w-full object-contain" />
                    <span className="tabular pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 text-caption font-semibold text-white">
                      {formatDuration(media.durationS)}
                    </span>
                  </>
                )}
                {!busy ? (
                  <button
                    type="button"
                    aria-label={media.kind === "image" ? "Bỏ ảnh này" : "Bỏ clip này"}
                    onClick={() => setMedia(null)}
                    className="absolute right-1.5 top-1.5 inline-flex size-11 items-center justify-center rounded-full text-white"
                  >
                    <span className="flex size-8 items-center justify-center rounded-full bg-black/60">
                      <X size={18} aria-hidden />
                    </span>
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  <button type="button" className={mediaBtn} onClick={() => imageRef.current?.click()}>
                    <ImagePlus size={18} aria-hidden />
                    Ảnh
                  </button>
                  <button type="button" className={mediaBtn} aria-label="Quay clip" onClick={() => setCamera(true)}>
                    <Video size={18} aria-hidden />
                    Quay
                  </button>
                  <button type="button" className={mediaBtn} aria-label="Chọn clip có sẵn" onClick={() => clipRef.current?.click()}>
                    <Upload size={18} aria-hidden />
                    Tải clip
                  </button>
                </div>
                <p className="tabular text-caption text-muted">
                  <span className="sr-only">Một ảnh hoặc một clip, clip tối đa </span>
                  Clip ≤ {durationLimitLabel(limits.clip.maxSeconds)} · {limits.clip.maxMb}&nbsp;MB
                </p>
              </>
            )}
            {notice ? (
              <p role="alert" className="text-meta text-danger">
                {notice}
              </p>
            ) : null}
            <input
              ref={imageRef}
              type="file"
              accept="image/*"
              aria-label="Chọn ảnh"
              className="hidden"
              tabIndex={-1}
              onChange={(e) => {
                void onImage(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <input
              ref={clipRef}
              type="file"
              accept={limits.clip.allowedTypes.join(",")}
              aria-label="Chọn clip"
              className="hidden"
              tabIndex={-1}
              onChange={(e) => {
                void onClip(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </section>
        )}

        <RulesBlock context="tip" />

        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[560px] flex-col gap-2 border-t border-border bg-bg px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
          {formError ? (
            <p role="alert" className="text-sm text-danger">
              {formError}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={busy}>
            {phase.kind === "uploading" ? (
              <span className="tabular">Đang tải lên {phase.pct}%…</span>
            ) : phase.kind === "saving" ? (
              edit ? (
                "Đang lưu…"
              ) : (
                "Đang đăng…"
              )
            ) : edit ? (
              "Lưu"
            ) : (
              "Đăng mẹo"
            )}
          </Button>
        </div>
      </form>

      {camera ? (
        <CameraRecorder
          limits={limits.clip}
          onCancel={() => setCamera(false)}
          onDone={(c) => {
            setCamera(false);
            setMedia({ kind: "clip", file: c.file, url: c.url, durationS: c.durationS });
          }}
          onUnavailable={(msg) => {
            setCamera(false);
            setNotice(msg);
          }}
        />
      ) : null}
    </main>
  );
}

function StepBtn({ label, Icon, disabled, onClick }: { label: string; Icon: typeof X; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="pressable inline-flex size-11 items-center justify-center rounded-ctl text-muted hover:bg-surface-2 hover:text-text disabled:opacity-35"
    >
      <Icon size={17} aria-hidden />
    </button>
  );
}
