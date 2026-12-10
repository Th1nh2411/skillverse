/**
 * Bạn đồng hành (D101) — lớp trò chơi nhẹ "Sổ tay thám hiểm".
 * - Bảng `companions` chỉ lưu LỰA CHỌN của người dùng (loài, tên). Mọi thứ còn lại SUY RA mỗi lần đọc:
 *   `stage` 1–5 từ tổng số mốc đã làm, `mood` từ hoạt động gần đây, `accessories` từ thành tích.
 * - Không bao giờ có tâm trạng tiêu cực (không đói / buồn / "nhớ bạn"), không xu, không cửa hàng, không năng lượng.
 * - Không ghi `user_skills.level`, không XP, không uy tín.
 */
import {
  COMPANION_ACCESSORIES,
  COMPANION_MAX_STAGE,
  COMPANION_SPECIES,
  COMPANION_SPECIES_NAMES,
  companionName,
  type CompanionAccessory,
  type CompanionMood,
  type CompanionSpecies,
} from "@skillverse/validation";
import { recordEvent } from "./analytics";
import { getConfig } from "./config";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";
import { loadSkillProgress, totalsByUser, type SkillProgressRow } from "./progress";
import { getRhythm } from "./rhythm";

// ---------------------------------------------------------------------------
// Cấu hình (app_config.companion_rules — migration 0018)
// ---------------------------------------------------------------------------

export type CompanionRules = {
  /** Tổng số mốc đã làm để đạt giai đoạn 1, 2, … (tăng dần; phần tử đầu thường là 0). */
  stage_thresholds: number[];
  /** Vừa xong mốc / đăng mẹo trong ngần này giờ → "celebrating". */
  celebrate_hours?: number;
  /** Phụ kiện của thành viên sáng lập (bỏ trống = không có). */
  founding_accessory?: string;
  /** slug danh mục → phụ kiện khi có ≥ 1 mốc đã xác thực trong danh mục. */
  category_accessories?: Record<string, string>;
};

export function getCompanionRules(db: Db): Promise<CompanionRules> {
  return getConfig<CompanionRules>(db, "companion_rules");
}

// ---------------------------------------------------------------------------
// Hàm thuần
// ---------------------------------------------------------------------------

function cleanThresholds(thresholds: number[]): number[] {
  return thresholds
    .filter((t) => Number.isFinite(t))
    .slice(0, COMPANION_MAX_STAGE)
    .sort((a, b) => a - b);
}

/** Giai đoạn 1..5 = số ngưỡng đã đạt (tối thiểu 1 — bạn đồng hành luôn có mặt, kể cả khi chưa làm mốc nào). */
export function companionStage(milestonesDone: number, thresholds: number[]): number {
  const reached = cleanThresholds(thresholds).filter((t) => milestonesDone >= t).length;
  return Math.max(1, Math.min(COMPANION_MAX_STAGE, reached));
}

/** Số mốc cần có để lên giai đoạn kế tiếp (null khi đã ở giai đoạn cuối). */
export function companionNextStageAt(milestonesDone: number, thresholds: number[]): number | null {
  const next = cleanThresholds(thresholds).find((t) => t > milestonesDone);
  return next ?? null;
}

/**
 * Tâm trạng — chỉ có ba giá trị, không giá trị nào tiêu cực. Ưu tiên: vừa có thành quả → `celebrating`;
 * đang ở tuần nghỉ của nhịp tuần → `resting`; còn lại → `idle` (kể cả khi đã lâu không vào ứng dụng).
 */
export function companionMood(p: { recentWin: boolean; restWeek: boolean }): CompanionMood {
  if (p.recentWin) return "celebrating";
  if (p.restWeek) return "resting";
  return "idle";
}

const isAccessory = (k: unknown): k is CompanionAccessory =>
  typeof k === "string" && (COMPANION_ACCESSORIES as readonly string[]).includes(k);

