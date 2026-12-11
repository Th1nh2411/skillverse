import { getAccountLevelCurve, getRarityThresholds } from "./config";
import { toAgeBand, type AgeBand } from "./age";
import { getCharacter, type CharacterView } from "./character";
import { getCompanionView, type CompanionView } from "./companion";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { loadLevelIndex, userSkillProgressFields, type UserSkillProgressFields } from "./milestones";
import { loadSkillProgress } from "./progress";
import { loadSelfProgress } from "./selfChecks";
import { getPublicRhythmWeeks } from "./rhythm";
import { rarityOf, rarityRank, type Rarity } from "./rarity";
import { xpProgress, type XpProgress } from "./xp";

export type FeaturedSkill = UserSkillProgressFields & {
  skillId: string;
  slug: string;
  name: string;
  category: { slug: string; name: string };
  level: number;
  /** Tên mốc đã xác thực (null khi level 0). */
  levelTitle: string | null;
  /** Tiến độ tự đánh dấu (D73), luôn ≥ level; tiến độ hiển thị = selfLevel. */
  selfLevel: number;
  selfLevelTitle: string | null;
  maxLevel: number;
  /** Tên mốc kế tiếp sau selfLevel (null khi đã xong mốc cuối). */
  nextLevelTitle: string | null;
  holderCount: number;
  rarity: Rarity;
  /** Số người duyệt khác nhau đã chấm đạt các bằng chứng đã đạt của người này ở kỹ năng này. */
  verifiedByCount: number;
  /**
   * Bằng chứng đang chờ duyệt (pending / in_review / disputed), nếu có. CHỈ có giá trị khi xem hồ sơ của chính mình
   * hoặc người xem là biên tập viên — người khác luôn nhận null (giữ ẩn danh người nộp với người duyệt).
   */
  pendingTargetLevel: number | null;
  /** Tên mốc của pendingTargetLevel. */
  pendingLevelTitle: string | null;
};

export type Profile = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isMe: boolean;
  isEditor: boolean;
  /** "Thành viên sáng lập" (D84). */
  isFounding: boolean;
  reputation: number;
  xp: XpProgress;
  stats: {
    /** Số kỹ năng đang theo (mọi user_skills, kể cả cấp 0 — D65). */
    skillCount: number;
    /** Số kỹ năng đạt cấp ≥ 1 mà kỹ năng đó Hiếm/Huyền thoại (huy hiệu vải hiếm). */
    rareBadgeCount: number;
    /** Số thử thách đã tham gia. */
    challengeCount: number;
    followerCount: number;
    followingCount: number;
  };
  /** Danh mục có nhiều kỹ năng nhất (tối đa 3). */
  topCategories: { slug: string; name: string }[];
  /** Sắp theo độ hiếm (huyền thoại trước) rồi cấp giảm dần. */
  featuredSkills: FeaturedSkill[];
  /** Người xem đang theo dõi người này (false nếu là chính mình / chưa đăng nhập). */
  viewerFollows: boolean;
  onboarded: boolean;
  /** Nhóm tuổi (D78) — chỉ có khi xem hồ sơ của chính mình; người khác luôn null. */
  ageBand: AgeBand | null;
  /** Có xuất hiện trong danh sách "Đang học kỹ năng này" (D83) — chỉ có khi xem hồ sơ của chính mình; người khác null. */
  showInLearners: boolean | null;
  /** Tài khoản có email không (không bao giờ trả địa chỉ) — chỉ có khi xem hồ sơ của chính mình; người khác null. */
  hasEmail: boolean | null;
  /** Đã đọc quy tắc cộng đồng lúc nào (D86) — chỉ có khi xem hồ sơ của chính mình; người khác null. */
  rulesAckAt: Date | null;
  /** Bạn đồng hành (D101) — công khai cùng hồ sơ; null khi người này chưa chọn. */
  companion: CompanionView | null;
  /** Thẻ nhân vật (D102): chỉ số theo danh mục, nghề, hành trình — công khai cùng hồ sơ. */
  character: CharacterView;
  /** Nhịp tuần (D95): số tuần có luyện trong nhịp hiện tại — phần công khai duy nhất của nhịp. Chi tiết: rhythm.me. */
  rhythm: { currentWeeks: number };
};

/**
 * Người dùng của một hồ sơ + quyền xem — MỘT quy tắc dùng chung cho mọi view gắn với hồ sơ (profile.me / byHandle,
 * profile.patches): tài khoản đã xóa → NOT_FOUND; hồ sơ người dưới 16 tuổi → NOT_FOUND với mọi người trừ chính họ
 * và biên tập viên (D78).
 */
