"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { RouterOutputs } from "@skillverse/api";
import { QueryError, Skeleton } from "@/components/ui/misc";
import { useTRPC } from "@/lib/trpc";

type Metrics = RouterOutputs["admin"]["metrics"];
type Week = Metrics["weeks"][number];
type EventName = keyof Week["events"];

/** Phễu chính theo thứ tự hành trình: khách ghé → mốc đầu → tài khoản → mốc / video. */
const FUNNEL: [EventName, string][] = [
  ["guest_landing", "Khách ghé"],
  ["skill_view", "Xem kỹ năng"],
  ["guest_tick", "Khách đánh dấu mốc"],
  ["signup_wall_shown", "Thấy lời mời giữ tiến độ"],
  ["login_start", "Bắt đầu đăng nhập"],
  ["login_complete", "Đăng nhập xong"],
  ["onboarding_complete", "Chọn xong kỹ năng"],
  ["milestone_check", "Đánh dấu mốc"],
  ["proof_submit", "Gửi video"],
];
const SIDE: [EventName, string][] = [
  ["save", "Lưu"],
  ["share", "Chia sẻ"],
  ["inapp_browser_detected", "Phát hiện trình duyệt nhúng"],
  ["inapp_escape_click", "Bấm mở bằng trình duyệt"],
  ["install_prompt", "Mời cài đặt"],
];
const METHOD: Record<string, string> = {
  google: "Google",
  one_tap: "Google One Tap",
  email: "Email",
  dev: "Dev",
};

type LoginRow = Week["logins"][number];
/**
 * Một lần đăng nhập bằng email ghi `login_start` là `email_code` (màn nhập mã) nhưng `login_complete` có thể là `email`
 * (bấm link trong thư) → gộp hai phương thức thành một họ "Email" để tỉ lệ không bị lệch.
 */
function mergeLogins(rows: LoginRow[]): LoginRow[] {
  const out = new Map<string, LoginRow>();
  for (const r of rows) {
    const method = r.method === "email_code" ? "email" : r.method;
    const cur = out.get(method) ?? { method, starts: 0, completes: 0 };
    out.set(method, { method, starts: cur.starts + r.starts, completes: cur.completes + r.completes });
  }
  return [...out.values()].sort((a, b) => a.method.localeCompare(b.method));
}

const pct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);
/** "2026-12-07" → "07/12" */
const dayLabel = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

