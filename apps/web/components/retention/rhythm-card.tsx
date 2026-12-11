"use client";
import Link from "next/link";
import { Footprints, Tent } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { buttonClass } from "@/components/ui/button";
import { InfoSheet } from "@/components/ui/sheet";
import { PracticeCheckIn, type PracticeSkill } from "./practice-checkin";
import { RhythmNumeral, WeekMarks } from "./rhythm-marks";

type Rhythm = RouterOutputs["rhythm"]["me"];

/**
 * Thẻ "Nhịp tuần" (D95): số tuần là con số lớn, tám dấu tuần, một nút "Hôm nay có luyện".
 * Không có chữ nào về việc mất nhịp; tuần nghỉ là một trạng thái ấm (chiếc lều).
 * `rhythm` từ server (rhythm.me) — khi trang làm mới (vd. vừa đánh dấu mốc) thẻ tự cập nhật và ăn mừng nếu tuần vừa xong.
 */
export function RhythmCard({ rhythm: fromServer, skills, className = "" }: { rhythm: Rhythm; skills: PracticeSkill[]; className?: string }) {
  const [local, setLocal] = useState<Rhythm | null>(null);
  const [open, setOpen] = useState(false);
  const [pop, setPop] = useState(false);
  // Kết quả ghi buổi luyện hiện ngay (local) cho tới khi dữ liệu server làm mới bắt kịp.
  const r = local && !fromServer.thisWeekDone ? local : fromServer;
  const wasDone = useRef(r.thisWeekDone);

  useEffect(() => {
    if (r.thisWeekDone && !wasDone.current) {
      setPop(true);
      const t = window.setTimeout(() => setPop(false), 900);
      wasDone.current = true;
      return () => window.clearTimeout(t);
    }
    wasDone.current = r.thisWeekDone;
  }, [r.thisWeekDone]);

  const lastWeekRest = r.weeks.at(-2)?.state === "rest";
  const btn = buttonClass("secondary", "md", "w-full");

  return (
    <section aria-labelledby="rhythm-title" className={`flex flex-col gap-3 rounded-card border border-border bg-surface p-3.5 ${className}`}>
      <div className="flex items-center gap-3.5">
        <RhythmNumeral weeks={r.currentWeeks} pop={pop} />
        {/* Ít chữ: con số lớn + "tuần" + tám dấu đã nói đủ; tên thẻ chỉ còn cho trình đọc màn hình. */}
        <h2 id="rhythm-title" className="sr-only">
          Nhịp tuần
        </h2>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <div className="min-w-0 flex-1">
            <WeekMarks weeks={r.weeks} pop={pop} />
          </div>
          <div className="flex shrink-0 items-center">
            <InfoSheet title="Nhịp tuần" label="Cách tính nhịp tuần">
              Mỗi tuần chỉ cần một lần: luyện một buổi, đánh dấu một mốc, gửi video hay đăng một mẹo. Lỡ một tuần thì tuần đó thành
              tuần nghỉ, nhịp vẫn giữ.
            </InfoSheet>
          </div>
        </div>
      </div>
      {r.thisWeekDone ? (
        <p role="status" className="sr-only">
          Tuần này có luyện
        </p>
      ) : lastWeekRest ? (
        <p className="inline-flex items-center gap-1.5 text-sm text-muted">
          <Tent size={16} className="text-teal" aria-hidden />
          Tuần trước nghỉ ngơi, nhịp vẫn giữ
        </p>
      ) : null}
      {skills.length === 0 ? (
        <Link href="/discover" className={btn}>
          <Footprints size={18} aria-hidden />
          Chọn kỹ năng
        </Link>
      ) : (
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={btn}>
          <Footprints size={18} aria-hidden />
          Hôm nay có luyện
        </button>
      )}
      <PracticeCheckIn open={open} onClose={() => setOpen(false)} skills={skills} onDone={(next) => setLocal(next)} />
    </section>
  );
}