export async function loadVisibleProfileUser(db: Db, input: { handle?: string; userId?: string; viewerId?: string | null }) {
  if (!input.handle && !input.userId) throw new DomainError("BAD_REQUEST", "Thiếu người dùng cần xem.");
  const user = await db.user.findFirst({
    where: { ...(input.userId ? { id: input.userId } : { handle: input.handle }), deletedAt: null },
    select: {
      id: true,
      handle: true,
      displayName: true,
      avatarUrl: true,
      isEditor: true,
      isFounding: true,
      showInLearners: true,
      email: true,
      rulesAckAt: true,
      reputation: true,
      totalXp: true,
      onboardedAt: true,
      ageBand: true,
    },
  });
  if (!user) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  const isMe = !!input.viewerId && input.viewerId === user.id;
  let viewerIsEditor = false;
  if (input.viewerId && !isMe) {
    viewerIsEditor = (await db.user.findUnique({ where: { id: input.viewerId }, select: { isEditor: true } }))?.isEditor ?? false;
  }
  // D78: hồ sơ người dưới 16 tuổi không công khai — chỉ chính họ và biên tập viên xem được.
  if (user.ageBand === "u16" && !isMe && !viewerIsEditor) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  return { user, isMe, viewerIsEditor };
}

export async function getProfile(
  db: Db,
  input: { handle?: string; userId?: string; viewerId?: string | null; featuredLimit?: number; now?: Date },
): Promise<Profile> {
  const { user, isMe, viewerIsEditor } = await loadVisibleProfileUser(db, input);
  const canSeePending = isMe || viewerIsEditor;

  const [curve, thresholds] = await Promise.all([getAccountLevelCurve(db), getRarityThresholds(db)]);

  // Lớp trò chơi nhẹ (D101, D102): một lần nạp tiến độ mốc dùng chung cho bạn đồng hành và thẻ nhân vật.
  const progress = await loadSkillProgress(db, [user.id]);
  const [companion, character] = await Promise.all([
    getCompanionView(db, { userId: user.id, isFounding: user.isFounding, progress }),
    getCharacter(db, { userId: user.id, progress }),
  ]);

  const [userSkills, pending, challengeCount, followerCount, followingCount, viewerFollow] = await Promise.all([
    db.userSkill.findMany({
      where: { userId: user.id, skill: { status: "active" } },
      select: {
        level: true,
        skill: {
          select: {
            id: true,
            slug: true,
            name: true,
            maxLevel: true,
            holderCount: true,
            category: { select: { slug: true, name: true } },
          },
        },
      },
    }),
    canSeePending
      ? db.proof.findMany({
          where: { userId: user.id, status: { in: ["pending", "in_review", "disputed"] }, deletedAt: null },
          select: { skillId: true, targetLevel: true },
        })
      : Promise.resolve([] as { skillId: string; targetLevel: number }[]),
    db.challengeEntry.count({ where: { userId: user.id } }),
    db.follow.count({ where: { followeeId: user.id } }),
    db.follow.count({ where: { followerId: user.id } }),
    input.viewerId && input.viewerId !== user.id
      ? db.follow.count({ where: { followerId: input.viewerId, followeeId: user.id } })
      : Promise.resolve(0),
  ]);

  const pendingBySkill = new Map(pending.map((p) => [p.skillId, p.targetLevel]));

  // Người duyệt đạt (khác nhau) trên các bằng chứng đã đạt, theo kỹ năng.
  const passReviews = await db.review.findMany({
    where: { verdict: "pass", proof: { userId: user.id, status: "passed", deletedAt: null } },
    select: { reviewerId: true, proof: { select: { skillId: true } } },
  });
  const verifiers = new Map<string, Set<string>>();
  for (const r of passReviews) {
    const set = verifiers.get(r.proof.skillId) ?? new Set<string>();
    set.add(r.reviewerId);
    verifiers.set(r.proof.skillId, set);
  }

  const idx = await loadLevelIndex(
    db,
    userSkills.map((us) => us.skill.id),
  );
  const titleOf = idx.titleOf;
  const self = await loadSelfProgress(
    db,
    user.id,
    userSkills.map((us) => us.skill.id),
  );
  const selfOf = (us: (typeof userSkills)[number]) => self.selfLevel(us.skill.id, us.level, us.skill.maxLevel);
  const featured: FeaturedSkill[] = userSkills
    .filter((us) => us.level >= 1 || selfOf(us) >= 1 || pendingBySkill.has(us.skill.id))
    .map((us) => ({
      skillId: us.skill.id,
      slug: us.skill.slug,
      name: us.skill.name,
      category: us.skill.category,
      level: us.level,
      levelTitle: titleOf(us.skill.id, us.level),
      selfLevel: selfOf(us),
      selfLevelTitle: titleOf(us.skill.id, selfOf(us)),
      maxLevel: us.skill.maxLevel,
      nextLevelTitle: selfOf(us) < us.skill.maxLevel ? titleOf(us.skill.id, selfOf(us) + 1) : null,
      holderCount: us.skill.holderCount,
      rarity: rarityOf(us.skill.holderCount, thresholds),
      verifiedByCount: verifiers.get(us.skill.id)?.size ?? 0,
      pendingTargetLevel: pendingBySkill.get(us.skill.id) ?? null,
      pendingLevelTitle: titleOf(us.skill.id, pendingBySkill.get(us.skill.id)),
      ...userSkillProgressFields(idx, us.skill.id, us.level, selfOf(us), us.skill.maxLevel),
    }))
    .sort((a, b) => rarityRank(a.rarity) - rarityRank(b.rarity) || b.level - a.level || a.name.localeCompare(b.name));

  const achieved = featured.filter((f) => f.level >= 1);
  const catCount = new Map<string, { slug: string; name: string; n: number }>();
  for (const f of achieved) {
    const c = catCount.get(f.category.slug) ?? { ...f.category, n: 0 };
    c.n += 1;
    catCount.set(f.category.slug, c);
  }

  return {
    id: user.id,
    handle: user.handle,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    isMe,
    isEditor: user.isEditor,
    isFounding: user.isFounding,
    reputation: user.reputation,
    xp: xpProgress(user.totalXp, curve.step),
    stats: {
      skillCount: userSkills.length,
      rareBadgeCount: achieved.filter((f) => f.rarity !== null).length,
      challengeCount,
      followerCount,
      followingCount,
    },
    topCategories: [...catCount.values()]
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
      .slice(0, 3)
      .map(({ slug, name }) => ({ slug, name })),
    featuredSkills: featured.slice(0, input.featuredLimit ?? 6),
    viewerFollows: viewerFollow > 0,
    onboarded: user.onboardedAt !== null,
    ageBand: isMe ? toAgeBand(user.ageBand) : null,
    showInLearners: isMe ? user.showInLearners : null,
    hasEmail: isMe ? Boolean(user.email) : null,
    rulesAckAt: isMe ? user.rulesAckAt : null,
    companion,
    character,
    rhythm: { currentWeeks: await getPublicRhythmWeeks(db, { userId: user.id, now: input.now }) },
  };
}

