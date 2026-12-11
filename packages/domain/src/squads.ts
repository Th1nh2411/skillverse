/**
 * Tổ đội (D109, D110) — 2–5 người cùng MỘT kỹ năng, nhắc nhau luyện. Sau cờ `features.groups`, MẶC ĐỊNH TẮT.
 * - Mục tiêu tuần CHUNG: "cả tổ đều có luyện tuần này" — suy ra từ `weekly_activity` (D95), không lưu, không xếp hạng,
 *   không so ai hơn ai. Không XP, không uy tín, không ghi `user_skills.level`.
 * - Giới hạn đọc từ `app_config.squad_rules`: sức chứa, số tổ mỗi người, một tổ cho mỗi kỹ năng.
 * - Người dưới 16 tuổi / chưa khai tuổi không tạo, không vào được (AGE_RESTRICTED / AGE_REQUIRED); người đang bị xử
 *   phạt cũng vậy — dùng chung `assertCanPost` với mọi nội dung công khai (gồm cả chốt số điện thoại khi cờ bật).
 * - Liên kết mời chỉ chứa mã mờ `invite_code`; chủ tổ đổi mã được (mã cũ hết hiệu lực ngay).
 * - Không có trò chuyện nhóm (tin nhắn riêng sẵn có là đủ; chat nhóm = thêm gánh kiểm duyệt). Tương tác trong tổ chỉ là
 *   "cổ vũ" / "nhắc nhẹ" một chạm, có trần mỗi ngày.
 */
import { randomBytes } from "node:crypto";
import { Prisma } from "@skillverse/db";
import { squadName, type SquadCheerKind } from "@skillverse/validation";
import { isoWeekStartVn, recordEvent } from "./analytics";
import { loadCompanionBadges, type CompanionBadge } from "./companion";
import { getConfig } from "./config";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";
import { assertFeature, isFeatureOn } from "./features";
import { loadLevelIndex } from "./milestones";
import { activeSanctionKinds, assertCanPost } from "./moderation";
import { loadSkillProgress } from "./progress";
import { enqueuePush, type PushMessage } from "./push";
import { notifyCoalesced } from "./tips";
import { USER_SUMMARY_SELECT, type UserSummary } from "./userSummary";

const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;

/** app_config.squad_rules (migration 0019). */
export type SquadRules = {
  max_members: number;
  /** Từ ngần này người mới tính mục tiêu tuần chung (một mình thì chưa phải "cả tổ"). */
  min_members: number;
  max_squads_per_user: number;
  nudge_per_member_per_day: number;
  cheer_per_member_per_day: number;
  activity_days: number;
  activity_limit: number;
};

export function getSquadRules(db: Db): Promise<SquadRules> {
  return getConfig<SquadRules>(db, "squad_rules");
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** 00:00 hôm nay theo giờ Việt Nam (mốc thời gian thật). */
function vnDayStart(now: Date): Date {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - VN_OFFSET_MS);
}

export function newInviteCode(): string {
  return randomBytes(18).toString("base64url");
}

/** Thành viên "đang ở trong tổ": chưa rời, tài khoản chưa xóa / chưa bị khóa. */
const ACTIVE_MEMBER = { leftAt: null, user: { deletedAt: null, status: { not: "banned" } } } satisfies Prisma.SquadMemberWhereInput;

// ---------------------------------------------------------------------------
// Mục tiêu tuần chung (hàm thuần)
// ---------------------------------------------------------------------------

export type SquadWeeklyGoal = {
  /** Thứ Hai đầu tuần (giờ Việt Nam), YYYY-MM-DD. */
  weekStart: string;
  /** Số thành viên đã luyện tuần này / tổng số thành viên. */
  practiced: number;
  total: number;
  /** Tổ đã đủ người để có mục tiêu chung chưa (≥ min_members). */
  active: boolean;
  /** Cả tổ đều đã luyện tuần này. */
  complete: boolean;
};

export function squadWeeklyGoal(p: { weekStart: string; practicedFlags: boolean[]; minMembers: number }): SquadWeeklyGoal {
  const total = p.practicedFlags.length;
  const practiced = p.practicedFlags.filter(Boolean).length;
  const active = total >= Math.max(1, p.minMembers);
  return { weekStart: p.weekStart, practiced, total, active, complete: active && practiced === total };
}

