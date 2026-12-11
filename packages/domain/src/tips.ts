/**
 * "Mẹo nhanh" (D82): bài viết kind = tip gắn một kỹ năng (và tùy chọn một mốc), có thẻ các bước và một ảnh / clip.
 * - Đăng: cần đủ tuổi + không bị cấm đăng (assertCanPost), giới hạn số mẹo mỗi ngày (app_config.tip_limits).
 * - Đọc: CÔNG KHAI (khách xem được). Mẹo bị ẩn (deleted_at), của tài khoản bị khóa / dưới 16 tuổi, hoặc của kỹ năng
 *   không còn hoạt động bị loại ở MỌI danh sách.
 * - Domain chỉ trả KHÓA object của media (`TipMediaRef`); tầng api đổi thành URL ký có thời hạn.
 */
import { Prisma } from "@skillverse/db";
import { cleanTipBody, cleanTipLine, tipTextIssue, TIP_SITEMAP_MAX, TIP_TEXT_ISSUE_MESSAGES, type TipMediaKind, type TipSort } from "@skillverse/validation";
import { NOT_UNDER_16 } from "./age";
import { recordEvent } from "./analytics";
import { getConfig, getRarityThresholds, type MediaLimits, type RarityThresholds } from "./config";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";
import type { ReactionKind } from "./feed";
import { assertCanPost } from "./moderation";
import { rarityOf, type Rarity } from "./rarity";
import { hitRateLimit, rateLimitKey } from "./rateLimit";
import { recordWeeklyAction } from "./rhythm";
import { USER_SUMMARY_SELECT, type UserSummary } from "./userSummary";

/** app_config.tip_limits (migration 0014). */
export type TipLimits = {
  max_image_mb: number;
  image_types: string[];
  /** Số mẹo tối đa mỗi người mỗi ngày (cửa sổ cố định 24 giờ UTC). */
  max_per_day: number;
  /** Số URL upload tối đa mỗi người mỗi giờ. */
  presign_per_hour: number;
  /** Tác giả sửa được trong ngần này giờ sau khi đăng. */
  edit_window_hours: number;
};
/** app_config.tip_ranking: điểm = (save_weight·lưu + like_weight·cảm xúc + base) · 0.5^(tuổi theo ngày / half_life_days). */
export type TipRanking = { save_weight: number; like_weight: number; base: number; half_life_days: number };

export function getTipLimits(db: Db): Promise<TipLimits> {
  return getConfig<TipLimits>(db, "tip_limits");
}

const HOUR_MS = 3_600_000;
const DAY_S = 86_400;
const REACTIONS = ["like", "cheer"] as const;

// ---------------------------------------------------------------------------
// Kiểu trả về
// ---------------------------------------------------------------------------

/** Khóa object trong kho: `tips/img/…`, `tips/clip/…`, poster `tips/poster/…`. Không bao giờ trả thẳng cho client. */
export type TipMediaRef = { kind: TipMediaKind; key: string; posterKey: string | null };
export type TipMilestone = { skillLevelId: string; level: number; title: string | null };

/** Phần riêng của mẹo, gắn vào item feed / mục đã lưu (`tip`). */
export type TipPayload = {
  title: string;
  steps: string[];
  milestone: TipMilestone | null;
  media: TipMediaRef | null;
  saveCount: number;
  editedAt: Date | null;
};

export type TipView = TipPayload & {
  id: string;
  kind: "tip";
  body: string;
  createdAt: Date;
  /** Tóm tắt dùng chung (có `isFounding` — D84) + cấp tài khoản. */
  author: UserSummary & { accountLevel: number };
  skill: { id: string; slug: string; name: string; category: { slug: string; name: string }; rarity: Rarity };
  likeCount: number;
  commentCount: number;
  /** Cờ theo người xem — false / rỗng khi là khách. `liked` = có bất kỳ cảm xúc nào. */
  liked: boolean;
  myReactions: ReactionKind[];
  saved: boolean;
  isMine: boolean;
  /** Tác giả còn trong thời hạn sửa. */
  canEdit: boolean;
  /** Tác giả hoặc biên tập viên. */
  canDelete: boolean;
};

