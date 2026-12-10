/**
 * "Đang học kỹ năng này" (D83): những người đang theo / luyện một kỹ năng, xếp theo hoạt động gần nhất.
 *
 * Ai được liệt kê — MỘT điều kiện dùng chung cho danh sách, số đếm, ảnh xem trước và số người ở từng mốc:
 * - có `user_skills` hoặc `skill_follows` với kỹ năng;
 * - tài khoản còn hoạt động: chưa xóa, `status = active` (loại `restricted` / `banned`), không có xử phạt
 *   `suspension` / `post_ban` đang hiệu lực;
 * - chưa tắt `users.show_in_learners`;
 * - KHÔNG thuộc nhóm dưới 16 tuổi (D78). Người CHƯA khai tuổi (`age_band` null) có thể là trẻ nhỏ nên chỉ được liệt kê
 *   khi đã có hoạt động vốn công khai ở kỹ năng này: mốc đã được cộng đồng xác thực (level ≥ 1) hoặc một bài viết
 *   còn hiển thị. Chỉ tự đánh dấu / theo dõi thì chưa hiện cho tới khi khai năm sinh.
 *
 * "Hoạt động gần nhất" = thời điểm mới nhất trong: theo dõi kỹ năng, tự đánh dấu mốc, mốc được xác thực, bài viết /
 * mẹo gắn kỹ năng. KHÔNG tính bằng chứng đang chờ duyệt hay đã trượt — thứ tự danh sách không được làm lộ người nộp
 * với người duyệt (người nộp luôn ẩn danh trong vòng duyệt).
 */
import { Prisma } from "@skillverse/db";
import { loadCompanionBadges, type CompanionBadge } from "./companion";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { loadLevelTitles } from "./milestones";
import type { UserSummary } from "./userSummary";

export const LEARNERS_MAX_LIMIT = 30;
export const LEARNER_PREVIEW_SIZE = 5;

export type Learner = UserSummary & {
  /** Tiến độ hiển thị ở kỹ năng này (tự đánh dấu hoặc đã xác thực — D73). */
  selfLevel: number;
  selfLevelTitle: string | null;
  /** Số mốc của kỹ năng này đã được cộng đồng xác thực (= level đã xác thực). */
  verifiedCount: number;
  /** Người xem đang theo dõi người này (false khi là khách hoặc là chính mình). */
  followedByMe: boolean;
  /** Dòng này là chính người xem (UI ẩn nút theo dõi). */
  isMe: boolean;
  /** Bạn đồng hành (D101) — chỉ loài + giai đoạn; null khi chưa chọn. */
  companion: CompanionBadge | null;
};

export type LearnersPage = { items: Learner[]; nextCursor: string | null; total: number };

export type LearnerStats = {
  learnerCount: number;
  /** Tối đa 5 người hoạt động gần nhất — để vẽ chồng ảnh đại diện. */
  learnerPreview: UserSummary[];
  /** level → số người đang Ở mốc đó, tức mốc kế tiếp của họ (tiến độ = level − 1). Người đã xong mốc cuối không tính. */
  atLevel: Map<number, number>;
};

type Cursor = { t: string; id: string };

function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

function decodeCursor(s: string | null | undefined): Cursor | null {
  if (!s) return null;
  try {
    const c = JSON.parse(Buffer.from(s, "base64url").toString()) as Cursor;
    if (typeof c.t === "string" && !Number.isNaN(Date.parse(c.t)) && /^[0-9a-f-]{36}$/.test(c.id)) return c;
  } catch {
    // bỏ qua
  }
  throw new DomainError("BAD_REQUEST", "Con trỏ phân trang không hợp lệ.");
}

/**
 * CTE `l`: người học được phép hiển thị của một kỹ năng, kèm level đã xác thực, tiến độ tự đánh dấu (self_level, cùng
 * quy tắc với computeSelfLevel: mốc 1..L liên tiếp đã xác thực hoặc đã tự đánh dấu) và thời điểm hoạt động gần nhất
 * (làm tròn mili giây để con trỏ phân trang khớp với Date của JS).
 */