// ---------------------------------------------------------------------------
// Tiện ích trong transaction
// ---------------------------------------------------------------------------

/** Khóa theo người dùng tới hết transaction: hai lần tạo / vào tổ song song của cùng một người chạy lần lượt. */
async function lockUser(tx: Db, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`squad-user:${userId}`}, 0))`;
}

/** Khóa dòng tổ (đếm chỗ trống, chuyển quyền chủ tổ). Trả null khi không có. */
async function lockSquad(tx: Db, where: { id: string } | { inviteCode: string }) {
  const rows =
    "id" in where
      ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM squads WHERE id = ${where.id}::uuid FOR UPDATE`
      : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM squads WHERE invite_code = ${where.inviteCode} FOR UPDATE`;
  const id = rows[0]?.id;
  return id ? tx.squad.findUnique({ where: { id }, include: { skill: { select: { id: true, slug: true, name: true, status: true } } } }) : null;
}

function cleanName(raw: string): string {
  const r = squadName.safeParse(raw);
  if (!r.success) throw new DomainError("BAD_REQUEST", r.error.issues[0]?.message ?? "Tên tổ không hợp lệ.");
  return r.data;
}

/** Còn chỗ cho người này vào thêm một tổ của kỹ năng này không (số tổ tối đa, một tổ mỗi kỹ năng). */
async function assertRoomForUser(tx: Db, p: { userId: string; skillId: string; rules: SquadRules }): Promise<void> {
  const mine = await tx.squadMember.findMany({
    where: { userId: p.userId, leftAt: null, squad: { archivedAt: null } },
    select: { squad: { select: { skillId: true } } },
  });
  if (mine.some((m) => m.squad.skillId === p.skillId)) {
    throw new DomainError("CONFLICT", "Bạn đã có một tổ ở kỹ năng này rồi.", "SQUAD_SKILL_TAKEN");
  }
  if (mine.length >= p.rules.max_squads_per_user) {
    throw new DomainError("CONFLICT", `Mỗi người tham gia tối đa ${p.rules.max_squads_per_user} tổ.`, "SQUAD_LIMIT");
  }
}

async function myMembership(db: Db, squadId: string, userId: string) {
  const m = await db.squadMember.findFirst({
    where: { squadId, userId, leftAt: null, squad: { archivedAt: null } },
    select: { role: true, joinedAt: true },
  });
  if (!m) throw new DomainError("NOT_FOUND", "Không tìm thấy tổ đội.");
  return m;
}

async function assertOwner(db: Db, squadId: string, userId: string): Promise<void> {
  const m = await myMembership(db, squadId, userId);
  if (m.role !== "owner") throw new DomainError("FORBIDDEN", "Chỉ chủ tổ được thực hiện.");
}

// ---------------------------------------------------------------------------
// Tạo / vào / rời
// ---------------------------------------------------------------------------

/** squad.create — người tạo là chủ tổ. Trả mã mời để chia sẻ. */
export async function createSquad(
  db: Db,
  p: { userId: string; skillId: string; name: string; now?: Date },
): Promise<{ id: string; inviteCode: string }> {
  const now = p.now ?? new Date();
  const name = cleanName(p.name);
  return withTx(db, async (tx) => {
    await assertFeature(tx, "groups");
    await assertCanPost(tx, p.userId, now);
    const skill = await tx.skill.findFirst({ where: { id: p.skillId, status: "active" }, select: { id: true, slug: true } });
    if (!skill) throw new DomainError("NOT_FOUND", "Không tìm thấy kỹ năng.");
    const rules = await getSquadRules(tx);
    await lockUser(tx, p.userId);
    await assertRoomForUser(tx, { userId: p.userId, skillId: skill.id, rules });
    const squad = await tx.squad.create({
      data: { skillId: skill.id, name, createdBy: p.userId, inviteCode: newInviteCode(), maxMembers: rules.max_members, createdAt: now },
    });
    await tx.squadMember.create({ data: { squadId: squad.id, userId: p.userId, role: "owner", joinedAt: now } });
    await recordEvent(tx, { name: "squad_create", userId: p.userId, props: { skill: skill.slug }, now });
    return { id: squad.id, inviteCode: squad.inviteCode };
  });
}

export type SquadInvitePreview = {
  id: string;
  name: string;
  skill: { id: string; slug: string; name: string };
  memberCount: number;
  maxMembers: number;
  full: boolean;
  alreadyMember: boolean;
  /** Vài thành viên để người được mời nhận ra bạn mình (tóm tắt hồ sơ công khai). */
  members: UserSummary[];
};

/** squad.invitePreview — người đã đăng nhập xem trước tổ theo mã mời trước khi bấm vào. Mã sai / tổ đã lưu trữ → NOT_FOUND. */
export async function getSquadInvitePreview(db: Db, p: { userId: string; inviteCode: string }): Promise<SquadInvitePreview> {
  await assertFeature(db, "groups");
  const squad = await db.squad.findFirst({
    where: { inviteCode: p.inviteCode, archivedAt: null, skill: { status: "active" } },
    include: {
      skill: { select: { id: true, slug: true, name: true } },
      members: { where: ACTIVE_MEMBER, orderBy: { joinedAt: "asc" }, select: { userId: true, user: { select: USER_SUMMARY_SELECT } } },
    },
  });
  if (!squad) throw new DomainError("NOT_FOUND", "Lời mời không còn hiệu lực.", "SQUAD_INVITE_INVALID");
  return {
    id: squad.id,
    name: squad.name,
    skill: squad.skill,
    memberCount: squad.members.length,
    maxMembers: squad.maxMembers,
    full: squad.members.length >= squad.maxMembers,
    alreadyMember: squad.members.some((m) => m.userId === p.userId),
    members: squad.members.map((m) => m.user),
  };
}

/** squad.join — vào tổ bằng mã mời. Đã là thành viên → idempotent (`alreadyMember`). */
export async function joinSquad(
  db: Db,
  p: { userId: string; inviteCode: string; now?: Date },
): Promise<{ squadId: string; alreadyMember: boolean }> {
  const now = p.now ?? new Date();
  return withTx(db, async (tx) => {
    await assertFeature(tx, "groups");
    await assertCanPost(tx, p.userId, now);
    await lockUser(tx, p.userId);
    const squad = await lockSquad(tx, { inviteCode: p.inviteCode });
    if (!squad || squad.archivedAt || squad.skill.status !== "active") {
      throw new DomainError("NOT_FOUND", "Lời mời không còn hiệu lực.", "SQUAD_INVITE_INVALID");
    }
    const existing = await tx.squadMember.findUnique({ where: { squadId_userId: { squadId: squad.id, userId: p.userId } } });
    if (existing && existing.leftAt === null) return { squadId: squad.id, alreadyMember: true };
    const rules = await getSquadRules(tx);
    await assertRoomForUser(tx, { userId: p.userId, skillId: squad.skillId, rules });
    const count = await tx.squadMember.count({ where: { squadId: squad.id, ...ACTIVE_MEMBER } });
    if (count >= squad.maxMembers) throw new DomainError("CONFLICT", "Tổ này đã đủ người.", "SQUAD_FULL");
    // Tổ không còn ai (mọi thành viên bị khóa / đã xóa tài khoản) → người vào làm chủ tổ.
    const role = count === 0 ? "owner" : "member";
    await tx.squadMember.upsert({
      where: { squadId_userId: { squadId: squad.id, userId: p.userId } },
      update: { leftAt: null, joinedAt: now, role },
      create: { squadId: squad.id, userId: p.userId, role, joinedAt: now },
    });
    await recordEvent(tx, { name: "squad_join", userId: p.userId, props: { skill: squad.skill.slug, members: count + 1 }, now });
    return { squadId: squad.id, alreadyMember: false };
  });
}

/**
 * squad.leave — chủ tổ rời thì quyền chủ tổ chuyển cho thành viên vào sớm nhất còn lại; không còn ai → tổ tự lưu trữ.
 * Không cần đủ điều kiện đăng bài: ai cũng rời được.
 */
export async function leaveSquad(
  db: Db,
  p: { userId: string; squadId: string; now?: Date },
): Promise<{ left: true; ownerTransferred: boolean; archived: boolean }> {
  const now = p.now ?? new Date();
  return withTx(db, async (tx) => {
    await assertFeature(tx, "groups");
    const squad = await lockSquad(tx, { id: p.squadId });
    if (!squad || squad.archivedAt) throw new DomainError("NOT_FOUND", "Không tìm thấy tổ đội.");
    const me = await myMembership(tx, p.squadId, p.userId);
    await tx.squadMember.update({
      where: { squadId_userId: { squadId: p.squadId, userId: p.userId } },
      data: { leftAt: now, role: "member" },
    });
    const next = await tx.squadMember.findFirst({
      where: { squadId: p.squadId, ...ACTIVE_MEMBER },
      orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
      select: { userId: true },
    });
    if (!next) {
      await tx.squad.update({ where: { id: p.squadId }, data: { archivedAt: now } });
      return { left: true as const, ownerTransferred: false, archived: true };
    }
    if (me.role === "owner") {
      await tx.squadMember.update({ where: { squadId_userId: { squadId: p.squadId, userId: next.userId } }, data: { role: "owner" } });
      return { left: true as const, ownerTransferred: true, archived: false };
    }
    return { left: true as const, ownerTransferred: false, archived: false };
  });
}

/** squad.rename — chỉ chủ tổ. */
export async function renameSquad(db: Db, p: { userId: string; squadId: string; name: string }): Promise<{ id: string; name: string }> {
  const name = cleanName(p.name);
  await assertFeature(db, "groups");
  await assertOwner(db, p.squadId, p.userId);
  await db.squad.update({ where: { id: p.squadId }, data: { name } });
  return { id: p.squadId, name };
}

/** squad.archive — chỉ chủ tổ. Tổ biến mất với mọi thành viên, mã mời hết hiệu lực, chỗ của mỗi người được trả lại. */
export async function archiveSquad(db: Db, p: { userId: string; squadId: string; now?: Date }): Promise<{ archived: true }> {
  await assertFeature(db, "groups");
  await assertOwner(db, p.squadId, p.userId);
  await db.squad.updateMany({ where: { id: p.squadId, archivedAt: null }, data: { archivedAt: p.now ?? new Date() } });
  return { archived: true };
}

/** squad.rotateInvite — chỉ chủ tổ. Mã cũ hết hiệu lực ngay. */
export async function rotateSquadInvite(db: Db, p: { userId: string; squadId: string }): Promise<{ inviteCode: string }> {
  await assertFeature(db, "groups");
  await assertOwner(db, p.squadId, p.userId);
  const inviteCode = newInviteCode();
  await db.squad.update({ where: { id: p.squadId }, data: { inviteCode } });
  return { inviteCode };
}

// ---------------------------------------------------------------------------
// Đọc
// ---------------------------------------------------------------------------

async function practicedThisWeek(db: Db, userIds: string[], weekStart: Date): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db.weeklyActivity.findMany({
    where: { userId: { in: [...new Set(userIds)] }, isoWeekStart: weekStart },
    select: { userId: true },
  });
  return new Set(rows.map((r) => r.userId));
}

export type SquadListItem = {
  id: string;
  name: string;
  skill: { id: string; slug: string; name: string };
  role: "owner" | "member";
  memberCount: number;
  maxMembers: number;
  weeklyGoal: SquadWeeklyGoal;
  /** Xem trước tối đa SQUAD_PREVIEW_MEMBERS thành viên (vào sớm trước) — bản gọn của members[] trong squad.get. */
  members: SquadMemberPreview[];
};

export const SQUAD_PREVIEW_MEMBERS = 5;

export type SquadMemberPreview = UserSummary & {
  role: "owner" | "member";
  isMe: boolean;
  companion: CompanionBadge | null;
  practicedThisWeek: boolean;
};

export type MySquads = {
  items: SquadListItem[];
  /** Số tổ tối đa mỗi người (squad_rules) và còn tạo / vào thêm được không. */
  maxSquads: number;
  canJoinMore: boolean;
};

/** squad.mine — các tổ tôi đang ở, kèm tiến độ mục tiêu tuần chung + xem trước thành viên. Số truy vấn cố định cho cả danh sách. */
export async function listMySquads(db: Db, p: { userId: string; now?: Date }): Promise<MySquads> {
  const now = p.now ?? new Date();
  await assertFeature(db, "groups");
  const rules = await getSquadRules(db);
  const mine = await db.squadMember.findMany({
    where: { userId: p.userId, leftAt: null, squad: { archivedAt: null } },
    orderBy: { joinedAt: "asc" },
    select: {
      role: true,
      squad: {
        select: {
          id: true,
          name: true,
          maxMembers: true,
          skill: { select: { id: true, slug: true, name: true } },
          members: {
            where: ACTIVE_MEMBER,
            orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
            select: { userId: true, role: true, user: { select: USER_SUMMARY_SELECT } },
          },
        },
      },
    },
  });
  const week = isoWeekStartVn(now);
  const preview = (m: (typeof mine)[number]) => m.squad.members.slice(0, SQUAD_PREVIEW_MEMBERS);
  const [done, companions] = await Promise.all([
    practicedThisWeek(db, mine.flatMap((m) => m.squad.members.map((x) => x.userId)), week),
    loadCompanionBadges(db, mine.flatMap((m) => preview(m).map((x) => x.userId))),
  ]);
  return {
    items: mine.map((m) => ({
      id: m.squad.id,
      name: m.squad.name,
      skill: m.squad.skill,
      role: m.role === "owner" ? "owner" : "member",
      memberCount: m.squad.members.length,
      maxMembers: m.squad.maxMembers,
      weeklyGoal: squadWeeklyGoal({
        weekStart: ymd(week),
        practicedFlags: m.squad.members.map((x) => done.has(x.userId)),
        minMembers: rules.min_members,
      }),
      members: preview(m).map((x) => ({
        ...x.user,
        role: x.role === "owner" ? ("owner" as const) : ("member" as const),
        isMe: x.userId === p.userId,
        companion: companions.get(x.userId) ?? null,
        practicedThisWeek: done.has(x.userId),
      })),
    })),
    maxSquads: rules.max_squads_per_user,
    canJoinMore: mine.length < rules.max_squads_per_user,
  };
}

export type SquadMemberView = UserSummary & {
  /** Dùng cho squad.cheer({ toUserId }) — chỉ thành viên cùng tổ thấy. */
  userId: string;
  role: "owner" | "member";
  joinedAt: Date;
  isMe: boolean;
  companion: CompanionBadge | null;
  /** Nhịp tuần: tuần này đã luyện chưa (không lộ số buổi, không so sánh). */
  practicedThisWeek: boolean;
  /** Mốc hiện tại ở kỹ năng của tổ: số mốc đã làm (tự đánh dấu hoặc đã xác thực), số đã xác thực, tên mốc đang đứng. */
  milestone: { level: number; verifiedLevel: number; title: string | null };
  /** Hôm nay tôi còn cổ vũ / nhắc người này được không (luôn false với chính mình). */
  canCheer: boolean;
  canNudge: boolean;
};

export type SquadActivityItem = {
  type: "tick" | "verified" | "tip";
  user: UserSummary;
  /** Mốc liên quan (mẹo không gắn mốc → null). */
  level: number | null;
  /** Tên mốc, hoặc tiêu đề mẹo. */
  title: string | null;
  /** Chỉ với mẹo — để mở tip.get. */
  tipId: string | null;
  at: Date;
};

export type SquadDetail = {
  id: string;
  name: string;
  skill: { id: string; slug: string; name: string; maxLevel: number };
  role: "owner" | "member";
  /** Mọi thành viên đều thấy mã mời để rủ thêm bạn; chỉ chủ tổ đổi được mã. */
  inviteCode: string;
  maxMembers: number;
  createdAt: Date;
  members: SquadMemberView[];
  weeklyGoal: SquadWeeklyGoal;
  /** Hoạt động gần đây của các thành viên TRONG kỹ năng này (mới nhất trước). */
  activity: SquadActivityItem[];
};

/** squad.get — chỉ thành viên (người ngoài → NOT_FOUND, không lộ tổ có tồn tại hay không). */
export async function getSquad(db: Db, p: { userId: string; squadId: string; now?: Date }): Promise<SquadDetail> {
  const now = p.now ?? new Date();
  await assertFeature(db, "groups");
  const me = await myMembership(db, p.squadId, p.userId);
  const [rules, squad] = await Promise.all([
    getSquadRules(db),
    db.squad.findUniqueOrThrow({
      where: { id: p.squadId },
      include: {
        skill: { select: { id: true, slug: true, name: true, maxLevel: true } },
        members: {
          where: ACTIVE_MEMBER,
          orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
          select: { userId: true, role: true, joinedAt: true, user: { select: USER_SUMMARY_SELECT } },
        },
      },
    }),
  ]);
  const ids = squad.members.map((m) => m.userId);
  const week = isoWeekStartVn(now);
  const since = new Date(now.getTime() - rules.activity_days * DAY_MS);
  const [done, companions, progress, levels, sentToday, ticks, verified, tips] = await Promise.all([
    practicedThisWeek(db, ids, week),
    loadCompanionBadges(db, ids),
    loadSkillProgress(db, ids),
    loadLevelIndex(db, [squad.skillId]),
    db.squadCheer.groupBy({
      by: ["toUser", "kind"],
      where: { fromUser: p.userId, createdAt: { gte: vnDayStart(now) } },
      _count: { _all: true },
    }),
    db.milestoneCheck.findMany({
      where: { userId: { in: ids }, createdAt: { gte: since }, skillLevel: { skillId: squad.skillId } },
      orderBy: { createdAt: "desc" },
      take: rules.activity_limit,
      select: { userId: true, createdAt: true, skillLevel: { select: { level: true, title: true } } },
    }),
    db.proof.findMany({
      where: { userId: { in: ids }, skillId: squad.skillId, status: "passed", deletedAt: null, decidedAt: { gte: since } },
      orderBy: { decidedAt: "desc" },
      take: rules.activity_limit,
      select: { userId: true, targetLevel: true, decidedAt: true },
    }),
    db.post.findMany({
      where: { authorId: { in: ids }, skillId: squad.skillId, kind: "tip", deletedAt: null, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: rules.activity_limit,
      select: { id: true, authorId: true, title: true, createdAt: true, skillLevel: { select: { level: true } } },
    }),
  ]);
  const sent = (to: string, kind: SquadCheerKind) => sentToday.find((s) => s.toUser === to && s.kind === kind)?._count._all ?? 0;
  const progressOf = new Map(progress.filter((r) => r.skillId === squad.skillId).map((r) => [r.userId, r]));
  const summaryOf = new Map(squad.members.map((m) => [m.userId, m.user]));

  const members: SquadMemberView[] = squad.members.map((m) => {
    const pr = progressOf.get(m.userId);
    const level = pr?.done ?? 0;
    const isMe = m.userId === p.userId;
    const practiced = done.has(m.userId);
    return {
      ...m.user,
      userId: m.userId,
      role: m.role === "owner" ? "owner" : "member",
      joinedAt: m.joinedAt,
      isMe,
      companion: companions.get(m.userId) ?? null,
      practicedThisWeek: practiced,
      milestone: { level, verifiedLevel: pr?.verified ?? 0, title: levels.titleOf(squad.skillId, level) },
      canCheer: !isMe && sent(m.userId, "cheer") < rules.cheer_per_member_per_day,
      canNudge: !isMe && !practiced && sent(m.userId, "nudge") < rules.nudge_per_member_per_day,
    };
  });

  const activity: SquadActivityItem[] = [
    ...ticks.map((t) => ({ type: "tick" as const, userId: t.userId, level: t.skillLevel.level, title: t.skillLevel.title, tipId: null, at: t.createdAt })),
    ...verified.map((v) => ({
      type: "verified" as const,
      userId: v.userId,
      level: v.targetLevel,
      title: levels.titleOf(squad.skillId, v.targetLevel),
      tipId: null,
      at: v.decidedAt!,
    })),
    ...tips.map((t) => ({ type: "tip" as const, userId: t.authorId, level: t.skillLevel?.level ?? null, title: t.title, tipId: t.id, at: t.createdAt })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, rules.activity_limit)
    .map(({ userId, ...rest }) => ({ ...rest, user: summaryOf.get(userId)! }));

  return {
    id: squad.id,
    name: squad.name,
    skill: squad.skill,
    role: me.role === "owner" ? "owner" : "member",
    inviteCode: squad.inviteCode,
    maxMembers: squad.maxMembers,
    createdAt: squad.createdAt,
    members,
    weeklyGoal: squadWeeklyGoal({ weekStart: ymd(week), practicedFlags: members.map((m) => m.practicedThisWeek), minMembers: rules.min_members }),
    activity,
  };
}

// ---------------------------------------------------------------------------
// Cổ vũ / nhắc nhẹ
// ---------------------------------------------------------------------------

/** Câu đẩy chung chung có chủ ý: màn hình khóa không lộ tên ai, tổ nào. */
export function squadPushMessage(kind: SquadCheerKind | "week_done", squadId: string): PushMessage {
  const url = `/squads/${squadId}?src=push`;
  const tag = `squad_${kind}:${squadId}`;
  if (kind === "nudge") return { title: "Tổ đội rủ bạn luyện", body: "Đồng đội đang chờ bạn cho mục tiêu tuần này. Một buổi ngắn là đủ.", url, tag };
  if (kind === "cheer") return { title: "Bạn vừa được cổ vũ", body: "Một đồng đội trong tổ vừa cổ vũ bạn.", url, tag };
  return { title: "Cả tổ đã luyện tuần này", body: "Mục tiêu tuần chung của tổ đã xong. Vào xem nhé.", url, tag };
}

/**
 * squad.cheer — cổ vũ hoặc nhắc nhẹ MỘT đồng đội. Trần mỗi ngày (giờ Việt Nam) cho mỗi cặp người gửi → người nhận:
 * `nudge_per_member_per_day` lần nhắc, `cheer_per_member_per_day` lần cổ vũ → TOO_MANY_REQUESTS (SQUAD_CHEER_LIMIT).
 * Nhắc người đã luyện tuần này → PRECONDITION_FAILED (SQUAD_ALREADY_PRACTICED). Người nhận có MỘT thông báo gộp
 * (`squad_cheer` / `squad_nudge`, ref = tổ) và một lần đẩy qua hộp thư đi web push.
 */
export async function sendSquadCheer(
  db: Db,
  p: { userId: string; squadId: string; toUserId: string; kind: SquadCheerKind; now?: Date },
): Promise<{ ok: true; kind: SquadCheerKind; remainingToday: number }> {
  const now = p.now ?? new Date();
  if (p.toUserId === p.userId) throw new DomainError("BAD_REQUEST", "Không tự cổ vũ chính mình được.");
  return withTx(db, async (tx) => {
    await assertFeature(tx, "groups");
    await myMembership(tx, p.squadId, p.userId);
    const target = await tx.squadMember.findFirst({ where: { squadId: p.squadId, userId: p.toUserId, ...ACTIVE_MEMBER }, select: { userId: true } });
    if (!target) throw new DomainError("NOT_FOUND", "Người này không ở trong tổ.");
    if ((await activeSanctionKinds(tx, p.userId, now)).has("suspension")) throw new DomainError("FORBIDDEN", "Tài khoản đang bị tạm ngưng.");
    const rules = await getSquadRules(tx);
    const limit = p.kind === "nudge" ? rules.nudge_per_member_per_day : rules.cheer_per_member_per_day;
    await lockUser(tx, p.userId);
    const day = vnDayStart(now);
    const used = await tx.squadCheer.count({ where: { fromUser: p.userId, toUser: p.toUserId, kind: p.kind, createdAt: { gte: day } } });
    if (used >= limit) {
      throw new DomainError(
        "TOO_MANY_REQUESTS",
        p.kind === "nudge" ? "Hôm nay bạn đã nhắc người này rồi. Mai nhắc tiếp nhé." : "Hôm nay bạn đã cổ vũ người này đủ rồi.",
        "SQUAD_CHEER_LIMIT",
      );
    }
    if (p.kind === "nudge" && (await practicedThisWeek(tx, [p.toUserId], isoWeekStartVn(now))).has(p.toUserId)) {
      throw new DomainError("PRECONDITION_FAILED", "Người này đã luyện tuần này rồi — gửi một lời cổ vũ nhé.", "SQUAD_ALREADY_PRACTICED");
    }
    await tx.squadCheer.create({ data: { squadId: p.squadId, fromUser: p.userId, toUser: p.toUserId, kind: p.kind, createdAt: now } });
    await notifyCoalesced(tx, { userId: p.toUserId, kind: p.kind === "nudge" ? "squad_nudge" : "squad_cheer", refType: "squad", refId: p.squadId, now });
    await recordEvent(tx, { name: "squad_cheer", userId: p.userId, props: { kind: p.kind }, now });
    // Mỗi người nhận tối đa một lần đẩy cho mỗi loại, mỗi tổ, mỗi ngày — dù được nhiều đồng đội cổ vũ.
    await enqueuePush(tx, p.toUserId, squadPushMessage(p.kind, p.squadId), {
      dedupeKey: `squad:${p.kind}:${p.squadId}:${p.toUserId}:${ymd(new Date(day.getTime() + VN_OFFSET_MS))}`,
      kind: `squad_${p.kind}`,
      now,
    });
    return { ok: true as const, kind: p.kind, remainingToday: limit - used - 1 };
  });
}

// ---------------------------------------------------------------------------
// Cron: cả tổ đã luyện tuần này
// ---------------------------------------------------------------------------

/**
 * Tổ đang hoạt động, đủ `min_members` người, MỌI thành viên đã có `weekly_activity` của tuần này và chưa được đánh dấu
 * tuần này. Dùng chung cho câu hỏi "có việc không?" của cron và cho chính tác vụ.
 */
function squadsDoneSql(weekStr: string, minMembers: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT s.id FROM squads s
    WHERE s.archived_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM squad_weeks w WHERE w.squad_id = s.id AND w.iso_week_start = ${weekStr}::date)
      AND (
        SELECT count(*) FROM squad_members m JOIN users u ON u.id = m.user_id
        WHERE m.squad_id = s.id AND m.left_at IS NULL AND u.deleted_at IS NULL AND u.status <> 'banned'
      ) >= ${minMembers}
      AND NOT EXISTS (
        SELECT 1 FROM squad_members m JOIN users u ON u.id = m.user_id
        WHERE m.squad_id = s.id AND m.left_at IS NULL AND u.deleted_at IS NULL AND u.status <> 'banned'
          AND NOT EXISTS (SELECT 1 FROM weekly_activity wa WHERE wa.user_id = m.user_id AND wa.iso_week_start = ${weekStr}::date)
      )`;
}

