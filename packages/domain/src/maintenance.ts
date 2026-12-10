/**
 * Tác vụ nền (chạy qua JobRunner từ /api/cron). Tất cả idempotent.
 */
import { getConfig, type MediaCleanupConfig, type ReputationDeltas } from "./config";
import { withTx, type Db } from "./db";
import type { JobHandler, JobName } from "./jobs";
import { applyReputation } from "./ledger";
import { closeDuels } from "./challenges";
import { expireOverdueAssignments, expireStaleProofs, topUpReviewers } from "./proofs";
import { cleanupRateLimits } from "./rateLimit";
import { closeExpiredProposals } from "./proposals";
import { getReengagementDue } from "./reengagementDue";
import { isoWeekStartVn } from "./analytics";
import { enqueuePush } from "./push";
import { notifyRecapReady, previousVnMonth } from "./recap";
import { sendRhythmNudges, type RhythmPushFn } from "./rhythm";
import { cleanupPhoneVerifications } from "./phone";
import { completeSquadWeeks, squadWeekDueSql } from "./squads";

const DAY_MS = 86_400_000;

/** Phân công quá hạn → expired, gán người khác (tên job: reassignExpiredReviews). */
export function reassignExpiredReviews(db: Db, p: { now?: Date; rng?: () => number } = {}) {
  return expireOverdueAssignments(db, p);
}

/**
 * +weekly_recovery uy tín cho người đang dưới reviewer_min_reputation, nếu 7 ngày qua không có
 * sự kiện uy tín âm, không bị xử phạt, và chưa được cộng weekly_recovery trong 7 ngày qua (idempotent).
 */
export async function weeklyReputationRecovery(db: Db, p: { now?: Date } = {}): Promise<{ recovered: number }> {
  const now = p.now ?? new Date();
  const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
  const minRep = await getConfig<number>(db, "reviewer_min_reputation");
  const deltas = await getConfig<ReputationDeltas>(db, "reputation_deltas");
  const users = await db.user.findMany({
    where: {
      reputation: { lt: minRep },
      deletedAt: null,
      status: { not: "banned" },
      reputationEvents: {
        none: { createdAt: { gte: weekAgo }, OR: [{ delta: { lt: 0 } }, { reason: "weekly_recovery" }] },
      },
      sanctionsUser: { none: { startsAt: { gte: weekAgo } } },
    },
    select: { id: true },
  });
  let recovered = 0;
  for (const u of users) {
    await withTx(db, async (tx) => {
      // Kiểm tra lại trong transaction để chạy song song hai lần vẫn không cộng đôi.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${u.id}::uuid FOR NO KEY UPDATE`;
      const again = await tx.reputationEvent.count({
        where: { userId: u.id, reason: "weekly_recovery", createdAt: { gte: weekAgo } },
      });
      if (again > 0) return;
      await applyReputation(tx, { userId: u.id, delta: deltas.weekly_recovery, reason: "weekly_recovery", refId: null, now });
      recovered += 1;
    });
  }
  return { recovered };
}

/** Dọn dữ liệu tạm: bộ đếm giới hạn tần suất cũ, mã email hết hạn, token magic link hết hạn, mã xác thực số điện thoại hết hạn. */
export async function cleanupTransient(
  db: Db,
  p: { now?: Date } = {},
): Promise<{ rateLimits: number; emailCodes: number; tokens: number; phoneCodes: number }> {
  const now = p.now ?? new Date();
  const rl = await cleanupRateLimits(db, { now });
  const codes = await db.authEmailCode.deleteMany({ where: { expires: { lt: now } } });
  const tokens = await db.authVerificationToken.deleteMany({ where: { expires: { lt: now } } });
  const phone = await cleanupPhoneVerifications(db, { now });
  return { rateLimits: rl.deleted, emailCodes: codes.count, tokens: tokens.count, phoneCodes: phone.deleted };
}

// ---------------------------------------------------------------------------
// Dọn video bằng chứng cũ (D88)
// ---------------------------------------------------------------------------

/** Trạng thái mà video không còn được dùng tới: hết hạn, chưa đạt, bị gỡ. Bằng chứng đã đạt / đang duyệt KHÔNG bao giờ bị dọn. */
const MEDIA_CLEANUP_STATUSES = ["expired", "failed", "removed"] as const;

export type ProofMediaToClean = { proofId: string; mediaKey: string };