/** Tab "Số liệu": phễu theo tuần + giữ chân theo tuần đăng ký. Chỉ số đếm, không có dữ liệu cá nhân. */
export function MetricsPanel() {
  const trpc = useTRPC();
  const q = useQuery(trpc.admin.metrics.queryOptions({ weeks: 8 }));
  const [picked, setPicked] = useState<string | null>(null);

  if (q.isPending) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-12" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (q.error || !q.data) return <QueryError onRetry={() => q.refetch()} message="Không tải được số liệu." />;

  // Mới nhất trước.
  const weeks = [...q.data.weeks].reverse();
  const week = weeks.find((w) => w.weekStart === picked) ?? weeks[0];
  if (!week) return <p className="text-sm text-muted">Chưa có số liệu.</p>;
  const logins = mergeLogins(week.logins);
  const d = week.delivery;

  return (
    <div className="flex flex-col gap-7 pb-8">
      <section aria-labelledby="m-funnel" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="m-funnel" className="text-lead font-bold">
            Phễu tuần
          </h2>
          <label className="flex items-center">
            <span className="sr-only">Chọn tuần</span>
            <select
              value={week.weekStart}
              onChange={(e) => setPicked(e.target.value)}
              className="tabular min-h-11 rounded-ctl field px-3 font-semibold"
            >
              {weeks.map((w, i) => (
                <option key={w.weekStart} value={w.weekStart}>
                  Từ {dayLabel(w.weekStart)}
                  {i === 0 ? " (tuần này)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Bars rows={FUNNEL.map(([k, label]) => ({ label, value: week.events[k] ?? 0 }))} tone="accent" />
        <Bars rows={SIDE.map(([k, label]) => ({ label, value: week.events[k] ?? 0 }))} tone="muted" />
      </section>

      <section aria-labelledby="m-return" className="flex flex-col gap-1">
        <h2 id="m-return" className="text-lead font-bold">
          Vòng quay lại
        </h2>
        <dl className="tabular flex flex-col text-sm">
          <Fact
            label="Người hoạt động tuần trước quay lại"
            value={`${week.currentUserRetention.returned}/${week.currentUserRetention.activeLastWeek}`}
            rate={week.currentUserRetention.rate}
          />
          <Fact label="Người mới nhận cảm xúc trong 7 ngày đầu" value={String(week.firstWeekReaction.count)} rate={week.firstWeekReaction.rate} />
          <Fact label="Email đã gửi" value={String(d.emailSent.total)} note={`hoạt động ${d.emailSent.activity}, bản tin ${d.emailSent.digest}`} />
          <Fact
            label="Hủy nhận email"
            value={String(d.emailUnsubscribes.total)}
            note={`hoạt động ${d.emailUnsubscribes.activity}, bản tin ${d.emailUnsubscribes.digest}`}
          />
          <Fact label="Thông báo đẩy đã gửi" value={String(d.pushSent)} />
        </dl>
      </section>

      <section aria-labelledby="m-login" className="flex flex-col gap-2">
        <h2 id="m-login" className="text-lead font-bold">
          Đăng nhập theo cách
        </h2>
        {logins.length === 0 ? (
          <p className="text-sm text-muted">Tuần này chưa ai đăng nhập.</p>
        ) : (
          <table className="tabular w-full text-sm">
            <thead>
              <tr className="text-left text-caption text-muted">
                <th scope="col" className="py-1.5 font-semibold">
                  Cách
                </th>
                <th scope="col" className="py-1.5 text-right font-semibold">
                  Bắt đầu
                </th>
                <th scope="col" className="py-1.5 text-right font-semibold">
                  Xong
                </th>
                <th scope="col" className="py-1.5 text-right font-semibold">
                  Tỉ lệ
                </th>
              </tr>
            </thead>
            <tbody>
              {logins.map((l) => (
                <tr key={l.method} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-medium">
                    {METHOD[l.method] ?? l.method}
                  </th>
                  <td className="py-2 text-right">{l.starts}</td>
                  <td className="py-2 text-right">{l.completes}</td>
                  <td className="py-2 text-right font-semibold text-teal">{l.starts > 0 ? pct(l.completes / l.starts) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="m-cohort" className="flex flex-col gap-2">
        <h2 id="m-cohort" className="text-lead font-bold">
          Theo tuần đăng ký
        </h2>
        <table className="tabular w-full text-sm">
          <thead>
            <tr className="text-left text-caption text-muted">
              <th scope="col" className="py-1.5 font-semibold">
                Tuần từ
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Đăng ký
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Có mốc đầu
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Tuần 1
              </th>
              <th scope="col" className="py-1.5 text-right font-semibold">
                Tuần 4
              </th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.weekStart} className="border-t border-border">
                <th scope="row" className="py-2 text-left font-medium">
                  {dayLabel(w.weekStart)}
                </th>
                <td className="py-2 text-right">{w.signups}</td>
                <td className="py-2 text-right">{pct(w.activationRate)}</td>
                <td className="py-2 text-right">
                  <RateCell rate={w.retention.w1Rate} />
                </td>
                <td className="py-2 text-right">
                  <RateCell rate={w.retention.w4Rate} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-caption leading-snug text-muted">
          Có mốc đầu: đánh dấu hoặc gửi mốc đầu tiên trong {q.data.activationHours} giờ sau khi đăng ký. Tuần 1, tuần 4: còn quay lại sau
          tuần đăng ký.
        </p>
      </section>
    </div>
  );
}

/** Một dòng số liệu gọn: nhãn (kèm ghi chú nhỏ) bên trái, con số và tỉ lệ bên phải. */
function Fact({ label, value, rate, note }: { label: string; value: string; rate?: number | null; note?: string }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t border-border py-1.5 first:border-0">
      <dt className="flex min-w-0 flex-col">
        <span className="text-meta text-muted">{label}</span>
        {note ? <span className="text-caption text-faint">{note}</span> : null}
      </dt>
      <dd className="flex shrink-0 items-center gap-2.5 text-body font-bold">
        {value}
        {rate !== undefined ? <RateCell rate={rate} /> : null}
      </dd>
    </div>
  );
}

/** Thanh ngang nhỏ: độ dài theo giá trị lớn nhất của nhóm, con số luôn hiện bên phải. */
function Bars({ rows, tone }: { rows: { label: string; value: number }[]; tone: "accent" | "muted" }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <dl className="flex flex-col gap-1.5">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
          <dt className="truncate text-meta text-muted">{r.label}</dt>
          <dd className="tabular row-span-2 self-center text-right text-body font-bold">{r.value}</dd>
          <span aria-hidden className="h-[6px] overflow-hidden rounded-full bg-surface-3">
            <span
              className={`block h-full rounded-full ${tone === "accent" ? "bg-accent" : "bg-trail"}`}
              style={{ width: `${r.value === 0 ? 0 : Math.max(2, (r.value / max) * 100)}%` }}
            />
          </span>
        </div>
      ))}
    </dl>
  );
}

function RateCell({ rate }: { rate: number | null }) {
  if (rate === null) return <span className="text-muted">–</span>;
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      <span aria-hidden className="h-[6px] w-7 overflow-hidden rounded-full bg-surface-3">
        <span className="block h-full rounded-full bg-teal" style={{ width: `${Math.min(100, Math.round(rate * 100))}%` }} />
      </span>
      {pct(rate)}
    </span>
  );
}
