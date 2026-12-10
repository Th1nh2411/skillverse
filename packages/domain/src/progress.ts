/**
 * Tiến độ mốc gộp theo (người dùng, kỹ năng) — nền chung của lớp trò chơi nhẹ (D101–D106): bạn đồng hành, thẻ nhân vật.
 * CHỈ ĐỌC. `selfLevel` cùng quy tắc với computeSelfLevel (mốc 1..L liên tiếp đã xác thực hoặc đã tự đánh dấu), nên
 * "số mốc đã làm" của một kỹ năng = selfLevel = max(tự đánh dấu, đã xác thực). Chỉ tính kỹ năng đang hoạt động.
 */
import { Prisma } from "@skillverse/db";
import type { Db } from "./db";

export type SkillProgressRow = {
  userId: string;
  skillId: string;
  categoryId: string;
  /** Số mốc đã được cộng đồng xác thực (user_skills.level, chặn trên bởi maxLevel). */
  verified: number;
  /** Số mốc đã làm = selfLevel ≥ verified. */
  done: number;
};

/** Một truy vấn cho mọi người dùng trong `userIds` (danh sách rỗng → không truy vấn). */
export async function loadSkillProgress(db: Db, userIds: string[]): Promise<SkillProgressRow[]> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];
  const rows = await db.$queryRaw<{ user_id: string; skill_id: string; category_id: string; verified: number; done: number }[]>`
    SELECT us.user_id, us.skill_id, s.category_id,
      LEAST(us.level, s.max_level)::int AS verified,
      GREATEST(
        LEAST(us.level, s.max_level),
        COALESCE(
          (
            SELECT MIN(sl.level) - 1 FROM skill_levels sl
            WHERE sl.skill_id = s.id AND sl.level > us.level AND sl.level <= s.max_level
              AND NOT EXISTS (SELECT 1 FROM milestone_checks mc WHERE mc.user_id = us.user_id AND mc.skill_level_id = sl.id)
          ),
          s.max_level
        )
      )::int AS done
    FROM user_skills us
    JOIN skills s ON s.id = us.skill_id AND s.status = 'active'
    WHERE us.user_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
  return rows.map((r) => ({
    userId: r.user_id,
    skillId: r.skill_id,
    categoryId: r.category_id,
    verified: Number(r.verified),
    done: Number(r.done),
  }));
}

export type ProgressTotals = { done: number; verified: number };

/** Tổng số mốc đã làm / đã xác thực theo người dùng. */
export function totalsByUser(rows: SkillProgressRow[]): Map<string, ProgressTotals> {
  const map = new Map<string, ProgressTotals>();
  for (const r of rows) {
    const t = map.get(r.userId) ?? { done: 0, verified: 0 };
    t.done += r.done;
    t.verified += r.verified;
    map.set(r.userId, t);
  }
  return map;
}
