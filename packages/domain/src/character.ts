/**
 * Thẻ nhân vật (D102) — lớp trò chơi nhẹ "Sổ tay thám hiểm". CHỈ ĐỌC, mọi thứ suy ra từ mốc đã làm:
 * - `stats`: mỗi danh mục kỹ năng là một chỉ số (đã làm / đã xác thực / tổng số mốc + điểm 0–100).
 * - `class` ("nghề"): danh hiệu vui theo danh mục mạnh nhất và độ rộng — bảng tên nằm trong app_config.character_rules.
 * - `journey`: vài con số về hành trình của CHÍNH người đó. Không so sánh / xếp hạng với người khác.
 */
import { getConfig } from "./config";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { hasWeeklyActivity } from "./companion";
import { loadSkillProgress, type SkillProgressRow } from "./progress";

// ---------------------------------------------------------------------------
// Cấu hình (app_config.character_rules — migration 0018)
// ---------------------------------------------------------------------------

export type CharacterClassDef = { key: string; title: string };

export type CharacterRules = {
  /** Điểm thô cho một mốc mới chỉ tự đánh dấu. */
  self_weight: number;
  /** Điểm thô cho một mốc đã được cộng đồng xác thực (luôn được coi là ≥ self_weight). */
  verified_weight: number;
  /** Điểm thô để đạt 100 — cùng một thang cho mọi danh mục. */
  points_for_max: number;
  /** Số mũ của đường cong (< 1 = những mốc đầu tiên tăng điểm nhanh hơn). */
  exponent: number;
  broad_min_categories: number;
  broad_min_score: number;
  pair_min_score: number;
  pair_ratio: number;
  /** Thứ tự ưu tiên khi các danh mục hòa nhau hoàn toàn (slug); danh mục ngoài danh sách xếp sau theo slug. */
  tie_order: string[];
  novice: CharacterClassDef;
  broad: CharacterClassDef;
  /** Danh mục đứng đầu chưa có trong `categories`. */
  fallback: CharacterClassDef;
  /** slug danh mục → nghề khi danh mục đó đứng đầu; `suffix` ghép sau title của danh mục đầu khi nó đứng thứ hai. */
  categories: Record<string, CharacterClassDef & { suffix?: string }>;
  /** "<slug đầu>+<slug thứ hai>" → tên riêng cho cặp đó (ghi đè cách ghép mặc định). */
  pair_overrides?: Record<string, string>;
};

export function getCharacterRules(db: Db): Promise<CharacterRules> {
  return getConfig<CharacterRules>(db, "character_rules");
}

// ---------------------------------------------------------------------------
// Hàm thuần
// ---------------------------------------------------------------------------

/**
 * Điểm 0–100 của một danh mục = 100 × min(1, điểm thô / points_for_max) ^ exponent. Đơn điệu: thêm một mốc (tự đánh
 * dấu hoặc xác thực) không bao giờ làm giảm điểm; xác thực một mốc đã tự đánh dấu cũng không làm giảm. Cùng một thang
 * cho mọi danh mục (không chia theo cỡ danh mục) nên các chỉ số so được với nhau và không đổi khi danh mục có thêm
 * kỹ năng. `total` chỉ dùng để chặn: danh mục không có mốc nào → 0.
 */
export function characterScore(
  p: { done: number; verified: number; total: number },
  rules: Pick<CharacterRules, "self_weight" | "verified_weight" | "points_for_max" | "exponent">,
): number {
  const selfW = Math.max(0, rules.self_weight);
  const verW = Math.max(selfW, rules.verified_weight);
  const verified = Math.max(0, Math.min(p.verified, p.done));
  const points = selfW * (Math.max(0, p.done) - verified) + verW * verified;
  if (points <= 0 || p.total <= 0) return 0;
  const denom = rules.points_for_max > 0 ? rules.points_for_max : verW * p.total;
  if (denom <= 0) return 0;
  const exp = rules.exponent > 0 ? rules.exponent : 1;
  // Có mốc thì tối thiểu 1 điểm để thanh chỉ số không trống.
  return Math.max(1, Math.min(100, Math.round(100 * Math.min(1, points / denom) ** exp)));
}

