/**
 * Lưu (D74): người dùng lưu bài viết / kỹ năng / bằng chứng để xem lại. Chỉ chủ sở hữu đọc được danh sách của mình.
 * Đối tượng bị ẩn/xóa (bài bị ẩn, tác giả bị khóa, kỹ năng ngừng, bằng chứng bị gỡ) bị bỏ qua khi liệt kê.
 */
import type { Prisma } from "@skillverse/db";
import { NOT_UNDER_16 } from "./age";
import { recordEvent } from "./analytics";
import { getRarityThresholds } from "./config";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";
import { loadLevelTitles } from "./milestones";
import { rarityOf, type Rarity } from "./rarity";
import { notifyCoalesced, tipPayloadOf, type TipMediaRef, type TipMilestone } from "./tips";
import { USER_SUMMARY_SELECT, type UserSummary } from "./userSummary";

export const SAVE_TARGET_TYPES = ["post", "skill", "proof"] as const;
export type SaveTargetType = (typeof SAVE_TARGET_TYPES)[number];

const activeUser = { deletedAt: null, status: { not: "banned" as const } };

function visiblePost(): Prisma.PostWhereInput {
  // D78: bài của người dưới 16 tuổi không hiển thị ở đâu cả.
  return { deletedAt: null, author: { ...activeUser, ...NOT_UNDER_16 } };
}
/** Bằng chứng xem được để lưu: đã đạt của tài khoản còn hoạt động, hoặc bằng chứng của chính mình (chưa bị xóa). */
function visibleProof(viewerId: string): Prisma.ProofWhereInput {
  return { deletedAt: null, OR: [{ status: "passed", user: activeUser }, { userId: viewerId }] };
}

async function assertVisible(db: Db, viewerId: string, type: SaveTargetType, id: string): Promise<void> {
  const n =
    type === "post"
      ? await db.post.count({ where: { id, ...visiblePost() } })
      : type === "skill"
        ? await db.skill.count({ where: { id, status: "active" } })
        : await db.proof.count({ where: { id, ...visibleProof(viewerId) } });
  if (n === 0) throw new DomainError("NOT_FOUND", "Không tìm thấy mục cần lưu.");
}

/**
 * Đặt trạng thái lưu (idempotent). Bỏ lưu không cần đối tượng còn hiển thị.
 * Bài viết / mẹo: `posts.save_count` là cache, tính lại CÙNG transaction (khóa dòng bài) — trả kèm `saveCount`
 * (chỉ có với target_type = post).
 * Lưu mẹo của người khác → tác giả nhận thông báo gộp `tip_saved` (D82).
 */
export async function setSaved(
  db: Db,
  p: { userId: string; targetType: SaveTargetType; targetId: string; saved: boolean; now?: Date },
): Promise<{ saved: boolean; saveCount?: number }> {
  const key = { userId: p.userId, targetType: p.targetType, targetId: p.targetId };
  const now = p.now ?? new Date();
  if (p.targetType === "post") {
    return withTx(db, async (tx) => {
      await tx.$queryRaw`SELECT id FROM posts WHERE id = ${p.targetId}::uuid FOR NO KEY UPDATE`;
      if (p.saved) {
        await assertVisible(tx, p.userId, "post", p.targetId);
        const r = await tx.save.createMany({ data: [{ ...key, createdAt: now }], skipDuplicates: true });
        if (r.count > 0) {
          const post = await tx.post.findUniqueOrThrow({ where: { id: p.targetId }, select: { kind: true, authorId: true } });
          await recordEvent(tx, { name: "save", userId: p.userId, props: { targetType: "post" }, now });
          if (post.kind === "tip") {
            await recordEvent(tx, { name: "tip_save", userId: p.userId, now });
            if (post.authorId !== p.userId) {
              await notifyCoalesced(tx, { userId: post.authorId, kind: "tip_saved", refType: "post", refId: p.targetId, now });
            }
          }
        }
      } else {
        await tx.save.deleteMany({ where: key });
      }
      const saveCount = await tx.save.count({ where: { targetType: "post", targetId: p.targetId } });
      await tx.post.updateMany({ where: { id: p.targetId }, data: { saveCount } });
      return { saved: p.saved, saveCount };
    });
  }
  if (!p.saved) {
    await db.save.deleteMany({ where: key });
    return { saved: false };
  }
  await assertVisible(db, p.userId, p.targetType, p.targetId);
  const r = await db.save.createMany({ data: [{ ...key, createdAt: now }], skipDuplicates: true });
  if (r.count > 0) await recordEvent(db, { name: "save", userId: p.userId, props: { targetType: p.targetType }, now });
  return { saved: true };
}