function learnersCte(skillId: string, now: Date): Prisma.Sql {
  return Prisma.sql`
    WITH sk AS (SELECT id, max_level FROM skills WHERE id = ${skillId}::uuid),
    base AS (
      SELECT u.id, u.handle, u.display_name, u.avatar_url, u.is_founding,
             COALESCE(us.level, 0) AS level, us.updated_at AS skill_at, sf.created_at AS follow_at
      FROM users u
      LEFT JOIN user_skills us ON us.user_id = u.id AND us.skill_id = ${skillId}::uuid
      LEFT JOIN skill_follows sf ON sf.user_id = u.id AND sf.skill_id = ${skillId}::uuid
      WHERE (us.user_id IS NOT NULL OR sf.user_id IS NOT NULL)
        AND u.deleted_at IS NULL
        AND u.status = 'active'
        AND u.show_in_learners
        AND NOT EXISTS (
          SELECT 1 FROM sanctions s
          WHERE s.user_id = u.id AND s.kind IN ('suspension', 'post_ban')
            AND s.starts_at <= ${now} AND (s.ends_at IS NULL OR s.ends_at > ${now})
        )
        AND (
          u.age_band IN ('16_17', '18p')
          OR (
            u.age_band IS NULL
            AND (
              COALESCE(us.level, 0) >= 1
              OR EXISTS (
                SELECT 1 FROM posts p
                WHERE p.author_id = u.id AND p.skill_id = ${skillId}::uuid AND p.deleted_at IS NULL
              )
            )
          )
        )
    ),
    l AS (
      SELECT b.*,
        GREATEST(
          LEAST(b.level, sk.max_level),
          COALESCE(
            (
              SELECT MIN(sl.level) - 1 FROM skill_levels sl
              WHERE sl.skill_id = sk.id AND sl.level > b.level AND sl.level <= sk.max_level
                AND NOT EXISTS (SELECT 1 FROM milestone_checks mc WHERE mc.user_id = b.id AND mc.skill_level_id = sl.id)
            ),
            sk.max_level
          )
        ) AS self_level,
        sk.max_level,
        date_trunc('milliseconds', GREATEST(
          b.skill_at,
          b.follow_at,
          (
            SELECT MAX(mc.created_at) FROM milestone_checks mc
            JOIN skill_levels sl ON sl.id = mc.skill_level_id
            WHERE mc.user_id = b.id AND sl.skill_id = sk.id
          ),
          (
            SELECT MAX(p.created_at) FROM posts p
            WHERE p.author_id = b.id AND p.skill_id = sk.id AND p.deleted_at IS NULL AND p.kind::text <> 'proof'
          )
        )) AS activity_at
      FROM base b CROSS JOIN sk
    )`;
}

async function activeSkill(db: Db, slug: string) {
  const skill = await db.skill.findFirst({ where: { slug, status: "active" }, select: { id: true } });
  if (!skill) throw new DomainError("NOT_FOUND", "Không tìm thấy kỹ năng.");
  return skill;
}

type Row = {
  id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  is_founding: boolean;
  level: number;
  self_level: number;
  activity_at: Date;
};

/**
 * Danh sách người đang học một kỹ năng (công khai — khách xem được; `followedByMe` = false với khách).
 * Hoạt động gần nhất trước; con trỏ mờ; `limit` tối đa 30. `total` = tổng số người được liệt kê.
 */