export const tipSelect = {
  id: true,
  title: true,
  body: true,
  steps: true,
  createdAt: true,
  editedAt: true,
  likeCount: true,
  commentCount: true,
  saveCount: true,
  authorId: true,
  mediaKind: true,
  mediaKey: true,
  posterKey: true,
  author: { select: { ...USER_SUMMARY_SELECT, accountLevel: true } },
  skill: { select: { id: true, slug: true, name: true, holderCount: true, category: { select: { slug: true, name: true } } } },
  skillLevel: { select: { id: true, level: true, title: true } },
} satisfies Prisma.PostSelect;
type TipRow = Prisma.PostGetPayload<{ select: typeof tipSelect }>;

/** Mẹo đang hiển thị công khai. */
export const visibleTip: Prisma.PostWhereInput = {
  kind: "tip",
  deletedAt: null,
  author: { deletedAt: null, status: { not: "banned" }, ...NOT_UNDER_16 },
  skill: { status: "active" },
};

function stepsOf(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
}

/** Phần mẹo của một dòng posts (null nếu thiếu tiêu đề — không phải mẹo). */
export function tipPayloadOf(row: {
  title: string | null;
  steps: unknown;
  editedAt: Date | null;
  saveCount: number;
  mediaKind: string | null;
  mediaKey: string | null;
  posterKey: string | null;
  skillLevel: { id: string; level: number; title: string | null } | null;
}): TipPayload | null {
  if (row.title === null) return null;
  return {
    title: row.title,
    steps: stepsOf(row.steps),
    milestone: row.skillLevel ? { skillLevelId: row.skillLevel.id, level: row.skillLevel.level, title: row.skillLevel.title } : null,
    media:
      row.mediaKey && (row.mediaKind === "image" || row.mediaKind === "clip")
        ? { kind: row.mediaKind, key: row.mediaKey, posterKey: row.posterKey }
        : null,
    saveCount: row.saveCount,
    editedAt: row.editedAt,
  };
}

async function toTipViews(db: Db, rows: TipRow[], viewerId: string | null | undefined, now: Date): Promise<TipView[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [thresholds, limits, reactions, saves, viewer] = await Promise.all([
    getRarityThresholds(db),
    getTipLimits(db),
    viewerId ? db.reaction.findMany({ where: { userId: viewerId, postId: { in: ids } }, select: { postId: true, kind: true } }) : [],
    viewerId ? db.save.findMany({ where: { userId: viewerId, targetType: "post", targetId: { in: ids } }, select: { targetId: true } }) : [],
    viewerId ? db.user.findUnique({ where: { id: viewerId }, select: { isEditor: true } }) : null,
  ]);
  const savedSet = new Set(saves.map((s) => s.targetId));
  return rows.flatMap((row) => toTipView(row, { thresholds, limits, reactions, savedSet, viewerId, isEditor: viewer?.isEditor ?? false, now }));
}

function toTipView(
  row: TipRow,
  c: {
    thresholds: RarityThresholds;
    limits: TipLimits;
    reactions: { postId: string; kind: string }[];
    savedSet: Set<string>;
    viewerId: string | null | undefined;
    isEditor: boolean;
    now: Date;
  },
): TipView[] {
  const payload = tipPayloadOf(row);
  if (!payload || !row.skill || row.body === null) return [];
  const myReactions = c.reactions
    .filter((r) => r.postId === row.id && (REACTIONS as readonly string[]).includes(r.kind))
    .map((r) => r.kind as ReactionKind);
  const isMine = !!c.viewerId && row.authorId === c.viewerId;
  return [
    {
      id: row.id,
      kind: "tip",
      body: row.body,
      createdAt: row.createdAt,
      author: row.author,
      skill: {
        id: row.skill.id,
        slug: row.skill.slug,
        name: row.skill.name,
        category: row.skill.category,
        rarity: rarityOf(row.skill.holderCount, c.thresholds),
      },
      likeCount: row.likeCount,
      commentCount: row.commentCount,
      ...payload,
      liked: myReactions.length > 0,
      myReactions,
      saved: c.savedSet.has(row.id),
      isMine,
      canEdit: isMine && withinEditWindow(row.createdAt, c.limits, c.now),
      canDelete: isMine || c.isEditor,
    },
  ];
}