export type CharacterStat = {
  categorySlug: string;
  categoryName: string;
  /** Số mốc đã làm trong danh mục: Σ max(tự đánh dấu, đã xác thực) theo từng kỹ năng. */
  done: number;
  /** Số mốc đã được cộng đồng xác thực. */
  verified: number;
  /** Tổng số mốc của danh mục (5 × số kỹ năng đang hoạt động khi mỗi kỹ năng có 5 mốc). */
  total: number;
  /** 0–100 theo app_config.character_rules. */
  score: number;
};

export type CharacterClass = {
  /** Khóa ổn định cho UI: `linh_moi`, `da_tai`, khóa của danh mục (vd. `tho_rung`) hoặc cặp `<đầu>__<thứ hai>`. */
  key: string;
  /** Danh hiệu hiển thị (vd. "Thợ rừng khéo tay"). */
  title: string;
  /** Danh mục đứng đầu / thứ hai làm nên nghề này (null với Lính mới, Người đa tài). */
  primaryCategory: string | null;
  secondaryCategory: string | null;
};

/** Xếp danh mục: điểm ↓, số mốc đã xác thực ↓, số mốc đã làm ↓, rồi `tie_order`, cuối cùng theo slug. */
export function rankCategories<T extends Pick<CharacterStat, "categorySlug" | "score" | "verified" | "done">>(
  stats: T[],
  tieOrder: string[],
): T[] {
  const pos = (slug: string) => {
    const i = tieOrder.indexOf(slug);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...stats].sort(
    (a, b) =>
      b.score - a.score ||
      b.verified - a.verified ||
      b.done - a.done ||
      pos(a.categorySlug) - pos(b.categorySlug) ||
      (a.categorySlug < b.categorySlug ? -1 : a.categorySlug > b.categorySlug ? 1 : 0),
  );
}

/**
 * Nghề — tất định theo chỉ số:
 * 1. chưa làm mốc nào → `novice` ("Lính mới");
 * 2. ≥ `broad_min_categories` danh mục đạt `broad_min_score` → `broad` ("Người đa tài");
 * 3. danh mục thứ hai đạt `pair_min_score` và ≥ `pair_ratio` × điểm danh mục đầu → nghề ghép
 *    ("<title đầu> <suffix thứ hai>", vd. "Thợ rừng khéo tay"; hoặc `pair_overrides`);
 * 4. còn lại → nghề của danh mục đầu (danh mục lạ → `fallback`).
 */
export function deriveClass(
  stats: Pick<CharacterStat, "categorySlug" | "score" | "verified" | "done">[],
  rules: CharacterRules,
): CharacterClass {
  const active = rankCategories(
    stats.filter((s) => s.done > 0),
    rules.tie_order ?? [],
  );
  const top = active[0];
  if (!top) return { ...pick(rules.novice), primaryCategory: null, secondaryCategory: null };
  const broad = active.filter((s) => s.score >= rules.broad_min_score).length;
  if (rules.broad_min_categories > 0 && broad >= rules.broad_min_categories) {
    return { ...pick(rules.broad), primaryCategory: null, secondaryCategory: null };
  }
  const first = rules.categories?.[top.categorySlug];
  if (!first) return { ...pick(rules.fallback), primaryCategory: top.categorySlug, secondaryCategory: null };
  const second = active[1];
  const secondDef = second ? rules.categories?.[second.categorySlug] : undefined;
  if (second && secondDef && second.score >= rules.pair_min_score && second.score >= rules.pair_ratio * top.score) {
    const override = rules.pair_overrides?.[`${top.categorySlug}+${second.categorySlug}`];
    const title = override ?? (secondDef.suffix ? `${first.title} ${secondDef.suffix}` : null);
    if (title) {
      return { key: `${first.key}__${secondDef.key}`, title, primaryCategory: top.categorySlug, secondaryCategory: second.categorySlug };
    }
  }
  return { ...pick(first), primaryCategory: top.categorySlug, secondaryCategory: null };
}

