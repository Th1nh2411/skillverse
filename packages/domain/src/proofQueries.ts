/**
 * Truy vấn phía người nộp và công khai: trạng thái bằng chứng, tóm tắt lên cấp, thẻ chia sẻ.
 */
import type { AppealStatus, ProofStatus } from "@skillverse/db";
import { getAccountLevelCurve, getConfig, getRarityThresholds, getReviewRules } from "./config";
import { NOT_UNDER_16 } from "./age";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { rarityOf, type Rarity } from "./rarity";
import { requiredAgree } from "./proofs";
import { isSaved } from "./saves";
import { accountLevelForXp } from "./xp";

const DAY_MS = 86_400_000;

export type ProofStatusView = {
  proofId: string;
  status: ProofStatus;
  /** disputed = đang chờ biên tập viên (vd. video trùng). */
  underEditorReview: boolean;
  skill: { slug: string; name: string; maxLevel: number; category: { slug: string; name: string }; rarity: Rarity };
  targetLevel: number;
  levelTitle: string | null;
  mediaKey: string;
  caption: string | null;
  submittedAt: Date;
  decidedAt: Date | null;
  /** Số phiếu đã có trong vòng hiện tại / số phiếu cần. */
  votes: number;
  /** Số phiếu trùng nhau cần để chốt (D77: review_rules.required_agree, không vượt min_reviewers của mốc). */
  required: number;
  /** Cùng giá trị với `required`, tên thống nhất với skill.detail (`levels[].requiredAgree`). */
  requiredAgree: number;
  /** Kết quả từng tiêu chí — chỉ có khi đã chốt (passed/failed). */
  criteria: { id: string; position: number; text: string; metCount: number; notMetCount: number }[] | null;
  /** Nhận xét ẩn danh của người duyệt — chỉ khi đã chốt. */
  comments: string[] | null;
  /**
   * Phản hồi có cấu trúc của từng người duyệt (D85) — chỉ khi đã chốt (passed/failed), ẩn danh như `comments`:
   * không có danh tính, thứ tự theo thời gian chấm. Phiếu không để lại gì bị bỏ qua.
   */
  feedback: { verdict: "pass" | "fail"; praise: string | null; tip: string | null; comment: string | null }[] | null;
  /** Video đã bị dọn khỏi kho (D88: bằng chứng hết hạn / chưa đạt / bị gỡ quá hạn giữ) — URL xem không còn dùng được. */
  mediaDeleted: boolean;
  appeal: { status: AppealStatus; createdAt: Date } | null;
  canAppeal: boolean;
  appealDeadline: Date | null;
  /** Người xem đã lưu bằng chứng này (D74). */
  saved: boolean;
};