/**
 * Phụ kiện trang trí: khăn sáng lập (nếu là thành viên sáng lập) + một món cho mỗi danh mục có ≥ 1 mốc ĐÃ XÁC THỰC.
 * Thứ tự ổn định: khăn sáng lập trước, rồi theo slug danh mục. Khóa lạ trong cấu hình bị bỏ qua.
 */
export function deriveAccessories(
  p: { isFounding: boolean; verifiedCategorySlugs: Iterable<string> },
  rules: Pick<CompanionRules, "founding_accessory" | "category_accessories">,
): CompanionAccessory[] {
  const out: CompanionAccessory[] = [];
  const add = (k: unknown) => {
    if (isAccessory(k) && !out.includes(k)) out.push(k);
  };
  if (p.isFounding) add(rules.founding_accessory);
  const map = rules.category_accessories ?? {};
  for (const slug of [...new Set(p.verifiedCategorySlugs)].sort()) add(map[slug]);
  return out;
}

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

/** Bản gọn hiển thị trên hồ sơ (của mình và công khai). */
export type CompanionView = {
  species: CompanionSpecies;
  name: string | null;
  /** 1..5, suy ra từ tổng số mốc đã làm. */
  stage: number;
  mood: CompanionMood;
  accessories: CompanionAccessory[];
};

/** Bản đầy đủ cho chính chủ (companion.me / choose / rename). */
export type CompanionDetail = CompanionView & {
  speciesName: string;
  /** Tổng số mốc đã làm (tự đánh dấu hoặc đã xác thực) trên mọi kỹ năng đang hoạt động. */
  milestonesDone: number;
  /** Số mốc cần có để lên giai đoạn kế tiếp; null khi đã ở giai đoạn cuối. */
  nextStageAt: number | null;
  chosenAt: Date;
};

/** Bản tối giản cho danh sách (người học): chỉ loài + giai đoạn. */
export type CompanionBadge = { species: CompanionSpecies; stage: number };

const toSpecies = (s: string): CompanionSpecies | null =>
  (COMPANION_SPECIES as readonly string[]).includes(s) ? (s as CompanionSpecies) : null;

/** Có thành quả trong `hours` giờ gần đây: tự đánh dấu mốc, mốc được xác thực, hoặc đăng mẹo còn hiển thị. */
async function hasRecentWin(db: Db, userId: string, now: Date, hours: number): Promise<boolean> {
  const cut = new Date(now.getTime() - hours * 3_600_000);
  const rows = await db.$queryRaw<{ win: boolean }[]>`
    SELECT (
      EXISTS (SELECT 1 FROM milestone_checks mc WHERE mc.user_id = ${userId}::uuid AND mc.created_at > ${cut} AND mc.created_at <= ${now})
      OR EXISTS (
        SELECT 1 FROM proofs p
        WHERE p.user_id = ${userId}::uuid AND p.status = 'passed' AND p.deleted_at IS NULL
          AND p.decided_at > ${cut} AND p.decided_at <= ${now}
      )
      OR EXISTS (
        SELECT 1 FROM posts t
        WHERE t.author_id = ${userId}::uuid AND t.kind::text = 'tip' AND t.deleted_at IS NULL
          AND t.created_at > ${cut} AND t.created_at <= ${now}
      )
    ) AS win`;
  return rows[0]?.win === true;
}

let weeklyTable: { at: number; exists: boolean } | undefined;

/**
 * Bảng `weekly_activity` (nhịp tuần D95, migration 0017) đã có trên DB này chưa. Lớp trò chơi không phụ thuộc cứng vào
 * migration đó: thiếu bảng → không có "tuần nghỉ" / `weeksPracticed`. Kết quả nhớ 60 giây trong bộ nhớ instance.
 */
export async function hasWeeklyActivity(db: Db): Promise<boolean> {
  if (weeklyTable && (weeklyTable.exists || Date.now() - weeklyTable.at < 60_000)) return weeklyTable.exists;
  const rows = await db.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public.weekly_activity') IS NOT NULL AS ok`;
  weeklyTable = { at: Date.now(), exists: rows[0]?.ok === true };
  return weeklyTable.exists;
}

