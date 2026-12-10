"use client";
import { useQueryClient } from "@tanstack/react-query";
import { ImageOff } from "lucide-react";
import { useRef, useState } from "react";
import { useTRPC } from "@/lib/trpc";
import type { TipMedia as Media } from "./types";

/**
 * Ảnh hoặc clip của mẹo. URL là URL ký có hạn (~1–2 giờ): tải lỗi thì xin lại URL mới qua `tip.get` MỘT lần;
 * vẫn lỗi thì hiện khung trống nhẹ nhàng thay vì ảnh vỡ.
 */
export function TipMediaView({
  tipId,
  media,
  alt,
  priority,
  className = "",
}: {
  tipId: string;
  media: Media;
  alt: string;
  priority?: boolean;
  className?: string;
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [m, setM] = useState(media);
  const [dead, setDead] = useState(false);
  const retried = useRef(false);

  async function onError() {
    if (retried.current) {
      setDead(true);
      return;
    }
    retried.current = true;
    try {
      const fresh = await qc.fetchQuery(trpc.tip.get.queryOptions({ id: tipId }, { staleTime: 0 }));
      if (fresh.media && fresh.media.url !== m.url) setM(fresh.media);
      else setDead(true);
    } catch {
      setDead(true);
    }
  }

  const frame = `overflow-hidden rounded-card border border-border bg-surface-2 ${className}`;
  if (dead) {
    return (
      <div role="img" aria-label="Không tải được hình" className={`${frame} flex aspect-[4/3] items-center justify-center text-muted`}>
        <ImageOff size={28} strokeWidth={1.6} aria-hidden />
      </div>
    );
  }
  if (m.kind === "image") {
    return (
      <div className={frame}>
        {/* URL ký của bucket riêng tư: không đi qua next/image. */}
        <img
          src={m.url}
          alt={alt}
          width={800}
          height={600}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          onError={onError}
          className="aspect-[4/3] h-auto w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div className={`${frame} bg-black`}>
      <video
        src={m.url}
        poster={m.posterUrl ?? undefined}
        controls
        playsInline
        preload={m.posterUrl ? "none" : "metadata"}
        aria-label={alt}
        onError={onError}
        className="aspect-video w-full object-contain"
      />
    </div>
  );
}