/** Bật/tắt lưu. */
export async function toggleSave(
  db: Db,
  p: { userId: string; targetType: SaveTargetType; targetId: string; now?: Date },
): Promise<{ saved: boolean; saveCount?: number }> {
  const exists = await db.save.count({ where: { userId: p.userId, targetType: p.targetType, targetId: p.targetId } });
  return setSaved(db, { ...p, saved: exists === 0 });
}

/** Tập id đã lưu của người xem trong `ids` (viewer null → rỗng). */
export async function savedIds(
  db: Db,
  viewerId: string | null | undefined,
  targetType: SaveTargetType,
  ids: string[],
): Promise<Set<string>> {
  if (!viewerId || ids.length === 0) return new Set();
  const rows = await db.save.findMany({
    where: { userId: viewerId, targetType, targetId: { in: [...new Set(ids)] } },
    select: { targetId: true },
  });
  return new Set(rows.map((r) => r.targetId));
}

export async function isSaved(db: Db, viewerId: string | null | undefined, targetType: SaveTargetType, id: string): Promise<boolean> {
  return (await savedIds(db, viewerId, targetType, [id])).has(id);
}

// ---------------------------------------------------------------------------
// Danh sách đã lưu
// ---------------------------------------------------------------------------

type SkillBrief = { slug: string; name: string; category: { slug: string; name: string }; rarity: Rarity };

export type SavedPost = {
  id: string;
  kind: string;
  body: string | null;
  createdAt: Date;
  author: UserSummary;
  skill: SkillBrief | null;
  /** Bài lên cấp: bằng chứng + mốc. */
  levelUp: { proofId: string; level: number; levelTitle: string | null } | null;
  /**
   * Mẹo nhanh (kind = "tip", D82) dạng rút gọn cho thẻ đã lưu. `thumb` là khóa object của ảnh / ảnh bìa clip
   * (clip không có ảnh bìa → `key` null) — api đổi thành URL ký.
   */
  tip: {
    title: string;
    stepsCount: number;
    saveCount: number;
    milestone: TipMilestone | null;
    thumb: { kind: TipMediaRef["kind"]; key: string | null } | null;
  } | null;
};
export type SavedSkill = SkillBrief & { id: string; description: string | null; maxLevel: number };
export type SavedProof = {
  proofId: string;
  status: string;
  isMine: boolean;
  /** Chỉ tên hiển thị của người nộp (giống thẻ chia sẻ) — không handle/id. */
  displayName: string;
  skill: SkillBrief;
  level: number;
  levelTitle: string | null;
};

export type SavedItem =
  | { targetType: "post"; targetId: string; savedAt: Date; post: SavedPost }
  | { targetType: "skill"; targetId: string; savedAt: Date; skill: SavedSkill }
  | { targetType: "proof"; targetId: string; savedAt: Date; proof: SavedProof };

type Cursor = { t: string; ty: string; id: string };

