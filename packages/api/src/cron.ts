/**
 * Tác vụ định kỳ cho POST /api/cron (GitHub Actions gọi MỖI GIỜ — D76). Chạy qua JobRunner của domain
 * để sau này thay bằng hàng đợi thật mà không sửa logic. Mọi handler domain đều idempotent và tính hạn theo
 * THỜI GIAN (due_at, created_at, voting_ends_at...), không theo số lần chạy — đổi tần suất không đổi kết quả.
 * Trước hết chạy MỘT truy vấn rẻ "có gì đến hạn không?" (getCronDue) và thoát sớm nếu không có việc,
 * để Neon (gói miễn phí 100 CU-giờ/tháng) không phải thức lâu.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@skillverse/db";
import { createDomainJobHandlers, getCronDue, InlineJobRunner, type CronDue, type JobHandler, type JobName } from "@skillverse/domain";

/** So khớp secret trong `Authorization: Bearer <s>` hoặc `x-cron-secret`, thời gian hằng. */
export function verifyCronSecret(headers: Headers, secret: string | undefined): boolean {
  if (!secret) return false;
  const auth = headers.get("authorization");
  const bearer = auth ? /^Bearer\s+(.+)$/i.exec(auth.trim())?.[1] : undefined;
  const provided = bearer || headers.get("x-cron-secret");
  if (!provided) return false;
  // Băm trước để hai chuỗi luôn cùng độ dài (timingSafeEqual yêu cầu).
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/** Thứ tự chạy: hết hạn bằng chứng trước, rồi mới gán lại / bù người duyệt cho phần còn lại. */
export const CRON_JOBS: JobName[] = [
  "expireStaleProofs",
  "reassignExpiredReviews",
  "topUpReviewers",
  "closeDuels",
  "closeExpiredProposals",
  "weeklyReputationRecovery",
  "cleanupTransient",
];

export type CronReport = Partial<Record<JobName, { ok: boolean; skipped?: boolean; result?: unknown; error?: string }>>;

export type RunCronOptions = {
  /** Mặc định: handler domain. Test truyền bản giả. */
  handlers?: Partial<Record<JobName, JobHandler>>;
  /** Mặc định: getCronDue (một truy vấn). Truyền `null` để chạy mọi tác vụ không cần kiểm tra. */
  due?: ((db: PrismaClient) => Promise<CronDue>) | null;
};

/**
 * Chạy các tác vụ ĐANG có việc. Tác vụ không đến hạn được ghi `{ ok: true, skipped: true }` và không chạm DB.
 * Một tác vụ lỗi không chặn các tác vụ khác.
 */
export async function runCron(db: PrismaClient, opts: RunCronOptions = {}): Promise<CronReport> {
  const handlers = opts.handlers ?? createDomainJobHandlers(db);
  const due = opts.due === null ? null : await (opts.due ?? getCronDue)(db);
  const report: CronReport = {};
  // Bọc handler để ghi lại kết quả cho phản hồi HTTP.
  const wrapped = Object.fromEntries(
    Object.entries(handlers).map(([name, h]) => [
      name,
      async (payload?: unknown) => {
        report[name as JobName] = { ok: true, result: await h!(payload) };
      },
    ]),
  ) as Partial<Record<JobName, JobHandler>>;
  const runner = new InlineJobRunner(wrapped);
  for (const name of CRON_JOBS) {
    if (due && !due[name]) {
      report[name] = { ok: true, skipped: true };
      continue;
    }
    try {
      await runner.enqueue(name);
    } catch (e) {
      // Một tác vụ lỗi không chặn các tác vụ khác.
      report[name] = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return report;
}

/** true khi lần chạy này không có việc gì (mọi tác vụ đều bỏ qua). */
export function cronIdle(report: CronReport): boolean {
  return Object.values(report).every((j) => j.skipped === true);
}