export async function listLearners(
  db: Db,
  p: { skillSlug: string; viewerId?: string | null; cursor?: string | null; limit?: number; now?: Date },
): Promise<LearnersPage> {
  const now = p.now ?? new Date();
  const limit = Math.max(1, Math.min(p.limit ?? 20, LEARNERS_MAX_LIMIT));
  const cursor = decodeCursor(p.cursor);
  const skill = await activeSkill(db, p.skillSlug);
  const after = cursor
    ? Prisma.sql`WHERE (l.activity_at, l.id) < (${new Date(cursor.t)}::timestamptz, ${cursor.id}::uuid)`
    : Prisma.empty;
  const cte = learnersCte(skill.id, now);
  const [rows, totals] = await Promise.all([
    db.$queryRaw<Row[]>`${cte}
      SELECT l.id, l.handle, l.display_name, l.avatar_url, l.is_founding, l.level, l.self_level, l.activity_at
      FROM l ${after}
      ORDER BY l.activity_at DESC, l.id DESC
      LIMIT ${limit + 1}`,
    db.$queryRaw<{ n: number }[]>`${cte} SELECT COUNT(*)::int AS n FROM l`,
  ]);
  const page = rows.slice(0, limit);
  const ids = page.map((r) => r.id);
  const [titleOf, companions, follows] = await Promise.all([
    loadLevelTitles(db, [skill.id]),
    loadCompanionBadges(db, ids),
    p.viewerId && ids.length > 0
      ? db.follow.findMany({ where: { followerId: p.viewerId, followeeId: { in: ids } }, select: { followeeId: true } })
      : Promise.resolve([] as { followeeId: string }[]),
  ]);
  const followed = new Set(follows.map((f) => f.followeeId));
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      handle: r.handle,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      isFounding: r.is_founding,
      selfLevel: Number(r.self_level),
      selfLevelTitle: titleOf(skill.id, Number(r.self_level)),
      verifiedCount: Number(r.level),
      followedByMe: followed.has(r.id),
      isMe: !!p.viewerId && p.viewerId === r.id,
      companion: companions.get(r.id) ?? null,
    })),
    nextCursor: rows.length > limit && last ? encodeCursor({ t: last.activity_at.toISOString(), id: last.id }) : null,
    total: Number(totals[0]?.n ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Số liệu gọn cho trang chi tiết kỹ năng (không phụ thuộc người xem → cache được)
// ---------------------------------------------------------------------------

const STATS_TTL_MS = 60_000;
const STATS_CACHE_MAX = 500;
const statsCache = new Map<string, { at: number; value: LearnerStats }>();

/** Bỏ cache số liệu người học: một kỹ năng (sau khi ai đó tự đánh dấu mốc) hoặc tất cả (test, đổi quyền riêng tư). */
export function clearLearnerStatsCache(skillId?: string): void {
  if (skillId) statsCache.delete(skillId);
  else statsCache.clear();
}

/**
 * Số người học, 5 ảnh xem trước và số người ở từng mốc — HAI truy vấn gộp cho cả kỹ năng.
 * Kết quả không phụ thuộc người xem nên được giữ trong bộ nhớ instance 60 giây (`cacheMs: 0` để tắt): số liệu có thể
 * trễ tối đa một phút sau khi ai đó tắt hiển thị / bị ẩn; danh sách đầy đủ (`listLearners`) luôn đọc trực tiếp.
 */
export async function getLearnerStats(
  db: Db,
  p: { skillId: string; now?: Date; cacheMs?: number },
): Promise<LearnerStats> {
  const ttl = p.cacheMs ?? STATS_TTL_MS;
  const hit = statsCache.get(p.skillId);
  if (ttl > 0 && hit && Date.now() - hit.at < ttl) return hit.value;
  const now = p.now ?? new Date();
  const cte = learnersCte(p.skillId, now);
  const [counts, preview] = await Promise.all([
    db.$queryRaw<{ self_level: number; done: boolean; n: number }[]>`${cte}
      SELECT l.self_level, (l.self_level >= l.max_level) AS done, COUNT(*)::int AS n
      FROM l GROUP BY l.self_level, (l.self_level >= l.max_level)`,
    db.$queryRaw<Row[]>`${cte}
      SELECT l.id, l.handle, l.display_name, l.avatar_url, l.is_founding, l.level, l.self_level, l.activity_at
      FROM l ORDER BY l.activity_at DESC, l.id DESC LIMIT ${LEARNER_PREVIEW_SIZE}`,
  ]);
  const atLevel = new Map<number, number>();
  let learnerCount = 0;
  for (const c of counts) {
    learnerCount += Number(c.n);
    if (!c.done) atLevel.set(Number(c.self_level) + 1, Number(c.n));
  }
  const value: LearnerStats = {
    learnerCount,
    learnerPreview: preview.map((r) => ({
      handle: r.handle,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      isFounding: r.is_founding,
    })),
    atLevel,
  };
  if (ttl > 0) {
    if (statsCache.size >= STATS_CACHE_MAX) statsCache.clear();
    statsCache.set(p.skillId, { at: Date.now(), value });
  }
  return value;
}

// ---------------------------------------------------------------------------
// Quyền riêng tư
// ---------------------------------------------------------------------------

/** Bật / tắt việc xuất hiện trong danh sách "Đang học kỹ năng này". Chỉ sửa dữ liệu của chính người gọi. */
export async function updatePrivacy(
  db: Db,
  p: { userId: string; showInLearners: boolean },
): Promise<{ showInLearners: boolean }> {
  const r = await db.user.updateMany({
    where: { id: p.userId, deletedAt: null },
    data: { showInLearners: p.showInLearners },
  });
  if (r.count === 0) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  clearLearnerStatsCache();
  return { showInLearners: p.showInLearners };
}