function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}
function decodeCursor(s: string | null | undefined): Cursor | null {
  if (!s) return null;
  try {
    const c = JSON.parse(Buffer.from(s, "base64url").toString()) as Cursor;
    if (typeof c.t === "string" && typeof c.ty === "string" && typeof c.id === "string" && !Number.isNaN(Date.parse(c.t))) return c;
  } catch {
    // bỏ qua
  }
  throw new DomainError("BAD_REQUEST", "Con trỏ phân trang không hợp lệ.");
}

const skillBriefSelect = { slug: true, name: true, holderCount: true, category: { select: { slug: true, name: true } } } as const;

/**
 * Điều kiện "mục đã lưu thuộc kỹ năng này": chính kỹ năng đó, hoặc bài / mẹo / bằng chứng gắn với nó.
 * saves.target_id đa hình (không FK) nên tra id bài / bằng chứng trước rồi lọc theo id.
 */
async function savedOfSkillWhere(db: Db, userId: string, skillSlug: string): Promise<Prisma.SaveWhereInput> {
  const skill = await db.skill.findFirst({ where: { slug: skillSlug }, select: { id: true } });
  if (!skill) throw new DomainError("NOT_FOUND", "Không tìm thấy kỹ năng.");
  const [posts, proofs] = await Promise.all([
    db.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM saves s JOIN posts p ON p.id = s.target_id
      WHERE s.user_id = ${userId}::uuid AND s.target_type = 'post' AND p.skill_id = ${skill.id}::uuid`,
    db.$queryRaw<{ id: string }[]>`
      SELECT pr.id FROM saves s JOIN proofs pr ON pr.id = s.target_id
      WHERE s.user_id = ${userId}::uuid AND s.target_type = 'proof' AND pr.skill_id = ${skill.id}::uuid`,
  ]);
  return {
    OR: [
      { targetType: "skill", targetId: skill.id },
      { targetType: "post", targetId: { in: posts.map((x) => x.id) } },
      { targetType: "proof", targetId: { in: proofs.map((x) => x.id) } },
    ],
  };
}

/**
 * Mục đã lưu của chính người dùng, mới nhất trước. Mục không còn hiển thị bị bỏ qua (trang có thể ít hơn limit).
 * Lọc tùy chọn: `targetType` (một loại mục), `skillSlug` (bộ sưu tập của một kỹ năng, D82).
 */
export async function listSaved(
  db: Db,
  p: { userId: string; cursor?: string | null; limit?: number; skillSlug?: string | null; targetType?: SaveTargetType | null },
): Promise<{ items: SavedItem[]; nextCursor: string | null }> {
  const limit = p.limit ?? 20;
  const c = decodeCursor(p.cursor);
  const ofSkill = p.skillSlug ? await savedOfSkillWhere(db, p.userId, p.skillSlug) : null;
  const rows = await db.save.findMany({
    where: {
      userId: p.userId,
      ...(p.targetType ? { targetType: p.targetType } : {}),
      ...(ofSkill ? { AND: [ofSkill] } : {}),
      ...(c
        ? {
            OR: [
              { createdAt: { lt: new Date(c.t) } },
              { createdAt: new Date(c.t), targetType: { gt: c.ty } },
              { createdAt: new Date(c.t), targetType: c.ty, targetId: { gt: c.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { targetType: "asc" }, { targetId: "asc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = rows.length > limit && last ? encodeCursor({ t: last.createdAt.toISOString(), ty: last.targetType, id: last.targetId }) : null;

  const ids = (t: SaveTargetType) => page.filter((r) => r.targetType === t).map((r) => r.targetId);
  const [posts, skills, proofs, thresholds] = await Promise.all([
    ids("post").length
      ? db.post.findMany({
          where: { id: { in: ids("post") }, ...visiblePost() },
          select: {
            id: true,
            kind: true,
            body: true,
            createdAt: true,
            skillId: true,
            proofId: true,
            author: { select: USER_SUMMARY_SELECT },
            skill: { select: skillBriefSelect },
            proof: { select: { targetLevel: true } },
            title: true,
            steps: true,
            editedAt: true,
            saveCount: true,
            mediaKind: true,
            mediaKey: true,
            posterKey: true,
            skillLevel: { select: { id: true, level: true, title: true } },
          },
        })
      : [],
    ids("skill").length
      ? db.skill.findMany({
          where: { id: { in: ids("skill") }, status: "active" },
          select: { id: true, description: true, maxLevel: true, ...skillBriefSelect },
        })
      : [],
    ids("proof").length
      ? db.proof.findMany({
          where: { id: { in: ids("proof") }, ...visibleProof(p.userId) },
          select: {
            id: true,
            status: true,
            userId: true,
            skillId: true,
            targetLevel: true,
            user: { select: { displayName: true } },
            skill: { select: skillBriefSelect },
          },
        })
      : [],
    getRarityThresholds(db),
  ]);
  const titleOf = await loadLevelTitles(db, [
    ...posts.flatMap((x) => (x.skillId ? [x.skillId] : [])),
    ...proofs.map((x) => x.skillId),
  ]);
  const brief = (s: { slug: string; name: string; holderCount: number; category: { slug: string; name: string } }): SkillBrief => ({
    slug: s.slug,
    name: s.name,
    category: s.category,
    rarity: rarityOf(s.holderCount, thresholds),
  });
  const postById = new Map(posts.map((x) => [x.id, x]));
  const skillById = new Map(skills.map((x) => [x.id, x]));
  const proofById = new Map(proofs.map((x) => [x.id, x]));

  const items: SavedItem[] = page.flatMap((r): SavedItem[] => {
    if (r.targetType === "post") {
      const x = postById.get(r.targetId);
      if (!x) return [];
      const tip = x.kind === "tip" ? tipPayloadOf(x) : null;
      return [
        {
          targetType: "post",
          targetId: r.targetId,
          savedAt: r.createdAt,
          post: {
            id: x.id,
            kind: x.kind,
            body: x.body,
            createdAt: x.createdAt,
            author: x.author,
            skill: x.skill ? brief(x.skill) : null,
            levelUp:
              x.kind === "level_up" && x.proofId && x.proof
                ? { proofId: x.proofId, level: x.proof.targetLevel, levelTitle: x.skillId ? titleOf(x.skillId, x.proof.targetLevel) : null }
                : null,
            tip: tip
              ? {
                  title: tip.title,
                  stepsCount: tip.steps.length,
                  saveCount: tip.saveCount,
                  milestone: tip.milestone,
                  thumb: tip.media
                    ? { kind: tip.media.kind, key: tip.media.kind === "image" ? tip.media.key : tip.media.posterKey }
                    : null,
                }
              : null,
          },
        },
      ];
    }
    if (r.targetType === "skill") {
      const x = skillById.get(r.targetId);
      if (!x) return [];
      return [
        {
          targetType: "skill",
          targetId: r.targetId,
          savedAt: r.createdAt,
          skill: { id: x.id, description: x.description, maxLevel: x.maxLevel, ...brief(x) },
        },
      ];
    }
    const x = proofById.get(r.targetId);
    if (!x) return [];
    return [
      {
        targetType: "proof",
        targetId: r.targetId,
        savedAt: r.createdAt,
        proof: {
          proofId: x.id,
          status: x.status,
          isMine: x.userId === p.userId,
          displayName: x.user.displayName,
          skill: brief(x.skill),
          level: x.targetLevel,
          levelTitle: titleOf(x.skillId, x.targetLevel),
        },
      },
    ];
  });
  return { items, nextCursor };
}

// ---------------------------------------------------------------------------
// Bộ sưu tập theo kỹ năng (D82)
// ---------------------------------------------------------------------------

export type SaveCollection = {
  skill: SkillBrief & { id: string };
  /** Tổng số mục đã lưu thuộc kỹ năng này (= tips + posts + proofs + (skillSaved ? 1 : 0)). */
  total: number;
  tips: number;
  /** Bài viết / bài lên mốc (không tính mẹo). */
  posts: number;
  proofs: number;
  /** Người xem đã lưu chính kỹ năng này. */
  skillSaved: boolean;
  lastSavedAt: Date;
};

/**
 * Số mục đã lưu của người xem, gom theo kỹ năng (mới lưu gần nhất trước). Chỉ đếm mục còn hiển thị — cùng điều kiện
 * với `listSaved`. `other` = bài đã lưu không gắn kỹ năng nào. Mở một bộ: `listSaved({ skillSlug })`.
 */
export async function listSaveCollections(
  db: Db,
  p: { userId: string },
): Promise<{ collections: SaveCollection[]; other: number; total: number }> {
  const rows = await db.$queryRaw<
    { skill_id: string | null; total: bigint; tips: bigint; posts: bigint; proofs: bigint; skills: bigint; last_saved_at: Date }[]
  >`
    WITH mine AS (SELECT target_type, target_id, created_at FROM saves WHERE user_id = ${p.userId}::uuid),
    x AS (
      SELECT sk.id AS skill_id, 'skill' AS t, m.created_at
        FROM mine m JOIN skills sk ON sk.id = m.target_id
        WHERE m.target_type = 'skill' AND sk.status = 'active'
      UNION ALL
      SELECT po.skill_id, CASE WHEN po.kind::text = 'tip' THEN 'tip' ELSE 'post' END, m.created_at
        FROM mine m JOIN posts po ON po.id = m.target_id JOIN users u ON u.id = po.author_id
        WHERE m.target_type = 'post' AND po.deleted_at IS NULL
          AND u.deleted_at IS NULL AND u.status <> 'banned' AND (u.age_band IS NULL OR u.age_band <> 'u16')
      UNION ALL
      SELECT pr.skill_id, 'proof', m.created_at
        FROM mine m JOIN proofs pr ON pr.id = m.target_id JOIN users u ON u.id = pr.user_id
        WHERE m.target_type = 'proof' AND pr.deleted_at IS NULL
          AND (pr.user_id = ${p.userId}::uuid OR (pr.status = 'passed' AND u.deleted_at IS NULL AND u.status <> 'banned'))
    )
    SELECT skill_id,
           COUNT(*) AS total,
           COUNT(*) FILTER (WHERE t = 'tip') AS tips,
           COUNT(*) FILTER (WHERE t = 'post') AS posts,
           COUNT(*) FILTER (WHERE t = 'proof') AS proofs,
           COUNT(*) FILTER (WHERE t = 'skill') AS skills,
           MAX(created_at) AS last_saved_at
    FROM x GROUP BY skill_id`;
  const skillIds = rows.flatMap((r) => (r.skill_id ? [r.skill_id] : []));
  const [skills, thresholds] = await Promise.all([
    skillIds.length ? db.skill.findMany({ where: { id: { in: skillIds } }, select: { id: true, ...skillBriefSelect } }) : [],
    getRarityThresholds(db),
  ]);
  const skillById = new Map(skills.map((s) => [s.id, s]));
  const collections = rows
    .flatMap((r): SaveCollection[] => {
      const s = r.skill_id ? skillById.get(r.skill_id) : undefined;
      if (!s) return [];
      return [
        {
          skill: { id: s.id, slug: s.slug, name: s.name, category: s.category, rarity: rarityOf(s.holderCount, thresholds) },
          total: Number(r.total),
          tips: Number(r.tips),
          posts: Number(r.posts),
          proofs: Number(r.proofs),
          skillSaved: Number(r.skills) > 0,
          lastSavedAt: r.last_saved_at,
        },
      ];
    })
    .sort((a, b) => b.lastSavedAt.getTime() - a.lastSavedAt.getTime());
  const other = Number(rows.find((r) => r.skill_id === null)?.total ?? 0);
  return { collections, other, total: other + collections.reduce((n, c) => n + c.total, 0) };
}
