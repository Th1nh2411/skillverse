/**
 * Áo khoác huy hiệu (D104): mọi mốc một người đã làm, gom theo kỹ năng, để UI vẽ thành huy hiệu vải trên hồ sơ.
 * CHỈ ĐỌC. Mốc đã được cộng đồng xác thực (`verified`) và mốc mới tự đánh dấu (`self`) luôn tách bạch.
 * Quyền xem đi theo hồ sơ (loadVisibleProfileUser): hồ sơ người dưới 16 tuổi không công khai; chỉ kỹ năng đang hoạt động.
 * Bằng chứng đang chờ / đã trượt không bao giờ xuất hiện ở đây (giữ ẩn danh người nộp trong vòng duyệt).
 */
import { PATCHES_PAGE_MAX, type PatchState } from "@skillverse/validation";
import { getRarityThresholds } from "./config";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { computeSelfLevel } from "./selfChecks";
import { loadVisibleProfileUser } from "./profile";
import { rarityOf, type Rarity } from "./rarity";

export type Patch = {
  level: number;
  /** Tên mốc (null khi mốc chưa đặt tên). */
  title: string | null;
  state: PatchState;
  /** Lúc xong mốc: mốc đã xác thực = lúc bằng chứng được chốt đạt; mốc tự đánh dấu = lúc đánh dấu. */
  at: Date;
};

export type PatchGroup = {
  skill: { slug: string; name: string; category: { slug: string; name: string }; rarity: Rarity; maxLevel: number };
  /** Số huy hiệu đã xác thực trong nhóm. */
  verifiedCount: number;
  /** Huy hiệu mới nhất của nhóm — khóa sắp xếp (mới trước). */
  latestAt: Date;
  /** Theo mốc tăng dần (1 → cao nhất đã làm). */
  patches: Patch[];
};

export type PatchesPage = {
  items: PatchGroup[];
  nextCursor: string | null;
  /** Tổng trên toàn bộ áo khoác (không chỉ trang này). */
  totals: { skills: number; patches: number; verified: number };
};

type Cursor = { t: string; s: string };

function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

function decodeCursor(s: string | null | undefined): Cursor | null {
  if (!s) return null;
  try {
    const c = JSON.parse(Buffer.from(s, "base64url").toString()) as Cursor;
    if (typeof c.t === "string" && !Number.isNaN(Date.parse(c.t)) && typeof c.s === "string" && /^[a-z0-9-]{2,80}$/.test(c.s)) return c;
  } catch {
    // bỏ qua
  }
  throw new DomainError("BAD_REQUEST", "Con trỏ phân trang không hợp lệ.");
}

/**
 * Huy hiệu của một người theo handle (công khai — khách xem được). Nhóm có huy hiệu mới nhất đứng trước; con trỏ mờ.
 * Bốn truy vấn cố định cho cả áo khoác (không truy vấn theo từng kỹ năng), phân trang cắt trong bộ nhớ — một người
 * có nhiều nhất vài chục kỹ năng.
 */
export async function getProfilePatches(
  db: Db,
  p: { handle: string; viewerId?: string | null; cursor?: string | null; limit?: number },
): Promise<PatchesPage> {
  const limit = Math.max(1, Math.min(p.limit ?? 12, PATCHES_PAGE_MAX));
  const cursor = decodeCursor(p.cursor);
  const { user } = await loadVisibleProfileUser(db, { handle: p.handle, viewerId: p.viewerId });

  const [userSkills, checks, passed, thresholds] = await Promise.all([
    db.userSkill.findMany({
      where: { userId: user.id, skill: { status: "active" } },
      select: {
        level: true,
        updatedAt: true,
        skill: {
          select: {
            id: true,
            slug: true,
            name: true,
            maxLevel: true,
            holderCount: true,
            category: { select: { slug: true, name: true } },
            skillLevels: { select: { level: true, title: true } },
          },
        },
      },
    }),
    db.milestoneCheck.findMany({
      where: { userId: user.id },
      select: { createdAt: true, skillLevel: { select: { skillId: true, level: true } } },
    }),
    db.proof.findMany({
      where: { userId: user.id, status: "passed", deletedAt: null, decidedAt: { not: null } },
      select: { skillId: true, targetLevel: true, decidedAt: true },
    }),
    getRarityThresholds(db),
  ]);

  const key = (skillId: string, level: number) => `${skillId}:${level}`;
  const checkedAt = new Map<string, Date>();
  for (const c of checks) checkedAt.set(key(c.skillLevel.skillId, c.skillLevel.level), c.createdAt);
  const passedAt = new Map<string, Date>();
  for (const pr of passed) {
    const k = key(pr.skillId, pr.targetLevel);
    const prev = passedAt.get(k);
    if (pr.decidedAt && (!prev || pr.decidedAt > prev)) passedAt.set(k, pr.decidedAt);
  }

  const groups: PatchGroup[] = [];
  for (const us of userSkills) {
    const s = us.skill;
    const verified = Math.min(us.level, s.maxLevel);
    const checked = checks.filter((c) => c.skillLevel.skillId === s.id).map((c) => c.skillLevel.level);
    const selfLevel = computeSelfLevel(verified, checked, s.maxLevel);
    if (selfLevel < 1) continue;
    const titleOf = new Map(s.skillLevels.map((l) => [l.level, l.title]));
    const patches: Patch[] = [];
    for (let level = 1; level <= selfLevel; level++) {
      const isVerified = level <= verified;
      const at = isVerified
        ? (passedAt.get(key(s.id, level)) ?? checkedAt.get(key(s.id, level)) ?? us.updatedAt)
        : (checkedAt.get(key(s.id, level)) ?? us.updatedAt);
      patches.push({ level, title: titleOf.get(level) ?? null, state: isVerified ? "verified" : "self", at });
    }
    groups.push({
      skill: {
        slug: s.slug,
        name: s.name,
        category: s.category,
        rarity: rarityOf(s.holderCount, thresholds),
        maxLevel: s.maxLevel,
      },
      verifiedCount: verified,
      latestAt: new Date(Math.max(...patches.map((x) => x.at.getTime()))),
      patches,
    });
  }
  // Mới nhất trước; cùng thời điểm thì theo slug giảm dần để con trỏ (t, s) ổn định.
  groups.sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime() || (a.skill.slug < b.skill.slug ? 1 : -1));

  const after = cursor
    ? groups.filter((g) => {
        const t = g.latestAt.getTime();
        const ct = Date.parse(cursor.t);
        return t < ct || (t === ct && g.skill.slug < cursor.s);
      })
    : groups;
  const page = after.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page,
    nextCursor: after.length > limit && last ? encodeCursor({ t: last.latestAt.toISOString(), s: last.skill.slug }) : null,
    totals: {
      skills: groups.length,
      patches: groups.reduce((n, g) => n + g.patches.length, 0),
      verified: groups.reduce((n, g) => n + g.verifiedCount, 0),
    },
  };
}
