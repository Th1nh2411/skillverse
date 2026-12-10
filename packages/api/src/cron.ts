/**
 * Tác vụ định kỳ cho POST /api/cron (GitHub Actions gọi MỖI GIỜ — D76). Chạy qua JobRunner của domain
 * để sau này thay bằng hàng đợi thật mà không sửa logic. Mọi handler domain đều idempotent và tính hạn theo
 * THỜI GIAN (due_at, created_at, voting_ends_at...), không theo số lần chạy — đổi tần suất không đổi kết quả.
 * Trước hết chạy MỘT truy vấn rẻ "có gì đến hạn không?" (getCronDue) và thoát sớm nếu không có việc,
 * để Neon (gói miễn phí 100 CU-giờ/tháng) không phải thức lâu.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@skillverse/db";
import {
  createDomainJobHandlers,
  getCronDue,
  InlineJobRunner,
  listProofMediaToClean,
  listTipMediaToClean,
  markProofMediaDeleted,
  markTipMediaDeleted,
  runEmailCycle,
  type EmailContext,
  type EmailSender,
  type PushSender,
  type CronDue,
  type JobHandler,
  type JobName,
} from "@skillverse/domain";
import { flushPushNow } from "./push";
import { getStorage, type Storage } from "./storage";
import { appBaseUrl, unsubscribeUrl } from "./unsubscribe";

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
  "cleanupProofMedia",
  "cleanupTipMedia",
  "rhythmNudge",
  "recapReady",
  "squadWeekDone",
  // D90–D92: kênh gọi lại chạy SAU CÙNG để thông báo do các tác vụ trên vừa tạo được gửi ngay trong lượt này.
  "emailOutbox",
  "pushOutbox",
];

/** Tác vụ gửi đi: chạy cả khi câu hỏi "có việc không?" lúc đầu trả lời không, nếu trong lượt đã có tác vụ khác làm việc. */
const DELIVERY_JOBS: ReadonlySet<JobName> = new Set<JobName>(["emailOutbox", "pushOutbox"]);

/**
 * D88: xóa khỏi kho (R2) video của bằng chứng hết hạn / chưa đạt / bị gỡ đã quá `media_cleanup.retain_days` ngày;
 * hàng DB giữ nguyên, chỉ ghi `proofs.media_deleted_at`. An toàn khi chạy lại: xóa object không tồn tại là thành công
 * (S3 DeleteObject idempotent), và hàng chỉ được đánh dấu SAU khi xóa xong — lỗi giữa chừng thì lần sau làm lại.
 * Một object lỗi không chặn các object khác. Mỗi lần chạy tối đa `media_cleanup.batch` video.
 */
export async function cleanupProofMedia(
  db: PrismaClient,
  storage: Pick<Storage, "delete">,
  p: { now?: Date; limit?: number } = {},
): Promise<{ deleted: number; failed: number }> {
  const items = await listProofMediaToClean(db, p);
  const done: string[] = [];
  let failed = 0;
  for (const it of items) {
    try {
      await storage.delete(it.mediaKey);
      done.push(it.proofId);
    } catch {
      failed += 1;
    }
  }
  const { marked } = await markProofMediaDeleted(db, { proofIds: done, now: p.now });
  return { deleted: marked, failed };
}

/**
 * D98: xóa khỏi kho ảnh / clip / ảnh bìa (`tips/img|clip|poster/…`) của mẹo đã ẩn quá `media_cleanup.retain_days` ngày;
 * hàng DB giữ nguyên, chỉ ghi `posts.media_deleted_at`. Cùng nguyên tắc với `cleanupProofMedia`: xóa trước, đánh dấu
 * sau (mẹo chỉ được đánh dấu khi MỌI file của nó đã xóa xong), xóa object không tồn tại là thành công nên chạy lại an toàn.
 */
export async function cleanupTipMedia(
  db: PrismaClient,
  storage: Pick<Storage, "delete">,
  p: { now?: Date; limit?: number } = {},
): Promise<{ deleted: number; failed: number }> {
  const items = await listTipMediaToClean(db, p);
  const done: string[] = [];
  let failed = 0;
  for (const it of items) {
    try {
      for (const key of it.keys) await storage.delete(key);
      done.push(it.postId);
    } catch {
      failed += 1;
    }
  }
  const { marked } = await markTipMediaDeleted(db, { postIds: done, now: p.now });
  return { deleted: marked, failed };
}

export type CronReport = Partial<Record<JobName, { ok: boolean; skipped?: boolean; result?: unknown; error?: string }>>;

export type RunCronOptions = {
  /** Mặc định: handler domain. Test truyền bản giả. */
  handlers?: Partial<Record<JobName, JobHandler>>;
  /** Mặc định: getCronDue (một truy vấn). Truyền `null` để chạy mọi tác vụ không cần kiểm tra. */
  due?: ((db: PrismaClient) => Promise<CronDue>) | null;
  /** Kho video cho `cleanupProofMedia`. Mặc định: kho từ biến môi trường (tạo lười — chỉ khi có video cần dọn). */
  storage?: Pick<Storage, "delete">;
  /**
   * D90: cách gửi email (route /api/cron truyền sender SMTP của apps/web). Bỏ trống → tác vụ `emailOutbox` không làm gì
   * (`{ disabled: true }`). `ctx` mặc định: URL gốc + link hủy nhận ký bằng AUTH_SECRET từ biến môi trường.
   */
  email?: { send: EmailSender; ctx?: EmailContext };
  /** D92: sender web push. Mặc định: theo biến VAPID_*; `null` (hoặc chưa cấu hình) → `pushOutbox` trả `{ enabled: false }`. */
  push?: PushSender | null;
};

/**
 * Chạy các tác vụ ĐANG có việc. Tác vụ không đến hạn được ghi `{ ok: true, skipped: true }` và không chạm DB.
 * Một tác vụ lỗi không chặn các tác vụ khác.
 */
export async function runCron(db: PrismaClient, opts: RunCronOptions = {}): Promise<CronReport> {
  const handlers = opts.handlers ?? {
    ...createDomainJobHandlers(db),
    cleanupProofMedia: () => cleanupProofMedia(db, opts.storage ?? { delete: (key) => getStorage().delete(key) }),
    cleanupTipMedia: () => cleanupTipMedia(db, opts.storage ?? { delete: (key) => getStorage().delete(key) }),
    emailOutbox: async () =>
      opts.email
        ? runEmailCycle(db, { send: opts.email.send, ctx: opts.email.ctx ?? { baseUrl: appBaseUrl(), unsubscribeUrl } })
        : { disabled: true },
    pushOutbox: () => flushPushNow(db, { sender: opts.push, force: true }),
  };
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
    const follow = DELIVERY_JOBS.has(name) && Object.values(report).some((j) => !j.skipped);
    if (due && !due[name] && !follow) {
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
