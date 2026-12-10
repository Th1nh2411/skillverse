/**
 * Giới hạn tần suất theo cửa sổ cố định, lưu ở Postgres (serverless không giữ được bộ nhớ giữa các request).
 * Một câu lệnh upsert nguyên tử cho mỗi lượt. Khóa KHÔNG chứa dữ liệu cá nhân dạng thô — người gọi băm trước.
 */
import { createHash } from "node:crypto";
import type { Db } from "./db";

export type RateLimitResult = { allowed: boolean; count: number; limit: number; resetAt: Date };

/** Băm các phần (email, IP...) thành khóa ngắn không suy ngược được. */
export function rateLimitKey(scope: string, ...parts: (string | null | undefined)[]): string {
  const h = createHash("sha256").update(parts.map((p) => p ?? "").join("\n")).digest("hex").slice(0, 32);
  return `${scope}:${h}`;
}

/** Ghi một lượt và cho biết còn trong giới hạn không. `limit` ≤ 0 → luôn chặn. */
export async function hitRateLimit(
  db: Db,
  p: { key: string; limit: number; windowSeconds: number; now?: Date },
): Promise<RateLimitResult> {
  const now = p.now ?? new Date();
  const windowMs = p.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits (key, window_start, count) VALUES (${p.key}, ${windowStart}, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
    RETURNING count`;
  const count = Number(rows[0]?.count ?? 1);
  return { allowed: count <= p.limit, count, limit: p.limit, resetAt: new Date(windowStart.getTime() + windowMs) };
}

/** Đọc bộ đếm của cửa sổ hiện tại mà KHÔNG ghi (0 nếu chưa có). */
export async function peekRateLimit(
  db: Db,
  p: { key: string; windowSeconds: number; now?: Date },
): Promise<{ count: number; resetAt: Date }> {
  const now = p.now ?? new Date();
  const windowMs = p.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const row = await db.rateLimit.findUnique({ where: { key_windowStart: { key: p.key, windowStart } }, select: { count: true } });
  return { count: row?.count ?? 0, resetAt: new Date(windowStart.getTime() + windowMs) };
}

/** Cron: xóa bộ đếm cũ hơn một ngày. */
export async function cleanupRateLimits(db: Db, p: { now?: Date } = {}): Promise<{ deleted: number }> {
  const now = p.now ?? new Date();
  const r = await db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 86_400_000) } } });
  return { deleted: r.count };
}