/**
 * Bằng chứng hết hạn / chưa đạt / bị gỡ đã quá `media_cleanup.retain_days` ngày (tính từ lúc chốt) mà video còn
 * trong kho. Bỏ qua bằng chứng đang có kháng nghị mở. Tầng api xóa object rồi gọi `markProofMediaDeleted`.
 */
export async function listProofMediaToClean(db: Db, p: { now?: Date; limit?: number } = {}): Promise<ProofMediaToClean[]> {
  const now = p.now ?? new Date();
  const cfg = await getConfig<MediaCleanupConfig>(db, "media_cleanup");
  const cutoff = new Date(now.getTime() - cfg.retain_days * DAY_MS);
  const rows = await db.proof.findMany({
    where: {
      status: { in: [...MEDIA_CLEANUP_STATUSES] },
      mediaDeletedAt: null,
      decidedAt: { lt: cutoff },
      NOT: { appeal: { status: "open" } },
    },
    orderBy: { decidedAt: "asc" },
    take: Math.max(1, p.limit ?? cfg.batch),
    select: { id: true, mediaUrl: true },
  });
  return rows.map((r) => ({ proofId: r.id, mediaKey: r.mediaUrl }));
}

/**
 * Đánh dấu video đã bị xóa khỏi kho. Chỉ đánh dấu hàng vẫn còn ở trạng thái được dọn (kháng nghị có thể vừa mở lại
 * vòng duyệt) — hàng DB và mọi lịch sử duyệt giữ nguyên. Idempotent.
 */
export async function markProofMediaDeleted(db: Db, p: { proofIds: string[]; now?: Date }): Promise<{ marked: number }> {
  if (p.proofIds.length === 0) return { marked: 0 };
  const r = await db.proof.updateMany({
    where: { id: { in: p.proofIds }, mediaDeletedAt: null, status: { in: [...MEDIA_CLEANUP_STATUSES] } },
    data: { mediaDeletedAt: p.now ?? new Date() },
  });
  return { marked: r.count };
}

// ---------------------------------------------------------------------------
// Dọn ảnh / clip của mẹo đã ẩn (D98)
// ---------------------------------------------------------------------------

export type TipMediaToClean = { postId: string; keys: string[] };

/**
 * Mẹo đã ẩn / bị gỡ (`deleted_at`) quá `media_cleanup.retain_days` ngày mà file (`tips/img|clip|poster/…`) còn trong kho.
 * Mẹo đang hiển thị KHÔNG bao giờ bị dọn. Tầng api xóa object rồi gọi `markTipMediaDeleted`.
 */
export async function listTipMediaToClean(db: Db, p: { now?: Date; limit?: number } = {}): Promise<TipMediaToClean[]> {
  const now = p.now ?? new Date();
  const cfg = await getConfig<MediaCleanupConfig>(db, "media_cleanup");
  const cutoff = new Date(now.getTime() - cfg.retain_days * DAY_MS);
  const rows = await db.post.findMany({
    where: { kind: "tip", deletedAt: { lt: cutoff }, mediaKey: { not: null }, mediaDeletedAt: null },
    orderBy: { deletedAt: "asc" },
    take: Math.max(1, p.limit ?? cfg.batch),
    select: { id: true, mediaKey: true, posterKey: true },
  });
  return rows.map((r) => ({ postId: r.id, keys: [r.mediaKey, r.posterKey].filter((k): k is string => !!k && k.startsWith("tips/")) }));
}

/** Đánh dấu file của mẹo đã bị xóa khỏi kho — chỉ hàng vẫn đang ẩn; hàng DB giữ nguyên (khóa object vẫn unique). Idempotent. */
export async function markTipMediaDeleted(db: Db, p: { postIds: string[]; now?: Date }): Promise<{ marked: number }> {
  if (p.postIds.length === 0) return { marked: 0 };
  const r = await db.post.updateMany({
    where: { id: { in: p.postIds }, kind: "tip", mediaDeletedAt: null, deletedAt: { not: null } },
    data: { mediaDeletedAt: p.now ?? new Date() },
  });
  return { marked: r.count };
}

/** Tác vụ nào đang có việc — kết quả của MỘT truy vấn rẻ (EXISTS trên index / bảng nhỏ). */
export type CronDue = Record<JobName, boolean>;

/**
 * "Có gì đến hạn không?" — MỘT câu SQL duy nhất để /api/cron thoát sớm khi không có việc (D76: cron chạy mỗi giờ,
 * Neon free 100 CU-giờ/tháng). Mọi điều kiện đều theo THỜI GIAN (due_at, created_at, voting_ends_at...), không theo
 * số lần chạy, nên đúng với mọi tần suất gọi.
 */