const pick = (d: CharacterClassDef): CharacterClassDef => ({ key: d.key, title: d.title });

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

export type CharacterJourney = {
  /** Số kỹ năng đã làm ít nhất một mốc. */
  skillsStarted: number;
  /** Tổng số mốc đã làm (tự đánh dấu hoặc đã xác thực). */
  milestonesDone: number;
  /** Tổng số mốc đã được cộng đồng xác thực. */
  verifiedCount: number;
  /** Tổng số tuần có luyện (nhịp tuần D95); null khi DB chưa có dữ liệu nhịp tuần. */
  weeksPracticed: number | null;
};

export type CharacterView = { stats: CharacterStat[]; class: CharacterClass; journey: CharacterJourney };

async function countWeeksPracticed(db: Db, userId: string): Promise<number | null> {
  if (!(await hasWeeklyActivity(db))) return null;
  const rows = await db.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM weekly_activity WHERE user_id = ${userId}::uuid`;
  return Number(rows[0]?.n ?? 0);
}

/**
 * Thẻ nhân vật của một người. Người gọi chịu trách nhiệm kiểm tra quyền xem hồ sơ (getProfile / getMyCharacter).
 * Chỉ số có đủ mọi danh mục đang có kỹ năng hoạt động (kể cả danh mục người này chưa làm gì: done = 0, score = 0),
 * theo thứ tự `tie_order` rồi tên — ổn định để UI vẽ.
 */
export async function getCharacter(db: Db, p: { userId: string; progress?: SkillProgressRow[] }): Promise<CharacterView> {
  const [rules, categories, totals, progress, weeksPracticed] = await Promise.all([
    getCharacterRules(db),
    db.category.findMany({ select: { id: true, slug: true, name: true } }),
    db.skill.groupBy({ by: ["categoryId"], where: { status: "active" }, _sum: { maxLevel: true } }),
    p.progress ? Promise.resolve(p.progress) : loadSkillProgress(db, [p.userId]),
    countWeeksPracticed(db, p.userId),
  ]);
  const mine = progress.filter((r) => r.userId === p.userId);
  const totalOf = new Map(totals.map((t) => [t.categoryId, t._sum.maxLevel ?? 0]));
  const order = rules.tie_order ?? [];
  const pos = (slug: string) => (order.includes(slug) ? order.indexOf(slug) : Number.MAX_SAFE_INTEGER);
  const stats: CharacterStat[] = categories
    .filter((c) => (totalOf.get(c.id) ?? 0) > 0)
    .map((c) => {
      const rows = mine.filter((r) => r.categoryId === c.id);
      const done = rows.reduce((n, r) => n + r.done, 0);
      const verified = rows.reduce((n, r) => n + r.verified, 0);
      const total = totalOf.get(c.id) ?? 0;
      return { categorySlug: c.slug, categoryName: c.name, done, verified, total, score: characterScore({ done, verified, total }, rules) };
    })
    .sort((a, b) => pos(a.categorySlug) - pos(b.categorySlug) || a.categoryName.localeCompare(b.categoryName, "vi"));
  return {
    stats,
    class: deriveClass(stats, rules),
    journey: {
      skillsStarted: mine.filter((r) => r.done > 0).length,
      milestonesDone: mine.reduce((n, r) => n + r.done, 0),
      verifiedCount: mine.reduce((n, r) => n + r.verified, 0),
      weeksPracticed,
    },
  };
}

/** Thẻ nhân vật của tôi (character.me). */
export async function getMyCharacter(db: Db, p: { userId: string }): Promise<CharacterView> {
  const u = await db.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { id: true } });
  if (!u) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  return getCharacter(db, { userId: u.id });
}