/** Trạng thái bằng chứng cho người nộp (hoặc biên tập viên). Không lộ danh tính người duyệt. */
export async function getProofStatus(
  db: Db,
  p: { proofId: string; userId: string; isEditor?: boolean; now?: Date },
): Promise<ProofStatusView> {
  const now = p.now ?? new Date();
  const proof = await db.proof.findFirst({
    where: { id: p.proofId, deletedAt: null },
    include: {
      skill: { select: { slug: true, name: true, maxLevel: true, holderCount: true, category: { select: { slug: true, name: true } } } },
      appeal: { select: { status: true, createdAt: true } },
      criteriaVersion: { select: { criteria: { orderBy: { position: "asc" } } } },
      reviews: {
        where: { assignment: { state: "done" } },
        select: {
          verdict: true,
          comment: true,
          praise: true,
          tip: true,
          createdAt: true,
          reviewMarks: { select: { criterionId: true, met: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!proof) throw new DomainError("NOT_FOUND", "Không tìm thấy bằng chứng.");
  if (proof.userId !== p.userId && !p.isEditor) throw new DomainError("FORBIDDEN", "Bạn không xem được bằng chứng này.");

  const level = await db.skillLevel.findUnique({
    where: { skillId_level: { skillId: proof.skillId, level: proof.targetLevel } },
    select: { title: true, minReviewers: true },
  });
  const decided = proof.status === "passed" || proof.status === "failed";
  const windowDays = await getConfig<number>(db, "appeal_window_days");
  const appealDeadline =
    proof.status === "failed" && proof.decidedAt ? new Date(proof.decidedAt.getTime() + windowDays * DAY_MS) : null;
  const marks = proof.reviews.flatMap((r) => r.reviewMarks);
  const required = requiredAgree(await getReviewRules(db), level?.minReviewers ?? 1);

  return {
    proofId: proof.id,
    status: proof.status,
    underEditorReview: proof.status === "disputed",
    skill: {
      slug: proof.skill.slug,
      name: proof.skill.name,
      maxLevel: proof.skill.maxLevel,
      category: proof.skill.category,
      rarity: rarityOf(proof.skill.holderCount, await getRarityThresholds(db)),
    },
    targetLevel: proof.targetLevel,
    levelTitle: level?.title ?? null,
    mediaKey: proof.mediaUrl,
    caption: proof.caption,
    submittedAt: proof.createdAt,
    decidedAt: proof.decidedAt,
    votes: proof.reviews.length,
    required,
    requiredAgree: required,
    criteria: decided
      ? proof.criteriaVersion.criteria.map((c) => ({
          id: c.id,
          position: c.position,
          text: c.text,
          metCount: marks.filter((m) => m.criterionId === c.id && m.met).length,
          notMetCount: marks.filter((m) => m.criterionId === c.id && !m.met).length,
        }))
      : null,
    comments: decided ? proof.reviews.flatMap((r) => (r.comment ? [r.comment] : [])) : null,
    feedback: decided
      ? proof.reviews.flatMap((r) =>
          r.praise || r.tip || r.comment ? [{ verdict: r.verdict, praise: r.praise, tip: r.tip, comment: r.comment }] : [],
        )
      : null,
    mediaDeleted: proof.mediaDeletedAt !== null,
    appeal: proof.appeal,
    canAppeal:
      proof.userId === p.userId && !proof.appeal && !!appealDeadline && now.getTime() <= appealDeadline.getTime(),
    appealDeadline,
    saved: await isSaved(db, p.userId, "proof", proof.id),
  };
}

export type LevelUpSummary = {
  proofId: string;
  skill: { slug: string; name: string; category: { slug: string; name: string }; maxLevel: number; rarity: Rarity };
  level: number;
  levelTitle: string | null;
  /** Tên mốc kế tiếp (null khi vừa xong mốc cuối). */
  nextLevelTitle: string | null;
  isMaxLevel: boolean;
  xpAwarded: number;
  accountLevelBefore: number;
  accountLevelAfter: number;
  /** Số phiếu đạt / tổng phiếu của vòng quyết định ("Đã được xác thực 3/3"). */
  passVotes: number;
  totalVotes: number;
  /** "Bạn thuộc top N% người luyện kỹ năng này" (1..100). */
  topPercent: number;
  badges: { slug: string; name: string; description: string | null }[];
  /** Kỹ năng con vừa mở nhờ đạt cấp này (mọi kỹ năng cha khác cũng đã đạt). */
  unlockedSkills: { slug: string; name: string }[];
  displayName: string;
  /** Chủ thành tích là "Thành viên sáng lập" (D84). */
  isFounding: boolean;
  /** Người xem đã lưu bằng chứng này (false khi là khách). */
  saved: boolean;
  /** Người xem là chủ bằng chứng. */
  isOwner: boolean;
};

/**
 * Màn Lên cấp (bằng chứng phải đã đạt). Công khai (D79): ai cũng xem được thành tích đã đạt của tài khoản còn
 * hoạt động — mọi trường đều là thông tin vốn công khai trên hồ sơ (cấp tài khoản, huy hiệu, kỹ năng).
 * Chủ bằng chứng nhận `isOwner = true`; `saved` theo người xem (false khi là khách).
 */
export async function getLevelUpSummary(db: Db, p: { proofId: string; userId?: string | null }): Promise<LevelUpSummary> {
  const proof = await db.proof.findFirst({
    where: { id: p.proofId, deletedAt: null },
    include: {
      user: { select: { displayName: true, isFounding: true, status: true, deletedAt: true, ageBand: true } },
      skill: {
        select: {
          id: true,
          slug: true,
          name: true,
          maxLevel: true,
          holderCount: true,
          category: { select: { slug: true, name: true } },
          skillEdgesParentSkill: {
            select: {
              requiredLevel: true,
              childSkill: {
                select: { id: true, slug: true, name: true, status: true, skillEdgesChildSkill: { select: { parentSkillId: true, requiredLevel: true } } },
              },
            },
          },
        },
      },
      reviews: { where: { assignment: { state: "done" } }, select: { verdict: true } },
      userBadges: { select: { badge: { select: { slug: true, name: true, description: true } } } },
    },
  });
  if (!proof) throw new DomainError("NOT_FOUND", "Không tìm thấy bằng chứng.");
  const ownerId = proof.userId;
  const isOwner = !!p.userId && p.userId === ownerId;
  if (!isOwner) {
    // Người khác / khách: chỉ thành tích đã đạt của tài khoản còn hoạt động, không thuộc nhóm dưới 16 (D78).
    const hidden = proof.user.deletedAt !== null || proof.user.status === "banned" || proof.user.ageBand === "u16";
    if (proof.status !== "passed" || hidden) throw new DomainError("NOT_FOUND", "Không tìm thấy bằng chứng.");
  }
  if (proof.status !== "passed") throw new DomainError("PRECONDITION_FAILED", "Bằng chứng chưa được xác thực.");

  const [level, nextLevel, ledgerRow, curve, thresholds] = await Promise.all([
    db.skillLevel.findUnique({
      where: { skillId_level: { skillId: proof.skillId, level: proof.targetLevel } },
      select: { title: true },
    }),
    db.skillLevel.findUnique({
      where: { skillId_level: { skillId: proof.skillId, level: proof.targetLevel + 1 } },
      select: { title: true },
    }),
    db.xpLedger.findFirst({ where: { userId: ownerId, refType: "proof", refId: proof.id, reason: "proof_passed" } }),
    getAccountLevelCurve(db),
    getRarityThresholds(db),
  ]);
  const xpAwarded = ledgerRow?.amount ?? 0;
  const totalAfter = ledgerRow
    ? ((await db.xpLedger.aggregate({ where: { userId: ownerId, createdAt: { lte: ledgerRow.createdAt } }, _sum: { amount: true } }))._sum.amount ?? 0)
    : 0;

  const [atOrAbove, all] = await Promise.all([
    db.userSkill.count({ where: { skillId: proof.skillId, level: { gte: proof.targetLevel } } }),
    db.userSkill.count({ where: { skillId: proof.skillId } }),
  ]);
  const topPercent = all > 0 ? Math.min(100, Math.max(1, Math.ceil((atOrAbove / all) * 100))) : 100;

  // Kỹ năng con vừa mở
  const childCandidates = proof.skill.skillEdgesParentSkill.filter(
    (e) => e.requiredLevel === proof.targetLevel && e.childSkill.status === "active",
  );
  const otherParentIds = [
    ...new Set(childCandidates.flatMap((e) => e.childSkill.skillEdgesChildSkill.map((x) => x.parentSkillId))),
  ];
  const myLevels = new Map(
    (
      await db.userSkill.findMany({
        where: { userId: ownerId, skillId: { in: otherParentIds } },
        select: { skillId: true, level: true },
      })
    ).map((r) => [r.skillId, r.level]),
  );
  const unlockedSkills = childCandidates
    .filter((e) => e.childSkill.skillEdgesChildSkill.every((x) => (myLevels.get(x.parentSkillId) ?? 0) >= x.requiredLevel))
    .map((e) => ({ slug: e.childSkill.slug, name: e.childSkill.name }));

  return {
    proofId: proof.id,
    skill: {
      slug: proof.skill.slug,
      name: proof.skill.name,
      category: proof.skill.category,
      maxLevel: proof.skill.maxLevel,
      rarity: rarityOf(proof.skill.holderCount, thresholds),
    },
    level: proof.targetLevel,
    levelTitle: level?.title ?? null,
    nextLevelTitle: proof.targetLevel < proof.skill.maxLevel ? (nextLevel?.title ?? null) : null,
    isMaxLevel: proof.targetLevel === proof.skill.maxLevel,
    xpAwarded,
    accountLevelBefore: accountLevelForXp(totalAfter - xpAwarded, curve.step),
    accountLevelAfter: accountLevelForXp(totalAfter, curve.step),
    passVotes: proof.reviews.filter((r) => r.verdict === "pass").length,
    totalVotes: proof.reviews.length,
    topPercent,
    badges: proof.userBadges.map((b) => b.badge),
    unlockedSkills,
    displayName: proof.user.displayName,
    isFounding: proof.user.isFounding,
    saved: await isSaved(db, p.userId, "proof", proof.id),
    isOwner,
  };
}

export type ShareCard = {
  proofId: string;
  /** Chỉ tên hiển thị — không handle, không id, không email. */
  displayName: string;
  /** Chủ thành tích là "Thành viên sáng lập" (D84). */
  isFounding: boolean;
  skill: { slug: string; name: string; category: { slug: string; name: string } };
  level: number;
  /** skill_levels.title của cấp đạt (vd. "Thành thạo"). */
  levelTitle: string | null;
  maxLevel: number;
  rarity: Rarity;
  verifiedCount: number;
  decidedAt: Date | null;
  /** Người xem (nếu đăng nhập) đã lưu bằng chứng này. false khi không có viewerId. */
  saved: boolean;
};

/** Dữ liệu công khai cho thẻ chia sẻ / trang /share/[proofId]. Chỉ bằng chứng đã đạt của tài khoản còn hoạt động. */
export async function getShareCard(db: Db, p: { proofId: string; viewerId?: string | null }): Promise<ShareCard> {
  const proof = await db.proof.findFirst({
    where: { id: p.proofId, status: "passed", deletedAt: null, user: { deletedAt: null, status: { not: "banned" }, ...NOT_UNDER_16 } },
    select: {
      id: true,
      skillId: true,
      targetLevel: true,
      decidedAt: true,
      user: { select: { displayName: true, isFounding: true } },
      skill: { select: { slug: true, name: true, maxLevel: true, holderCount: true, category: { select: { slug: true, name: true } } } },
      reviews: { where: { verdict: "pass", assignment: { state: "done" } }, select: { id: true } },
    },
  });
  if (!proof) throw new DomainError("NOT_FOUND", "Không tìm thấy thành tích.");
  const thresholds = await getRarityThresholds(db);
  const level = await db.skillLevel.findUnique({
    where: { skillId_level: { skillId: proof.skillId, level: proof.targetLevel } },
    select: { title: true },
  });
  return {
    proofId: proof.id,
    displayName: proof.user.displayName,
    isFounding: proof.user.isFounding,
    skill: { slug: proof.skill.slug, name: proof.skill.name, category: proof.skill.category },
    level: proof.targetLevel,
    levelTitle: level?.title ?? null,
    maxLevel: proof.skill.maxLevel,
    rarity: rarityOf(proof.skill.holderCount, thresholds),
    verifiedCount: proof.reviews.length,
    decidedAt: proof.decidedAt,
    saved: await isSaved(db, p.viewerId, "proof", proof.id),
  };
}