/**
 * "Tuần nghỉ" theo nhịp tuần (D95): tuần này chưa luyện và tuần vừa rồi là tuần nghỉ được tha — nhịp vẫn còn nguyên,
 * bạn đồng hành chỉ đang nghỉ ngơi. Thiếu bảng / cấu hình nhịp tuần → false.
 */
async function isRestWeek(db: Db, userId: string, now: Date): Promise<boolean> {
  if (!(await hasWeeklyActivity(db))) return false;
  const cfg = await db.appConfig.findUnique({ where: { key: "weekly_rhythm" }, select: { key: true } });
  if (!cfg) return false;
  const r = await getRhythm(db, { userId, now });
  const lastWeek = r.weeks[r.weeks.length - 2];
  return !r.thisWeekDone && r.currentWeeks > 0 && lastWeek?.state === "rest";
}

type CompanionRow = { userId: string; species: string; name: string | null; chosenAt: Date };

async function buildDetail(
  db: Db,
  row: CompanionRow,
  p: { isFounding: boolean; progress?: SkillProgressRow[]; now: Date },
): Promise<CompanionDetail | null> {
  const species = toSpecies(row.species);
  if (!species) return null;
  const [rules, progress] = await Promise.all([
    getCompanionRules(db),
    p.progress ? Promise.resolve(p.progress) : loadSkillProgress(db, [row.userId]),
  ]);
  const mine = progress.filter((r) => r.userId === row.userId);
  const done = mine.reduce((n, r) => n + r.done, 0);
  const verifiedCatIds = [...new Set(mine.filter((r) => r.verified >= 1).map((r) => r.categoryId))];
  const [cats, recentWin, restWeek] = await Promise.all([
    verifiedCatIds.length > 0
      ? db.category.findMany({ where: { id: { in: verifiedCatIds } }, select: { slug: true } })
      : Promise.resolve([] as { slug: string }[]),
    hasRecentWin(db, row.userId, p.now, rules.celebrate_hours ?? 24),
    isRestWeek(db, row.userId, p.now),
  ]);
  return {
    species,
    speciesName: COMPANION_SPECIES_NAMES[species],
    name: row.name,
    stage: companionStage(done, rules.stage_thresholds),
    mood: companionMood({ recentWin, restWeek }),
    accessories: deriveAccessories({ isFounding: p.isFounding, verifiedCategorySlugs: cats.map((c) => c.slug) }, rules),
    milestonesDone: done,
    nextStageAt: companionNextStageAt(done, rules.stage_thresholds),
    chosenAt: row.chosenAt,
  };
}

const toView = (d: CompanionDetail): CompanionView => ({
  species: d.species,
  name: d.name,
  stage: d.stage,
  mood: d.mood,
  accessories: d.accessories,
});

/**
 * Bạn đồng hành của một người để gắn vào hồ sơ (null = chưa chọn). Người gọi chịu trách nhiệm kiểm tra quyền xem hồ sơ
 * (getProfile đã chặn hồ sơ người dưới 16 tuổi trước khi gọi tới đây).
 */
export async function getCompanionView(
  db: Db,
  p: { userId: string; isFounding: boolean; progress?: SkillProgressRow[]; now?: Date },
): Promise<CompanionView | null> {
  const row = await db.companion.findUnique({ where: { userId: p.userId } });
  if (!row) return null;
  const d = await buildDetail(db, row, { isFounding: p.isFounding, progress: p.progress, now: p.now ?? new Date() });
  return d ? toView(d) : null;
}

