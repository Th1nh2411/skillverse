"use client";
import Link from "next/link";
import { useMutation } from "@tanstack/react-query";
import { Check, Ellipsis, PenLine, Share2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useGate } from "@/components/gate";
import { ReportSheet } from "@/components/report-sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { track, trackOnce } from "@/lib/analytics";
import { useTRPC } from "@/lib/trpc";
import { errorText } from "@/lib/trpc-error";
import { TipActions } from "./tip-actions";
import { TipComments } from "./tip-comments";
import type { TipCardData } from "./types";

/** Ghi `tip_view` một lần mỗi phiên cho mỗi mẹo. Chỉ gửi slug kỹ năng, không có dữ liệu cá nhân. */
export function TrackTipView({ tipId, skill, guest }: { tipId: string; skill: string; guest: boolean }) {
  useEffect(() => {
    trackOnce("tip_view", { skill, guest }, tipId);
  }, [tipId, skill, guest]);
  return null;
}

/** Chia sẻ mẹo: Web Share API; không có thì sao chép link. Ghi sự kiện `share`. */
export function ShareTipButton({ path, title }: { path: string; title: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = new URL(path, window.location.origin).toString();
    track("share", { via: typeof navigator.share === "function" ? "native" : "copy", target: "tip" });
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
      toast("Đã sao chép link");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Sao chép link", url);
    }
  }
  return <IconButton label="Chia sẻ" icon={copied ? Check : Share2} iconSize={20} onClick={share} className="text-muted" />;
}

/** Góc phải đầu trang: tác giả / biên tập viên có menu Sửa – Xóa; người khác (đã đăng nhập) có Báo cáo. */
export function TipMenu({ tipId, skillSlug, canEdit, canDelete }: { tipId: string; skillSlug: string; canEdit: boolean; canDelete: boolean }) {
  const trpc = useTRPC();
  const router = useRouter();
  const toast = useToast();
  const { viewer } = useGate();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const del = useMutation(
    trpc.tip.delete.mutationOptions({
      onSuccess: () => {
        toast("Đã xóa mẹo");
        router.replace(`/skills/${skillSlug}`);
        router.refresh();
      },
    }),
  );
  if (!viewer.signedIn) return null;
  if (!canEdit && !canDelete) return <ReportSheet targetType="post" targetId={tipId} title="Báo cáo mẹo" compact label="Báo cáo mẹo" />;
  const row = "-mx-2 flex min-h-12 w-[calc(100%+16px)] items-center gap-3 rounded-ctl px-2 text-body font-semibold text-text hover:bg-surface-3";
  return (
    <>
      <IconButton label="Tùy chọn mẹo" icon={Ellipsis} aria-haspopup="dialog" onClick={() => setOpen(true)} className="text-muted" />
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
          setConfirm(false);
        }}
        title={confirm ? "Xóa mẹo này?" : "Mẹo của bạn"}
      >
        {confirm ? (
          <div className="flex flex-col gap-2.5 pt-2">
            <p className="text-body text-text">Mẹo sẽ biến mất khỏi mọi nơi, kể cả mục đã lưu của người khác.</p>
            {del.error ? (
              <p role="alert" className="text-danger">
                {errorText(del.error, "Chưa xóa được. Thử lại nhé.")}
              </p>
            ) : null}
            <Button variant="danger" className="w-full" disabled={del.isPending} onClick={() => del.mutate({ id: tipId })}>
              <Trash2 size={18} aria-hidden />
              {del.isPending ? "Đang xóa…" : "Xóa mẹo"}
            </Button>
            <Button variant="ghost" size="md" className="w-full" onClick={() => setConfirm(false)}>
              Giữ lại
            </Button>
          </div>
        ) : (
          <div className="flex flex-col pt-2">
            {canEdit ? (
              <Link href={`/tips/${tipId}/edit`} className={row}>
                <PenLine size={20} className="text-muted" aria-hidden />
                Sửa
              </Link>
            ) : null}
            {canDelete ? (
              <button type="button" className={`${row} text-danger`} onClick={() => setConfirm(true)}>
                <Trash2 size={20} aria-hidden />
                Xóa
              </button>
            ) : null}
          </div>
        )}
      </Sheet>
    </>
  );
}

/** Hàng thích / bình luận / Lưu + khối bình luận của trang mẹo (số bình luận cập nhật ngay khi gửi). */
export function TipEngagement({ tip }: { tip: TipCardData }) {
  const [comments, setComments] = useState(tip.commentCount);
  return (
    <>
      <div className="px-5 pt-3">
        <TipActions tip={tip} commentsHref="#binh-luan" commentCount={comments} />
      </div>
      <TipComments tipId={tip.id} initialCount={tip.commentCount} onCount={setComments} />
    </>
  );
}