export async function getCronDue(db: Db, p: { now?: Date } = {}): Promise<CronDue> {
  const now = p.now ?? new Date();
  // D96 / D97: tuần hiện tại và tháng vừa khép theo giờ Việt Nam (tham số ngày cho các điều kiện bên dưới).
  const week = isoWeekStartVn(now);
  const weekStr = week.toISOString().slice(0, 10);
  const sinceWeekStr = new Date(week.getTime() - 14 * DAY_MS).toISOString().slice(0, 10);
  const prev = previousVnMonth(now);
  const prevFromStr = new Date(Date.UTC(prev.year, prev.month - 1, 1) - 6 * DAY_MS).toISOString().slice(0, 10);
  const prevToStr = new Date(Date.UTC(prev.year, prev.month, 1)).toISOString().slice(0, 10);
  const rows = await db.$queryRaw<
    {
      reviews: boolean;
      stale: boolean;
      stuck: boolean;
      duels: boolean;
      proposals: boolean;
      recovery: boolean;
      transient: boolean;
      media: boolean;
      tip_media: boolean;
      rhythm: boolean;
      recap: boolean;
      squad: boolean;
    }[]
  >`
    SELECT
      EXISTS (SELECT 1 FROM review_assignments WHERE state = 'assigned' AND due_at < ${now}) AS reviews,
      EXISTS (
        SELECT 1 FROM proofs
        WHERE status IN ('pending', 'in_review') AND deleted_at IS NULL
          AND created_at < ${now}::timestamptz - make_interval(days =>
            COALESCE((SELECT (value->>'expire_days')::int FROM app_config WHERE key = 'review_rules'), 7))
      ) AS stale,
      EXISTS (
        SELECT 1 FROM proofs p
        WHERE p.status IN ('pending', 'in_review') AND p.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM review_assignments a WHERE a.proof_id = p.id AND a.state = 'assigned')
      ) AS stuck,
      EXISTS (SELECT 1 FROM duels WHERE winner_id IS NULL AND vote_ends_at <= ${now}) AS duels,
      EXISTS (
        SELECT 1 FROM proposals
        WHERE voting_ends_at <= ${now}
          AND ((kind = 'edit_criteria' AND status = 'voting') OR (kind = 'new_skill' AND status = 'gathering'))
      ) AS proposals,
      EXISTS (
        SELECT 1 FROM users
        WHERE deleted_at IS NULL AND status <> 'banned'
          AND reputation < COALESCE((SELECT (value #>> '{}')::int FROM app_config WHERE key = 'reviewer_min_reputation'), 0)
      ) AS recovery,
      (
        EXISTS (SELECT 1 FROM rate_limits WHERE window_start < ${now}::timestamptz - interval '1 day')
        OR EXISTS (SELECT 1 FROM auth_email_codes WHERE expires < ${now})
        OR EXISTS (SELECT 1 FROM auth_verification_tokens WHERE expires < ${now})
        OR EXISTS (SELECT 1 FROM phone_verifications WHERE expires_at < ${now})
      ) AS transient,
      EXISTS (
        SELECT 1 FROM proofs p
        WHERE p.status IN ('expired', 'failed', 'removed') AND p.media_deleted_at IS NULL
          AND p.decided_at < ${now}::timestamptz - make_interval(days =>
            COALESCE((SELECT (value->>'retain_days')::int FROM app_config WHERE key = 'media_cleanup'), 30))
          AND NOT EXISTS (SELECT 1 FROM appeals ap WHERE ap.proof_id = p.id AND ap.status = 'open')
      ) AS media,
      EXISTS (
        SELECT 1 FROM posts t
        WHERE t.deleted_at IS NOT NULL AND t.media_key IS NOT NULL AND t.media_deleted_at IS NULL AND t.kind = 'tip'
          AND t.deleted_at < ${now}::timestamptz - make_interval(days =>
            COALESCE((SELECT (value->>'retain_days')::int FROM app_config WHERE key = 'media_cleanup'), 30))
      ) AS tip_media,
      (
        -- Đúng thứ + khung giờ nhắc (giờ Việt Nam) VÀ còn người có nhịp chưa luyện tuần này, chưa được nhắc.
        COALESCE((
          SELECT (EXTRACT(ISODOW FROM l.t)::int % 7) = ((c.value->>'reminder_dow')::int % 7)
             AND EXTRACT(HOUR FROM l.t)::int >= (c.value->>'reminder_hour')::int
             AND EXTRACT(HOUR FROM l.t)::int < (c.value->>'reminder_hour')::int + COALESCE((c.value->>'reminder_window_hours')::int, 4)
          FROM app_config c, (SELECT ${now}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh' AS t) l
          WHERE c.key = 'weekly_rhythm'
        ), false)
        AND EXISTS (
          SELECT 1 FROM weekly_activity wa JOIN users u ON u.id = wa.user_id
          WHERE wa.iso_week_start >= ${sinceWeekStr}::date AND wa.iso_week_start < ${weekStr}::date
            AND u.deleted_at IS NULL AND u.status <> 'banned'
            AND NOT EXISTS (SELECT 1 FROM weekly_activity c WHERE c.user_id = wa.user_id AND c.iso_week_start = ${weekStr}::date)
            AND NOT EXISTS (SELECT 1 FROM rhythm_nudges n WHERE n.user_id = wa.user_id AND n.iso_week_start = ${weekStr}::date)
        )
      ) AS rhythm,
      (
        -- Mấy ngày đầu tháng VÀ còn người có tuần luyện chạm tháng vừa khép mà cron chưa xử lý tổng kết.
        ${prev.day}::int <= COALESCE((SELECT (value->>'notify_days')::int FROM app_config WHERE key = 'recap'), 0)
        AND EXISTS (
          SELECT 1 FROM weekly_activity wa JOIN users u ON u.id = wa.user_id
          WHERE wa.iso_week_start >= ${prevFromStr}::date AND wa.iso_week_start < ${prevToStr}::date
            AND u.deleted_at IS NULL AND u.status <> 'banned'
            AND NOT EXISTS (
              SELECT 1 FROM recaps r
              WHERE r.user_id = wa.user_id AND r.year = ${prev.year}::int AND r.month = ${prev.month}::int AND r.notified_at IS NOT NULL)
        )
      ) AS recap,
      -- D110: cờ groups bật và có tổ vừa đủ "cả tổ đã luyện tuần này" chưa được báo.
      ${squadWeekDueSql(now)} AS squad`;
  const r = rows[0]!;
  const reengage = await getReengagementDue(db, { now });
  return {
    emailOutbox: reengage.email,
    pushOutbox: reengage.push,
    reassignExpiredReviews: r.reviews,
    expireStaleProofs: r.stale,
    topUpReviewers: r.stuck,
    closeDuels: r.duels,
    closeExpiredProposals: r.proposals,
    weeklyReputationRecovery: r.recovery,
    cleanupTransient: r.transient,
    cleanupProofMedia: r.media,
    cleanupTipMedia: r.tip_media,
    rhythmNudge: r.rhythm,
    recapReady: r.recap,
    squadWeekDone: r.squad,
  };
}