export type UserSkillItem = UserSkillProgressFields & {
  skillId: string;
  slug: string;
  name: string;
  level: number;
  levelTitle: string | null;
  /** Tiến độ tự đánh dấu (D73), ≥ level. Danh sách vẫn chỉ gồm kỹ năng đã xác thực ≥ 1 (dạy khi trao đổi). */
  selfLevel: number;
  selfLevelTitle: string | null;
  maxLevel: number;
  /** Tên mốc kế tiếp sau selfLevel. */
  nextLevelTitle: string | null;
  category: { slug: string; name: string };
  rarity: Rarity;
};

/**
 * Toàn bộ kỹ năng đã đạt cấp ≥ 1 của một người (không cắt như featuredSkills) — dùng cho đề nghị trao đổi
 * ("Bạn dạy / Họ dạy"). Sắp theo cấp giảm dần rồi tên.
 */
export async function listUserSkills(
  db: Db,
  input: { handle?: string; userId?: string; viewerId?: string | null },
): Promise<UserSkillItem[]> {
  if (!input.handle && !input.userId) throw new DomainError("BAD_REQUEST", "Thiếu người dùng cần xem.");
  const user = await db.user.findFirst({
    where: { ...(input.userId ? { id: input.userId } : { handle: input.handle }), deletedAt: null, status: { not: "banned" } },
    select: { id: true, ageBand: true },
  });
  if (!user || (user.ageBand === "u16" && input.viewerId !== user.id)) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  const [rows, thresholds] = await Promise.all([
    db.userSkill.findMany({
      where: { userId: user.id, level: { gte: 1 }, skill: { status: "active" } },
      select: {
        level: true,
        skill: {
          select: { id: true, slug: true, name: true, maxLevel: true, holderCount: true, category: { select: { slug: true, name: true } } },
        },
      },
    }),
    getRarityThresholds(db),
  ]);
  const idx = await loadLevelIndex(
    db,
    rows.map((r) => r.skill.id),
  );
  const titleOf = idx.titleOf;
  const self = await loadSelfProgress(
    db,
    user.id,
    rows.map((r) => r.skill.id),
  );
  return rows
    .map((r) => ({ r, sl: self.selfLevel(r.skill.id, r.level, r.skill.maxLevel) }))
    .map(({ r, sl }) => ({
      skillId: r.skill.id,
      slug: r.skill.slug,
      name: r.skill.name,
      level: r.level,
      levelTitle: titleOf(r.skill.id, r.level),
      selfLevel: sl,
      selfLevelTitle: titleOf(r.skill.id, sl),
      maxLevel: r.skill.maxLevel,
      nextLevelTitle: sl < r.skill.maxLevel ? titleOf(r.skill.id, sl + 1) : null,
      ...userSkillProgressFields(idx, r.skill.id, r.level, sl, r.skill.maxLevel),
      category: r.skill.category,
      rarity: rarityOf(r.skill.holderCount, thresholds),
    }))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name, "vi"));
}
