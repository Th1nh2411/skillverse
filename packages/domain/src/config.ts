import type { Db } from "./db";

/** Đọc ngưỡng từ bảng app_config. KHÔNG hard-code ngưỡng ở nơi khác. */
export async function getConfig<T>(db: Db, key: string): Promise<T> {
  const row = await db.appConfig.findUnique({ where: { key } });
  if (!row) throw new Error(`Thiếu app_config.${key}`);
  return row.value as T;
}

export type RarityThresholds = { legendary: number; rare: number };
export type AccountLevelCurve = { step: number };
export type ReputationDeltas = {
  vote_matched: number;
  vote_mismatched: number;
  approved_fraud: number;
  weekly_recovery: number;
};
export type CriteriaChangeRule = { agree_ratio: number; min_votes: number; voter_min_level: number };
export type MediaLimits = {
  max_mb: number;
  max_seconds: number;
  allowed_types: string[];
  /** Gợi ý cho máy quay trên trình duyệt (D75, migration 0008). Thiếu ở DB cũ → api dùng mặc định. */
  recorder?: { height: number; video_bits_per_second: number };
};

/** D77 (migration 0011): quy tắc chốt kết quả duyệt + hết hạn bằng chứng. */
export type ReviewRules = {
  /** Số phiếu trùng nhau (cùng đạt hoặc cùng chưa đạt) để chốt. */
  required_agree: number;
  /** Một người duyệt tin cậy chấm đạt là đủ. */
  trusted_single: boolean;
  /** Uy tín tối thiểu của người duyệt tin cậy (kèm điều kiện đã xác thực mốc cao nhất của kỹ năng). */
  trusted_min_reputation: number;
  /** Bằng chứng pending / in_review quá số ngày này → expired. */
  expire_days: number;
};
/** Giới hạn tần suất (migration 0009). */
export type RateLimits = {
  analytics_per_minute: number;
  email_send_per_hour: number;
  email_code_verify_per_10min: number;
  one_tap_per_10min: number;
};
/** Mã 6 số đăng nhập email (migration 0013). */
export type EmailCodeConfig = { ttl_minutes: number; max_attempts: number };

export function getReviewRules(db: Db): Promise<ReviewRules> {
  return getConfig<ReviewRules>(db, "review_rules");
}

export function getRarityThresholds(db: Db): Promise<RarityThresholds> {
  return getConfig<RarityThresholds>(db, "rarity_thresholds");
}

export function getAccountLevelCurve(db: Db): Promise<AccountLevelCurve> {
  return getConfig<AccountLevelCurve>(db, "account_level_curve");
}