/** Mảnh SQL boolean cho getCronDue: cờ groups bật VÀ còn tổ vừa xong mục tiêu tuần chưa được báo. */
export function squadWeekDueSql(now: Date): Prisma.Sql {
  const weekStr = ymd(isoWeekStartVn(now));
  const min = Prisma.sql`COALESCE((SELECT (value->>'min_members')::int FROM app_config WHERE key = 'squad_rules'), 2)`;
  return Prisma.sql`(
    COALESCE((SELECT (value->>'groups')::boolean FROM app_config WHERE key = 'features'), false)
    AND EXISTS (${squadsDoneSql(weekStr, min)})
  )`;
}

/**
 * Tác vụ `squadWeekDone`: mỗi tổ vừa đủ "cả tổ đã luyện tuần này" → MỘT thông báo `squad_week_done` cho mỗi thành viên
 * (ref = tổ) + sự kiện analytics. Dấu `squad_weeks` ghi trong cùng transaction nên chạy lại không báo trùng; người vào
 * tổ sau khi tổ đã xong tuần không làm tổ được báo lần nữa.
 */
export async function completeSquadWeeks(db: Db, p: { now?: Date; limit?: number } = {}): Promise<{ enabled: boolean; squads: number; notified: number }> {
  const now = p.now ?? new Date();
  if (!(await isFeatureOn(db, "groups"))) return { enabled: false, squads: 0, notified: 0 };
  const rules = await getSquadRules(db);
  const week = isoWeekStartVn(now);
  const weekStr = ymd(week);
  const rows = await db.$queryRaw<{ id: string }[]>(
    Prisma.sql`${squadsDoneSql(weekStr, Prisma.sql`${Math.max(1, rules.min_members)}`)} ORDER BY s.created_at LIMIT ${p.limit ?? 200}`,
  );
  let squads = 0;
  let notified = 0;
  for (const { id } of rows) {
    const n = await withTx(db, async (tx) => {
      const mark = await tx.squadWeek.createMany({ data: [{ squadId: id, isoWeekStart: week, completedAt: now }], skipDuplicates: true });
      if (mark.count === 0) return null;
      const members = await tx.squadMember.findMany({ where: { squadId: id, ...ACTIVE_MEMBER }, select: { userId: true } });
      await tx.notification.createMany({
        data: members.map((m) => ({ userId: m.userId, kind: "squad_week_done", refType: "squad", refId: id, createdAt: now })),
      });
      for (const m of members) {
        await recordEvent(tx, { name: "squad_week_done", userId: m.userId, props: { week: weekStr, members: members.length }, now });
      }
      return members.length;
    });
    if (n !== null) {
      squads += 1;
      notified += n;
    }
  }
  return { enabled: true, squads, notified };
}