function withinEditWindow(createdAt: Date, limits: TipLimits, now: Date): boolean {
  return now.getTime() - createdAt.getTime() < limits.edit_window_hours * HOUR_MS;
}

// ---------------------------------------------------------------------------
// Vệ sinh văn bản
// ---------------------------------------------------------------------------

function assertSafe(text: string): void {
  const issue = tipTextIssue(text);
  if (issue) throw new DomainError("BAD_REQUEST", TIP_TEXT_ISSUE_MESSAGES[issue], "TIP_UNSAFE_TEXT");
}

/**
 * Chuẩn hóa + kiểm tra lại văn bản mẹo ở server (router đã qua Zod; hàm này để domain tự đứng vững):
 * cắt hai đầu, gộp khoảng trắng, bỏ ký tự vô hình, từ chối thẻ HTML và liên kết có scheme không an toàn.
 */
export function cleanTipText(p: { title?: string; body?: string; steps?: string[] }): { title?: string; body?: string; steps?: string[] } {
  const out: { title?: string; body?: string; steps?: string[] } = {};
  if (p.title !== undefined) {
    out.title = cleanTipLine(p.title);
    if (!out.title) throw new DomainError("BAD_REQUEST", "Mẹo cần có tiêu đề.");
    assertSafe(out.title);
  }
  if (p.body !== undefined) {
    out.body = cleanTipBody(p.body);
    if (!out.body) throw new DomainError("BAD_REQUEST", "Mẹo cần có nội dung.");
    assertSafe(out.body);
  }
  if (p.steps !== undefined) {
    out.steps = p.steps.map(cleanTipLine).filter((s) => s.length > 0);
    out.steps.forEach(assertSafe);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Thông báo gộp
// ---------------------------------------------------------------------------

/**
 * Thông báo gộp: nếu người nhận còn một thông báo CHƯA ĐỌC cùng kind + đối tượng thì chỉ làm mới thời điểm
 * (không tạo thêm dòng) — nhiều người lưu / thích cùng một mẹo chỉ hiện một dòng cho tới khi được đọc.
 */
export async function notifyCoalesced(
  db: Db,
  p: { userId: string; kind: string; refType: string; refId: string; now: Date },
): Promise<void> {
  const bumped = await db.notification.updateMany({
    where: { userId: p.userId, kind: p.kind, refType: p.refType, refId: p.refId, readAt: null },
    data: { createdAt: p.now },
  });
  if (bumped.count === 0) {
    await db.notification.create({ data: { userId: p.userId, kind: p.kind, refType: p.refType, refId: p.refId, createdAt: p.now } });
  }
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

/**
 * Trước khi cấp URL upload: người dùng được đăng nội dung công khai (tuổi, xử phạt) và chưa vượt
 * `tip_limits.presign_per_hour`. Trả các giới hạn để tầng api kiểm tra loại / dung lượng file.
 */
export async function assertCanUploadTipMedia(
  db: Db,
  p: { userId: string; now?: Date },
): Promise<{ limits: TipLimits; clip: MediaLimits }> {
  const now = p.now ?? new Date();
  await assertCanPost(db, p.userId, now);
  const [limits, clip] = await Promise.all([getTipLimits(db), getConfig<MediaLimits>(db, "media_limits")]);
  const rl = await hitRateLimit(db, {
    key: rateLimitKey("tip_presign", p.userId),
    limit: limits.presign_per_hour,
    windowSeconds: 3600,
    now,
  });
  if (!rl.allowed) throw new DomainError("TOO_MANY_REQUESTS", "Bạn tải lên hơi nhiều rồi, nghỉ một chút nhé.", "RATE_LIMITED");
  return { limits, clip };
}

// ---------------------------------------------------------------------------
// Tạo / sửa / xóa
// ---------------------------------------------------------------------------

async function milestoneOfSkill(db: Db, skillLevelId: string, skillId: string): Promise<string> {
  const lv = await db.skillLevel.findFirst({ where: { id: skillLevelId, skillId }, select: { id: true } });
  if (!lv) throw new DomainError("BAD_REQUEST", "Mốc không thuộc kỹ năng này.");
  return lv.id;
}

/**
 * Đăng một mẹo. `media` là khóa object ĐÃ được tầng api xác minh (tồn tại, đúng người, đúng giới hạn).
 * Vượt `tip_limits.max_per_day` → TOO_MANY_REQUESTS (reason TIP_DAILY_LIMIT); lượt bị từ chối không tính vào bộ đếm.
 */
export async function createTip(
  db: Db,
  p: {
    userId: string;
    skillId: string;
    skillLevelId?: string | null;
    title: string;
    body: string;
    steps?: string[] | null;
    media?: { kind: TipMediaKind; key: string; posterKey?: string | null } | null;
    now?: Date;
  },
): Promise<{ tipId: string }> {
  const now = p.now ?? new Date();
  const text = cleanTipText({ title: p.title, body: p.body, steps: p.steps ?? [] });
  if (p.media?.posterKey && p.media.kind !== "clip") throw new DomainError("BAD_REQUEST", "Ảnh bìa chỉ dùng cho clip.", "TIP_MEDIA_INVALID");
  return withTx(db, async (tx) => {
    await assertCanPost(tx, p.userId, now);
    const skill = await tx.skill.findFirst({ where: { id: p.skillId, status: "active" }, select: { id: true } });
    if (!skill) throw new DomainError("BAD_REQUEST", "Kỹ năng không hợp lệ.");
    const skillLevelId = p.skillLevelId ? await milestoneOfSkill(tx, p.skillLevelId, skill.id) : null;
    const limits = await getTipLimits(tx);
    const rl = await hitRateLimit(tx, { key: rateLimitKey("tip_create", p.userId), limit: limits.max_per_day, windowSeconds: DAY_S, now });
    if (!rl.allowed) {
      throw new DomainError("TOO_MANY_REQUESTS", `Hôm nay bạn đã đăng ${limits.max_per_day} mẹo rồi. Mai chia sẻ tiếp nhé.`, "TIP_DAILY_LIMIT");
    }
    if (p.media) {
      const used = await tx.post.count({ where: { mediaKey: p.media.key } });
      if (used > 0) throw new DomainError("BAD_REQUEST", "File này đã được dùng cho một mẹo khác.", "TIP_MEDIA_INVALID");
    }
    const post = await tx.post.create({
      data: {
        authorId: p.userId,
        kind: "tip",
        skillId: skill.id,
        skillLevelId,
        title: text.title!,
        body: text.body!,
        steps: text.steps && text.steps.length > 0 ? text.steps : Prisma.DbNull,
        mediaKind: p.media?.kind ?? null,
        mediaKey: p.media?.key ?? null,
        posterKey: p.media?.posterKey ?? null,
        createdAt: now,
      },
      select: { id: true },
    });
    await recordEvent(tx, {
      name: "tip_create",
      userId: p.userId,
      props: { media: p.media?.kind ?? "none", steps: text.steps?.length ?? 0, milestone: skillLevelId !== null },
      now,
    });
    await recordWeeklyAction(tx, { userId: p.userId, now }); // D95: tuần này có luyện
    return { tipId: post.id };
  });
}

/**
 * Tác giả sửa chữ / mốc của mẹo trong `tip_limits.edit_window_hours` giờ (quá hạn → FORBIDDEN, reason
 * TIP_EDIT_WINDOW_CLOSED). Không đổi kỹ năng và media. Ghi `edited_at`.
 */
export async function updateTip(
  db: Db,
  p: { tipId: string; userId: string; title?: string; body?: string; steps?: string[]; skillLevelId?: string | null; now?: Date },
): Promise<{ tipId: string; editedAt: Date }> {
  const now = p.now ?? new Date();
  const text = cleanTipText({ title: p.title, body: p.body, steps: p.steps });
  return withTx(db, async (tx) => {
    const tip = await tx.post.findFirst({
      where: { id: p.tipId, kind: "tip", deletedAt: null },
      select: { id: true, authorId: true, skillId: true, createdAt: true },
    });
    if (!tip || !tip.skillId) throw new DomainError("NOT_FOUND", "Không tìm thấy mẹo.");
    if (tip.authorId !== p.userId) throw new DomainError("FORBIDDEN", "Chỉ tác giả sửa được mẹo này.");
    await assertCanPost(tx, p.userId, now);
    const limits = await getTipLimits(tx);
    if (!withinEditWindow(tip.createdAt, limits, now)) {
      throw new DomainError("FORBIDDEN", `Mẹo chỉ sửa được trong ${limits.edit_window_hours} giờ sau khi đăng.`, "TIP_EDIT_WINDOW_CLOSED");
    }
    const skillLevelId =
      p.skillLevelId === undefined ? undefined : p.skillLevelId === null ? null : await milestoneOfSkill(tx, p.skillLevelId, tip.skillId);
    await tx.post.update({
      where: { id: tip.id },
      data: {
        ...(text.title !== undefined ? { title: text.title } : {}),
        ...(text.body !== undefined ? { body: text.body } : {}),
        ...(text.steps !== undefined ? { steps: text.steps.length > 0 ? text.steps : Prisma.DbNull } : {}),
        ...(skillLevelId !== undefined ? { skillLevelId } : {}),
        editedAt: now,
      },
    });
    return { tipId: tip.id, editedAt: now };
  });
}

/**
 * Ẩn mẹo (deleted_at — cùng cơ chế với kiểm duyệt bài viết, không xóa bản ghi / file). Tác giả hoặc biên tập viên.
 * Biên tập viên gỡ mẹo của người khác → tác giả nhận thông báo `tip_removed`.
 */
export async function deleteTip(db: Db, p: { tipId: string; userId: string; now?: Date }): Promise<{ deleted: true; byEditor: boolean }> {
  const now = p.now ?? new Date();
  return withTx(db, async (tx) => {
    const tip = await tx.post.findFirst({ where: { id: p.tipId, kind: "tip", deletedAt: null }, select: { id: true, authorId: true } });
    if (!tip) throw new DomainError("NOT_FOUND", "Không tìm thấy mẹo.");
    const isAuthor = tip.authorId === p.userId;
    if (!isAuthor) {
      const u = await tx.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { isEditor: true } });
      if (!u?.isEditor) throw new DomainError("FORBIDDEN", "Chỉ tác giả hoặc biên tập viên xóa được mẹo này.");
    }
    await tx.post.update({ where: { id: tip.id }, data: { deletedAt: now } });
    if (!isAuthor) {
      await tx.notification.create({ data: { userId: tip.authorId, kind: "tip_removed", refType: "post", refId: tip.id, createdAt: now } });
    }
    return { deleted: true, byEditor: !isAuthor };
  });
}

// ---------------------------------------------------------------------------
// Đọc (công khai)
// ---------------------------------------------------------------------------

/** Một mẹo đang hiển thị (cho trang chia sẻ). Mẹo đã ẩn → NOT_FOUND với mọi người. */
export async function getTip(db: Db, p: { tipId: string; viewerId?: string | null; now?: Date }): Promise<TipView> {
  const row = await db.post.findFirst({ where: { id: p.tipId, ...visibleTip }, select: tipSelect });
  const [view] = row ? await toTipViews(db, [row], p.viewerId, p.now ?? new Date()) : [];
  if (!view) throw new DomainError("NOT_FOUND", "Không tìm thấy mẹo.");
  return view;
}

/**
 * tip.sitemap — id + thời điểm sửa gần nhất của mọi mẹo đang hiển thị công khai (cùng điều kiện `visibleTip`), mới nhất
 * trước, MỘT truy vấn cho mọi kỹ năng. Không có nội dung, không có tác giả.
 */
export async function listTipsForSitemap(
  db: Db,
  p: { limit?: number } = {},
): Promise<{ items: { id: string; skillSlug: string; updatedAt: Date }[] }> {
  const rows = await db.post.findMany({
    where: visibleTip,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: Math.min(Math.max(p.limit ?? TIP_SITEMAP_MAX, 1), TIP_SITEMAP_MAX),
    select: { id: true, createdAt: true, editedAt: true, skill: { select: { slug: true } } },
  });
  return { items: rows.flatMap((r) => (r.skill ? [{ id: r.id, skillSlug: r.skill.slug, updatedAt: r.editedAt ?? r.createdAt }] : [])) };
}

type Cursor = { s: "new"; t: string; id: string } | { s: "top"; o: number };

function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}
function decodeCursor(s: string | null | undefined, sort: TipSort): Cursor | null {
  if (!s) return null;
  try {
    const c = JSON.parse(Buffer.from(s, "base64url").toString()) as Cursor;
    if (c.s === sort) {
      if (c.s === "new" && typeof c.t === "string" && typeof c.id === "string" && !Number.isNaN(Date.parse(c.t))) return c;
      if (c.s === "top" && Number.isInteger(c.o) && c.o >= 0 && c.o <= 5000) return c;
    }
  } catch {
    // bỏ qua
  }
  throw new DomainError("BAD_REQUEST", "Con trỏ phân trang không hợp lệ.");
}

