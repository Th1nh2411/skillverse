import type { Metadata } from "next";
import { CircleCheck, CircleX, Heart, Hourglass, Lightbulb, MessageSquareText, RotateCcw, Scale, ShieldCheck, VideoOff } from "lucide-react";
import type { RouterOutputs } from "@skillverse/api";
import { getServerCaller } from "@/lib/server/trpc";
import { orNotFound } from "@/lib/server-errors";
import { BackButton } from "@/components/ui/back-button";
import { ButtonLink } from "@/components/ui/button";
import { LevelPatch } from "@/components/ui/level-patch";
import { InfoSheet } from "@/components/ui/sheet";
import { milestoneName } from "@/lib/milestone";
import { patchOf } from "@/lib/skill-visual";
import { SaveButton } from "@/components/save-button";
import { AppealButton } from "./appeal-button";

export const metadata: Metadata = { title: "Video của tôi" };

type Status = RouterOutputs["proof"]["status"];

export default async function ProofStatusPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const api = await getServerCaller();
  const p = await orNotFound(api.proof.status({ proofId: id }));
  const patch = patchOf(p.skill);
  const decided = p.status === "passed" || p.status === "failed";
  const milestone = milestoneName(p.levelTitle, p.targetLevel);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-32">
      <header className="flex items-center gap-1 px-3 pt-3">
        <BackButton fallback="/profile" />
        <span className="flex-1 text-sm font-semibold text-muted">Video của bạn</span>
        <SaveButton targetType="proof" targetId={p.proofId} saved={p.saved} />
      </header>

      <section className="flex items-center gap-4 px-5 pt-3">
        <LevelPatch
          categorySlug={patch.categorySlug}
          rarity={patch.rarity}
          state={p.status === "passed" ? "earned" : "practicing"}
          icon={patch.icon}
          size={72}
          label={p.skill.name}
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="truncate text-sm text-muted">{p.skill.name}</p>
          <h1 className="font-display text-title font-extrabold leading-tight">
            <span className="sr-only">Mốc </span>
            {milestone}
          </h1>
          <StatusLine p={p} />
        </div>
      </section>

      {p.video ? (
        <div className="mx-5 mt-5 overflow-hidden rounded-card bg-black">
          <video src={p.video.url} controls playsInline preload="metadata" className="aspect-video w-full object-contain" />
        </div>
      ) : p.mediaDeleted ? (
        <div
          data-media-deleted
          className="mx-5 mt-5 flex aspect-video flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border-strong/70 bg-surface px-6 text-center text-muted"
        >
          <VideoOff size={30} strokeWidth={1.6} aria-hidden />
          <p className="text-sm">Video cũ đã được dọn. Kết quả vẫn còn đây.</p>
        </div>
      ) : null}

      {!decided && !p.underEditorReview ? <Votes votes={p.votes} required={p.required} requiredAgree={p.requiredAgree} /> : null}

      {p.feedback && p.feedback.some((f) => f.praise || f.tip || f.comment) ? <Feedback items={p.feedback} failed={p.status === "failed"} /> : null}

      {p.criteria && p.criteria.length > 0 ? (
        <section aria-labelledby="crit" className="mx-5 mt-6 flex flex-col">
          <h2 id="crit" className="pb-1 text-body font-bold">
            Kết quả chấm
          </h2>
          <ul className="flex flex-col">
            {p.criteria.map((c) => {
              const ok = c.metCount > c.notMetCount;
              return (
                <li key={c.id} className="flex min-h-12 items-center gap-3 border-b border-border py-2 last:border-0">
                  {ok ? (
                    <CircleCheck size={20} className="shrink-0 text-teal" aria-label="Đạt" />
                  ) : (
                    <CircleX size={20} className="shrink-0 text-danger" aria-label="Chưa đạt" />
                  )}
                  <span className="flex-1 text-sm leading-snug">{c.text}</span>
                  <span
                    className="tabular shrink-0 text-meta font-semibold text-muted"
                    aria-label={`${c.metCount} trên ${c.metCount + c.notMetCount} người chấm đạt`}
                  >
                    {c.metCount}/{c.metCount + c.notMetCount}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {!p.feedback && p.comments && p.comments.length > 0 ? (
        <section aria-labelledby="notes" className="mx-5 mt-5 flex flex-col gap-2">
          <h2 id="notes" className="flex items-center gap-2 text-body font-bold">
            <MessageSquareText size={18} className="text-muted" aria-hidden />
            Nhận xét
          </h2>
          <ul className="flex flex-col gap-2">
            {p.comments.map((n, i) => (
              <li key={i} className="rounded-btn bg-surface px-3.5 py-2.5 text-sm leading-snug">
                {n}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {p.appeal ? (
        <p className="mx-5 mt-5 flex items-center gap-2 text-sm font-semibold text-muted">
          <Scale size={17} aria-hidden />
          {p.appeal.status === "open"
            ? "Đang xem xét kháng nghị"
            : p.appeal.status === "overturned"
              ? "Kháng nghị được chấp nhận, đang duyệt lại"
              : "Kháng nghị không được chấp nhận"}
        </p>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[560px] flex-col gap-2 border-t border-border bg-bg px-5 pb-[max(env(safe-area-inset-bottom),16px)] pt-3">
        {p.status === "passed" ? (
          <ButtonLink href={`/level-up/${p.proofId}`} className="w-full">
            Xem thành tích
          </ButtonLink>
        ) : p.status === "expired" ? (
          <ButtonLink href={`/proof/new?skill=${p.skill.slug}`} className="w-full">
            Gửi lại
          </ButtonLink>
        ) : p.status === "failed" ? (
          <div className="flex gap-2.5">
            <ButtonLink href={`/proof/new?skill=${p.skill.slug}`} className="flex-1">
              <RotateCcw size={18} aria-hidden />
              Thử lại
            </ButtonLink>
            {p.canAppeal ? (
              <AppealButton proofId={p.proofId} deadline={p.appealDeadline ? p.appealDeadline.toISOString() : null} />
            ) : null}
          </div>
        ) : (
          <ButtonLink href={`/skills/${p.skill.slug}`} variant="secondary" className="w-full">
            Về kỹ năng
          </ButtonLink>
        )}
      </div>
    </main>
  );
}

function StatusLine({ p }: { p: Status }) {
  const base = "inline-flex items-center gap-1.5 text-body font-semibold";
  if (p.status === "passed")
    return (
      <p className={`${base} text-teal`}>
        <ShieldCheck size={18} aria-hidden />
        Đã xong mốc
      </p>
    );
  if (p.status === "failed")
    return (
      <p className={`${base} text-danger`}>
        <CircleX size={17} aria-hidden />
        Chưa đạt
      </p>
    );
  if (p.status === "removed") return <p className={`${base} text-muted`}>Đã gỡ</p>;
  if (p.status === "expired")
    return (
      <div className="flex flex-col gap-1">
        <p className={`${base} text-muted`}>
          <Hourglass size={16} aria-hidden />
          Chưa kịp duyệt
        </p>
        <p className="text-sm text-muted">Mốc vẫn được giữ là Tự đánh dấu.</p>
      </div>
    );
  return (
    <p className={`${base} text-muted`}>
      <Hourglass size={16} aria-hidden />
      {p.underEditorReview ? "Biên tập viên đang xem" : "Chờ duyệt"}
    </p>
  );
}

/**
 * Lời nhắn của người duyệt (ẩn danh, D85): lời khen là mẩu giấy viết tay ấm áp, mẹo là ghi chú có bóng đèn,
 * nhận xét thêm là dòng chữ thường. Sau khi "chưa đạt", mẹo đứng trước để người nộp biết thử lại thế nào.
 */
function Feedback({ items, failed }: { items: NonNullable<Status["feedback"]>; failed: boolean }) {
  // Hai người duyệt chọn cùng một gợi ý có sẵn → chỉ hiện một lần.
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((s): s is string => Boolean(s)))];
  const praise = uniq(items.map((f) => f.praise));
  const tips = uniq(items.map((f) => f.tip));
  const notes = uniq(items.map((f) => f.comment));
  const tipList =
    tips.length > 0 ? (
      <ul aria-label="Mẹo từ người duyệt" className="flex flex-col gap-2">
        {tips.map((t, i) => (
          <li key={i} data-feedback="tip" className="flex items-start gap-2.5 rounded-btn border border-accent-line bg-accent-soft px-3.5 py-2.5 text-sm leading-snug">
            <Lightbulb size={17} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 break-words">{t}</span>
          </li>
        ))}
      </ul>
    ) : null;
  const praiseList =
    praise.length > 0 ? (
      <ul aria-label="Lời cổ vũ" className="flex flex-col gap-2">
        {praise.map((t, i) => (
          <li
            key={i}
            data-feedback="praise"
            className={`flex items-start gap-2.5 rounded-btn border border-border bg-surface px-3.5 py-2.5 font-hand text-body leading-snug ${
              i % 2 ? "rotate-[0.6deg]" : "-rotate-[0.6deg]"
            }`}
          >
            <Heart size={16} className="mt-1 shrink-0 text-danger" aria-hidden />
            <span className="min-w-0 break-words">{t}</span>
          </li>
        ))}
      </ul>
    ) : null;
  return (
    <section aria-labelledby="fb" className="mx-5 mt-6 flex flex-col gap-3">
      <h2 id="fb" className="text-body font-bold">
        {failed ? "Gợi ý cho lần sau" : "Lời nhắn cho bạn"}
      </h2>
      {failed ? tipList : praiseList}
      {failed ? praiseList : tipList}
      {notes.length > 0 ? (
        <ul aria-label="Nhận xét" className="flex flex-col gap-2">
          {notes.map((t, i) => (
            <li key={i} className="flex items-start gap-2.5 px-1 text-sm leading-snug text-muted">
              <MessageSquareText size={16} className="mt-0.5 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">{t}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Tiến độ phiếu: mỗi người duyệt là một đoạn chỉ. */
function Votes({ votes, required, requiredAgree }: { votes: number; required: number; requiredAgree: number }) {
  return (
    <section aria-label="Tiến độ duyệt" className="mx-5 mt-6 flex flex-col gap-2.5">
      <ol className="flex gap-2" aria-hidden>
        {Array.from({ length: required }, (_, i) => (
          <li
            key={i}
            className={`h-2 flex-1 rounded-full ${i < votes ? "bg-teal" : "border border-dashed border-border-strong"}`}
          />
        ))}
      </ol>
      <div className="tabular flex items-center gap-1 text-meta text-muted">
        {votes}/{required} người đã duyệt
        <InfoSheet title="Ai xem video của bạn?" label="Cách chọn người duyệt">
          Người duyệt được chọn ngẫu nhiên trong số người đã xong các mốc cao của kỹ năng, không phải người bạn theo dõi, và không
          thấy tên bạn. Cần {requiredAgree} người đồng ý. Sau 7 ngày chưa đủ người duyệt thì mốc vẫn là Tự đánh dấu và bạn gửi lại được.
        </InfoSheet>
      </div>
    </section>
  );
}
