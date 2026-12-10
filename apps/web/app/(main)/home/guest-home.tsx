import Link from "next/link";
import { CategoryArt, FieldNotebookArt } from "@/components/illustrations";
import { TrackView } from "@/components/track";
import { ButtonLink } from "@/components/ui/button";
import { GuestProgressChip } from "./guest-chip";
import { PublicFeed } from "./feed";

/**
 * Trang chủ cho khách: một lời mời ("Bắt đầu"), vài danh mục bằng hình, rồi bảng tin công khai.
 * Không có tường đăng nhập: chỉ xin tài khoản khi khách muốn giữ tiến độ, lưu hay gửi video.
 */
export function GuestHome({ categories }: { categories: { slug: string; name: string }[] }) {
  return (
    <main className="flex flex-col">
      <TrackView name="guest_landing" />
      <header className="flex items-center justify-between px-5 pb-1 pt-4">
        <span translate="no" className="font-display text-title font-extrabold tracking-[-0.01em]">
          SkillVerse
        </span>
        <GuestProgressChip />
      </header>

      <section className="relative mx-3 mt-2 overflow-hidden rounded-hero border border-border bg-surface bg-dotgrid px-4 pb-4 pt-5">
        <FieldNotebookArt size={150} className="pointer-events-none absolute -right-5 -top-3 text-muted opacity-50" />
        <h1 className="relative max-w-[15ch] font-display text-hero font-extrabold leading-[1.18] tracking-[-0.01em]">
          Học cái mới, khoe từng mốc
        </h1>
        <p className="relative mt-2 text-body text-muted">Vụng cũng được, miễn là bắt đầu.</p>
        <ButtonLink href="/discover" className="relative mt-4 w-full">
          Bắt đầu
        </ButtonLink>
      </section>

      {categories.length > 0 ? (
        <nav aria-label="Danh mục kỹ năng" className="no-scrollbar mt-4 flex gap-2.5 overflow-x-auto px-5">
          {categories.map((c) => (
            <Link
              key={c.slug}
              href={`/skills/tree/${c.slug}`}
              className="pressable flex w-[124px] shrink-0 flex-col items-center gap-0.5 rounded-card border border-border bg-surface px-2 pb-2.5 pt-1 text-center hover:border-border-strong"
            >
              <CategoryArt slug={c.slug} size={92} className="text-muted" />
              <span className="line-clamp-1 text-meta font-semibold">{c.name}</span>
            </Link>
          ))}
        </nav>
      ) : null}

      <PublicFeed />
    </main>
  );
}