/** Loài + giai đoạn cho một trang danh sách người dùng — HAI truy vấn cho cả trang, không truy vấn theo từng dòng. */
export async function loadCompanionBadges(db: Db, userIds: string[]): Promise<Map<string, CompanionBadge>> {
  const out = new Map<string, CompanionBadge>();
  if (userIds.length === 0) return out;
  const rows = await db.companion.findMany({ where: { userId: { in: [...new Set(userIds)] } }, select: { userId: true, species: true } });
  if (rows.length === 0) return out;
  const [rules, progress] = await Promise.all([getCompanionRules(db), loadSkillProgress(db, rows.map((r) => r.userId))]);
  const totals = totalsByUser(progress);
  for (const r of rows) {
    const species = toSpecies(r.species);
    if (species) out.set(r.userId, { species, stage: companionStage(totals.get(r.userId)?.done ?? 0, rules.stage_thresholds) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Thủ tục của chính chủ
// ---------------------------------------------------------------------------

async function activeUser(db: Db, userId: string) {
  const u = await db.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true, status: true, isFounding: true } });
  if (!u) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  if (u.status === "banned") throw new DomainError("FORBIDDEN", "Tài khoản đã bị khóa.");
  return u;
}

/** Chuẩn hóa + kiểm tra tên (cùng quy tắc với Zod để hàm domain an toàn khi được gọi trực tiếp). null / "" → xóa tên. */
function cleanName(raw: string | null): string | null {
  if (raw === null || raw.trim() === "") return null;
  const r = companionName.safeParse(raw);
  if (!r.success) throw new DomainError("BAD_REQUEST", r.error.issues[0]?.message ?? "Tên không hợp lệ.");
  return r.data;
}

/** Bạn đồng hành của tôi (null = chưa chọn). */
export async function getMyCompanion(db: Db, p: { userId: string; now?: Date }): Promise<CompanionDetail | null> {
  const u = await db.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { isFounding: true } });
  if (!u) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  const row = await db.companion.findUnique({ where: { userId: p.userId } });
  if (!row) return null;
  return buildDetail(db, row, { isFounding: u.isFounding, now: p.now ?? new Date() });
}

/**
 * Chọn hoặc đổi bạn đồng hành (đổi thoải mái, không mất gì — giai đoạn / phụ kiện đi theo người dùng chứ không theo loài).
 * `name`: undefined = giữ tên cũ; null / "" = xóa tên. Chỉ sửa dữ liệu của chính người gọi.
 */
export async function chooseCompanion(
  db: Db,
  p: { userId: string; species: string; name?: string | null; now?: Date },
): Promise<CompanionDetail> {
  const now = p.now ?? new Date();
  const species = toSpecies(p.species);
  if (!species) throw new DomainError("BAD_REQUEST", "Loài bạn đồng hành không hợp lệ.");
  const name = p.name === undefined ? undefined : cleanName(p.name);
  const { row, isFounding } = await withTx(db, async (tx) => {
    const u = await activeUser(tx, p.userId);
    const before = await tx.companion.findUnique({ where: { userId: u.id }, select: { species: true } });
    const saved = await tx.companion.upsert({
      where: { userId: u.id },
      create: { userId: u.id, species, name: name ?? null, chosenAt: now, updatedAt: now },
      update: { species, ...(name !== undefined ? { name } : {}), updatedAt: now },
    });
    if (!before || before.species !== species) {
      await recordEvent(tx, { name: "companion_choose", userId: u.id, props: { species, first: !before }, now });
    }
    return { row: saved, isFounding: u.isFounding };
  });
  return (await buildDetail(db, row, { isFounding, now }))!;
}

/** Đặt lại / xóa tên bạn đồng hành. Chưa chọn bạn đồng hành → PRECONDITION_FAILED. */
export async function renameCompanion(db: Db, p: { userId: string; name: string | null; now?: Date }): Promise<CompanionDetail> {
  const now = p.now ?? new Date();
  const name = cleanName(p.name);
  const { row, isFounding } = await withTx(db, async (tx) => {
    const u = await activeUser(tx, p.userId);
    const r = await tx.companion.updateMany({ where: { userId: u.id }, data: { name, updatedAt: now } });
    if (r.count === 0) throw new DomainError("PRECONDITION_FAILED", "Bạn chưa chọn bạn đồng hành.");
    return { row: (await tx.companion.findUniqueOrThrow({ where: { userId: u.id } })), isFounding: u.isFounding };
  });
  return (await buildDetail(db, row, { isFounding, now }))!;
}
