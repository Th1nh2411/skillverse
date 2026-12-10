/**
 * Giới hạn tần suất theo IP cho các thủ tục CÔNG KHAI (D87) — khách đọc không cần đăng nhập nên cần một chốt chống cào.
 *
 * Đánh đổi (serverless + Neon gói miễn phí): KHÔNG ghi / đọc DB cho mỗi request.
 * - Bộ đếm chính là token bucket trong bộ nhớ của từng instance: sức chứa = `rate_limits.public_read_per_minute`,
 *   nạp lại đều trong một phút. Người dùng bình thường không bao giờ chạm DB.
 * - Vì mỗi instance đếm riêng, một IP rải request qua N instance có thể đọc tới N × hạn mức. Để chặn kẻ cào thật sự:
 *   khi một IP làm CẠN bucket, instance ghi một "gậy" vào bảng `rate_limits` (tối đa một lần mỗi STRIKE_GAP_MS);
 *   đủ `public_read_block_strikes` gậy trong `public_read_block_minutes` phút thì IP bị chặn tới hết cửa sổ.
 *   Instance khác chỉ đọc bộ đếm gậy khi IP đó đã tiêu quá nửa bucket của chính nó (tối đa một lần mỗi PEEK_GAP_MS).
 * - Lỗi DB / thiếu cấu hình → cho qua (fail-open): đây là chốt chống lạm dụng, không phải kiểm soát truy cập.
 * - Không có IP (server component gọi thẳng caller, test) → không giới hạn; IP chỉ dùng ở dạng băm làm khóa.
 */
import type { PrismaClient } from "@skillverse/db";
import { getConfig, hitRateLimit, peekRateLimit, rateLimitKey, type RateLimits } from "@skillverse/domain";

const CONFIG_TTL_MS = 60_000;
const STRIKE_GAP_MS = 15_000;
const PEEK_GAP_MS = 30_000;
const IDLE_MS = 120_000;
const MAX_ENTRIES = 20_000;

type Bucket = { tokens: number; at: number; lastStrikeAt: number; lastPeekAt: number; blockedUntil: number };

export type PublicReadDecision = { allowed: boolean; retryAfterS: number };

type LimiterConfig = { perMinute: number; strikes: number; blockMs: number };

export class PublicReadLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private config: { at: number; value: LimiterConfig | null } | null = null;

  constructor(private readonly clock: () => number = () => Date.now()) {}

  /** Xóa mọi trạng thái trong bộ nhớ (test). */
  reset(): void {
    this.buckets.clear();
    this.config = null;
  }

  /** Số IP đang được theo dõi (test / giám sát). */
  get size(): number {
    return this.buckets.size;
  }

  private async loadConfig(db: PrismaClient): Promise<LimiterConfig | null> {
    const now = this.clock();
    if (this.config && now - this.config.at < CONFIG_TTL_MS) return this.config.value;
    let value: LimiterConfig | null = null;
    try {
      const c = await getConfig<RateLimits>(db, "rate_limits");
      const perMinute = Number(c.public_read_per_minute);
      if (Number.isFinite(perMinute) && perMinute > 0) {
        value = {
          perMinute,
          strikes: Math.max(1, Number(c.public_read_block_strikes) || 3),
          blockMs: Math.max(1, Number(c.public_read_block_minutes) || 10) * 60_000,
        };
      }
    } catch {
      value = null;
    }
    this.config = { at: now, value };
    return value;
  }

  private prune(now: number): void {
    if (this.buckets.size < MAX_ENTRIES) return;
    for (const [k, b] of this.buckets) {
      if (now - b.at > IDLE_MS && b.blockedUntil <= now) this.buckets.delete(k);
    }
    if (this.buckets.size < MAX_ENTRIES) return;
    // Vẫn đầy (bị rải IP): bỏ nửa cũ nhất theo thứ tự chèn.
    let drop = Math.floor(this.buckets.size / 2);
    for (const k of this.buckets.keys()) {
      if (drop-- <= 0) break;
      this.buckets.delete(k);
    }
  }

  /** Tính một lượt gọi công khai từ `ip`. Chỉ chạm DB khi IP đang ở vùng nghi lạm dụng. */
  async check(db: PrismaClient, ip: string | null | undefined): Promise<PublicReadDecision> {
    if (!ip) return { allowed: true, retryAfterS: 0 };
    const cfg = await this.loadConfig(db);
    if (!cfg) return { allowed: true, retryAfterS: 0 };
    const now = this.clock();
    const key = rateLimitKey("pubread", ip);
    let b = this.buckets.get(key);
    if (!b) {
      this.prune(now);
      b = { tokens: cfg.perMinute, at: now, lastStrikeAt: 0, lastPeekAt: 0, blockedUntil: 0 };
      this.buckets.set(key, b);
    } else {
      b.tokens = Math.min(cfg.perMinute, b.tokens + ((now - b.at) * cfg.perMinute) / 60_000);
      b.at = now;
    }
    const blocked = (): PublicReadDecision => ({ allowed: false, retryAfterS: Math.max(1, Math.ceil((b.blockedUntil - now) / 1000)) });
    if (b.blockedUntil > now) return blocked();

    const windowSeconds = cfg.blockMs / 1000;
    // Instance khác đã ghi đủ gậy cho IP này chưa? Chỉ hỏi DB khi IP đã tiêu quá nửa bucket ở đây.
    if (b.tokens < cfg.perMinute / 2 && now - b.lastPeekAt >= PEEK_GAP_MS) {
      b.lastPeekAt = now;
      try {
        const s = await peekRateLimit(db, { key, windowSeconds, now: new Date(now) });
        if (s.count >= cfg.strikes) {
          b.blockedUntil = s.resetAt.getTime();
          return blocked();
        }
      } catch {
        // fail-open
      }
    }

    if (b.tokens >= 1) {
      b.tokens -= 1;
      return { allowed: true, retryAfterS: 0 };
    }

    // Cạn bucket: từ chối, và ghi một gậy (thưa) để các instance khác cùng biết.
    if (now - b.lastStrikeAt >= STRIKE_GAP_MS) {
      b.lastStrikeAt = now;
      try {
        const s = await hitRateLimit(db, { key, limit: cfg.strikes - 1, windowSeconds, now: new Date(now) });
        if (!s.allowed) {
          b.blockedUntil = s.resetAt.getTime();
          return blocked();
        }
      } catch {
        // fail-open: vẫn từ chối lượt này theo bucket cục bộ
      }
    }
    return { allowed: false, retryAfterS: Math.max(1, Math.ceil(((1 - b.tokens) * 60) / cfg.perMinute)) };
  }
}

/** Bộ giới hạn dùng chung của tiến trình (mỗi instance serverless một bản). */
export const publicReadLimiter = new PublicReadLimiter();