/**
 * D96 → D92: lời nhắc nhịp tuần không nằm trong `push_rules.kinds` nên tự xếp vào hộp thư đi web push (`enqueuePush` tôn
 * trọng tùy chọn tắt push + giờ yên lặng; tác vụ `pushOutbox` chạy sau trong cùng lượt cron sẽ gửi). Khóa chống trùng
 * theo người + tuần.
 */
function defaultRhythmPush(db: Db): RhythmPushFn {
  return (userId, msg) => enqueuePush(db, userId, msg, { dedupeKey: `rhythm:${userId}:${msg.tag}`, kind: "rhythm_nudge" });
}

/**
 * Handler domain cho InlineJobRunner. `cleanupProofMedia` / `cleanupTipMedia` cần kho lưu trữ nên do tầng api đăng ký
 * (runCron). `rhythmPush`: hàm xếp hàng web push cho lời nhắc nhịp tuần (D96) — bỏ trống thì chỉ có thông báo trong ứng dụng.
 */
export function createDomainJobHandlers(db: Db, o: { rhythmPush?: RhythmPushFn } = {}): Partial<Record<JobName, JobHandler>> {
  return {
    rhythmNudge: () => sendRhythmNudges(db, { push: o.rhythmPush ?? defaultRhythmPush(db) }),
    recapReady: () => notifyRecapReady(db),
    squadWeekDone: () => completeSquadWeeks(db),
    reassignExpiredReviews: () => reassignExpiredReviews(db),
    expireStaleProofs: () => expireStaleProofs(db),
    topUpReviewers: () => topUpReviewers(db),
    weeklyReputationRecovery: () => weeklyReputationRecovery(db),
    closeExpiredProposals: () => closeExpiredProposals(db),
    closeDuels: () => closeDuels(db),
    cleanupTransient: () => cleanupTransient(db),
  };
}