async function pageNewest(
  db: Db,
  where: Prisma.PostWhereInput,
  cursor: Extract<Cursor, { s: "new" }> | null,
  limit: number,
): Promise<{ rows: TipRow[]; nextCursor: string | null }> {
  const found = await db.post.findMany({
    where: cursor
      ? { AND: [where, { OR: [{ createdAt: { lt: new Date(cursor.t) } }, { createdAt: new Date(cursor.t), id: { lt: cursor.id } }] }] }
      : where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: tipSelect,
  });
  const rows = found.slice(0, limit);
  const last = rows[rows.length - 1];
  return {
    rows,
    nextCursor: found.length > limit && last ? encodeCursor({ s: "new", t: last.createdAt.toISOString(), id: last.id }) : null,
  };
}

/** Id mẹo của một kỹ năng theo điểm "top" giảm dần (công thức ở TipRanking), cùng điều kiện hiển thị với `visibleTip`. */
async function topTipIds(
  db: Db,
  p: { skillId: string; skillLevelId?: string | null; offset: number; take: number; now: Date },
): Promise<string[]> {
  const r = await getConfig<TipRanking>(db, "tip_ranking");
  const byLevel = p.skillLevelId ? Prisma.sql`AND p.skill_level_id = ${p.skillLevelId}::uuid` : Prisma.empty;
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT p.id
    FROM posts p
    JOIN users u ON u.id = p.author_id
    JOIN skills s ON s.id = p.skill_id
    WHERE p.kind = 'tip' AND p.deleted_at IS NULL AND p.skill_id = ${p.skillId}::uuid ${byLevel}
      AND s.status = 'active'
      AND u.deleted_at IS NULL AND u.status <> 'banned' AND (u.age_band IS NULL OR u.age_band <> 'u16')
    ORDER BY
      (${r.save_weight}::float8 * p.save_count + ${r.like_weight}::float8 * p.like_count + ${r.base}::float8)
        * power(0.5::float8, GREATEST(EXTRACT(EPOCH FROM (${p.now}::timestamptz - p.created_at)), 0) / 86400.0 / ${r.half_life_days}::float8) DESC,
      p.created_at DESC, p.id DESC
    OFFSET ${p.offset} LIMIT ${p.take}`;
  return rows.map((x) => x.id);
}

async function rowsInOrder(db: Db, ids: string[]): Promise<TipRow[]> {
  if (ids.length === 0) return [];
  const rows = await db.post.findMany({ where: { id: { in: ids }, ...visibleTip }, select: tipSelect });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Mẹo của một kỹ năng (lọc theo mốc nếu có). `new` = mới nhất trước; `top` = điểm lưu / thích giảm dần theo thời gian.
 * Con trỏ mờ gắn với `sort`.
 */
export async function listTipsBySkill(
  db: Db,
  p: {
    skillSlug: string;
    skillLevelId?: string | null;
    sort?: TipSort;
    cursor?: string | null;
    limit?: number;
    viewerId?: string | null;
    now?: Date;
  },
): Promise<{ items: TipView[]; nextCursor: string | null }> {
  const now = p.now ?? new Date();
  const limit = p.limit ?? 10;
  const sort = p.sort ?? "top";
  const cursor = decodeCursor(p.cursor, sort);
  const skill = await db.skill.findFirst({ where: { slug: p.skillSlug, status: "active" }, select: { id: true } });
  if (!skill) throw new DomainError("NOT_FOUND", "Không tìm thấy kỹ năng.");

  if (sort === "new") {
    const where: Prisma.PostWhereInput = { ...visibleTip, skillId: skill.id, ...(p.skillLevelId ? { skillLevelId: p.skillLevelId } : {}) };
    const { rows, nextCursor } = await pageNewest(db, where, cursor?.s === "new" ? cursor : null, limit);
    return { items: await toTipViews(db, rows, p.viewerId, now), nextCursor };
  }
  const offset = cursor?.s === "top" ? cursor.o : 0;
  const ids = await topTipIds(db, { skillId: skill.id, skillLevelId: p.skillLevelId, offset, take: limit + 1, now });
  const rows = await rowsInOrder(db, ids.slice(0, limit));
  return {
    items: await toTipViews(db, rows, p.viewerId, now),
    nextCursor: ids.length > limit ? encodeCursor({ s: "top", o: offset + limit }) : null,
  };
}

/**
 * Mẹo của một người (mới nhất trước). Tài khoản không tồn tại / bị khóa → NOT_FOUND; tác giả dưới 16 tuổi → danh sách
 * rỗng (D78: nội dung của người dưới 16 không hiển thị).
 */
export async function listTipsByUser(
  db: Db,
  p: { handle: string; cursor?: string | null; limit?: number; viewerId?: string | null; now?: Date },
): Promise<{ items: TipView[]; nextCursor: string | null }> {
  const now = p.now ?? new Date();
  const cursor = decodeCursor(p.cursor, "new");
  const author = await db.user.findFirst({
    where: { handle: p.handle, deletedAt: null, status: { not: "banned" } },
    select: { id: true, ageBand: true },
  });
  if (!author) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  if (author.ageBand === "u16") return { items: [], nextCursor: null };
  const { rows, nextCursor } = await pageNewest(db, { ...visibleTip, authorId: author.id }, cursor?.s === "new" ? cursor : null, p.limit ?? 10);
  return { items: await toTipViews(db, rows, p.viewerId, now), nextCursor };
}

/** Cho skill.detail: tổng số mẹo đang hiển thị, số mẹo theo từng mốc, và vài mẹo "top" để xem trước. */
export async function getSkillTipSummary(
  db: Db,
  p: { skillId: string; viewerId?: string | null; previewLimit?: number; now?: Date },
): Promise<{ tipCount: number; tipCountByLevelId: Map<string, number>; topTips: TipView[] }> {
  const now = p.now ?? new Date();
  const where: Prisma.PostWhereInput = { ...visibleTip, skillId: p.skillId };
  const [tipCount, grouped] = await Promise.all([
    db.post.count({ where }),
    db.post.groupBy({ by: ["skillLevelId"], where: { ...where, skillLevelId: { not: null } }, _count: { _all: true } }),
  ]);
  const tipCountByLevelId = new Map(grouped.flatMap((g) => (g.skillLevelId ? [[g.skillLevelId, g._count._all] as const] : [])));
  const ids = tipCount > 0 ? await topTipIds(db, { skillId: p.skillId, offset: 0, take: p.previewLimit ?? 3, now }) : [];
  return { tipCount, tipCountByLevelId, topTips: await toTipViews(db, await rowsInOrder(db, ids), p.viewerId, now) };
}
