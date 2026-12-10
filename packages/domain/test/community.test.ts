/**
 * Giai đoạn 2 — mật độ cộng đồng: người đang học (D83), thành viên sáng lập (D84), phản hồi "cổ vũ + xác nhận" (D85),
 * quy tắc tại chỗ đăng (D86), dọn video (D88), đồng bộ 100 mốc của khách.
 */
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ackRules,
  checkMilestone,
  clearLearnerStatsCache,
  follow,
  getCommunityRules,
  getCronDue,
  getHomeFeed,
  getLearnerStats,
  getProfile,
  getProofStatus,
  getReviewFeedbackPresets,
  getReviewTask,
  getSkillDetail,
  listComments,
  listLearners,
  listProofMediaToClean,
  markProofMediaDeleted,
  commentOnPost,
  setFounding,
  submitProof,
  submitReview,
  syncGuestMilestones,
  updatePrivacy,
} from "../src";
import { closeTestDb, fx, getTestDb, resetDb, setConfig, type FxSkill } from "../src/testing";
import { hash, NOW, proofThroughLoop, rng } from "./helpers";

const db = getTestDb();
const DAY = 86_400_000;
let catId: string;

beforeAll(async () => {
  await resetDb(db);
  catId = (await fx.category(db)).id;
});
beforeEach(() => clearLearnerStatsCache());
afterAll(async () => {
  await closeTestDb();
});

/** Người đang theo kỹ năng, hoạt động lúc `at` (theo dõi + user_skills cùng mốc thời gian). */
async function learner(skill: FxSkill, at: Date, o: Parameters<typeof fx.user>[1] = {}) {
  const u = await fx.user(db, o);
  await db.userSkill.create({ data: { userId: u.id, skillId: skill.id, updatedAt: at } });
  await db.skillFollow.create({ data: { userId: u.id, skillId: skill.id, createdAt: at } });
  return u;
}

describe("skill.learners — ai được liệt kê", () => {
  it("loại người dưới 16, đã tắt hiển thị, bị xóa / hạn chế / khóa / xử phạt; người chưa khai tuổi chỉ hiện khi có hoạt động công khai", async () => {
    const skill = await fx.skill(db, { categoryId: catId });
    const t = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
    const adult = await learner(skill, t(1));
    const teen = await learner(skill, t(2), { ageBand: "16_17" });
    const u16 = await learner(skill, t(3), { ageBand: "u16" });
    const optOut = await learner(skill, t(4));
    await updatePrivacy(db, { userId: optOut.id, showInLearners: false });
    const deleted = await learner(skill, t(5));
    await db.user.update({ where: { id: deleted.id }, data: { deletedAt: NOW } });
    const banned = await learner(skill, t(6), { status: "banned" });
    const restricted = await learner(skill, t(7), { status: "restricted" });
    const suspended = await learner(skill, t(8));
    await db.sanction.create({ data: { userId: suspended.id, kind: "suspension", reason: "test", startsAt: t(10), endsAt: null } });
    const pastSanction = await learner(skill, t(9));
    await db.sanction.create({ data: { userId: pastSanction.id, kind: "post_ban", reason: "test", startsAt: t(100), endsAt: t(50) } });
    const warned = await learner(skill, t(10));
    await db.sanction.create({ data: { userId: warned.id, kind: "warning", reason: "test", startsAt: t(20) } });
    const nullQuiet = await learner(skill, t(11), { ageBand: null });
    const nullVerified = await learner(skill, t(12), { ageBand: null });
    await fx.setUserSkillLevel(db, nullVerified.id, skill.id, 1);
    const nullPoster = await learner(skill, t(13), { ageBand: null });
    await fx.post(db, { authorId: nullPoster.id, skillId: skill.id, createdAt: t(13) });
    // Người không theo kỹ năng này không bao giờ xuất hiện.
    await fx.user(db);

    const page = await listLearners(db, { skillSlug: skill.slug, now: NOW });
    const handles = page.items.map((i) => i.handle);
    expect(handles).toEqual([adult, teen, pastSanction, warned, nullVerified, nullPoster].map((u) => u.handle));
    for (const hidden of [u16, optOut, deleted, banned, restricted, suspended, nullQuiet]) expect(handles).not.toContain(hidden.handle);
    expect(page.total).toBe(6);
    expect(page.nextCursor).toBeNull();
    // Không lộ id / email.
    expect(Object.keys(page.items[0]!).sort()).toEqual(
      ["avatarUrl", "companion", "displayName", "followedByMe", "handle", "isFounding", "isMe", "selfLevel", "selfLevelTitle", "verifiedCount"].sort(),
    );

    // Số đếm + ảnh xem trước trên skill.detail dùng CÙNG điều kiện.
    const detail = await getSkillDetail(db, { slug: skill.slug });
    expect(detail.learnerCount).toBe(6);
    expect(detail.learnerPreview.map((p) => p.handle)).toEqual([adult, teen, pastSanction, warned, nullVerified].map((u) => u.handle));

    // Bật lại hiển thị → xuất hiện trở lại (cache số liệu được xóa khi đổi quyền riêng tư).
    await updatePrivacy(db, { userId: optOut.id, showInLearners: true });
    expect((await getSkillDetail(db, { slug: skill.slug })).learnerCount).toBe(7);
  });

  it("xếp theo hoạt động gần nhất, phân trang bằng con trỏ, selfLevel / verifiedCount / isFounding / followedByMe đúng", async () => {
    const skill = await fx.skill(db, { categoryId: catId, maxLevel: 3 });
    const t = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
    const old = await learner(skill, t(50));
    const mid = await learner(skill, t(30));
    const recent = await learner(skill, t(10));
    const founder = await learner(skill, t(40));
    const editor = await fx.user(db, { isEditor: true });
    await setFounding(db, { editorId: editor.id, handle: founder.handle, value: true });
    // `old` vừa tự đánh dấu mốc 1 và 2 → lên đầu danh sách, selfLevel = 2 nhưng chưa có mốc nào được xác thực.
    await checkMilestone(db, { userId: old.id, skillLevelId: skill.levels.get(1)!.levelId, now: t(2) });
    await checkMilestone(db, { userId: old.id, skillLevelId: skill.levels.get(2)!.levelId, now: t(1) });
    // `mid` đã được xác thực mốc 1 (fixture) và đăng một bài gắn kỹ năng lúc t(5).
    await fx.setUserSkillLevel(db, mid.id, skill.id, 1);
    await fx.post(db, { authorId: mid.id, skillId: skill.id, createdAt: t(5) });
    // Bằng chứng đang chờ duyệt KHÔNG được tính là hoạt động (không làm lộ người nộp).
    await fx.proof(db, { userId: founder.id, skill, targetLevel: 1, status: "in_review", createdAt: t(0.5) });

    const viewer = await fx.user(db);
    await fx.follow(db, viewer.id, mid.id);

    const p1 = await listLearners(db, { skillSlug: skill.slug, viewerId: viewer.id, limit: 2, now: NOW });
    expect(p1.items.map((i) => i.handle)).toEqual([old.handle, mid.handle]);
    expect(p1.total).toBe(4);
    expect(p1.items[0]).toMatchObject({ selfLevel: 2, selfLevelTitle: "Cấp 2", verifiedCount: 0, followedByMe: false, isFounding: false, isMe: false });
    expect(p1.items[1]).toMatchObject({ selfLevel: 1, verifiedCount: 1, followedByMe: true });
    expect(p1.nextCursor).toBeTruthy();
    const p2 = await listLearners(db, { skillSlug: skill.slug, viewerId: viewer.id, limit: 2, cursor: p1.nextCursor, now: NOW });
    expect(p2.items.map((i) => i.handle)).toEqual([recent.handle, founder.handle]);
    expect(p2.items[1]).toMatchObject({ isFounding: true, selfLevel: 0, selfLevelTitle: null });
    expect(p2.nextCursor).toBeNull();

    // Khách: followedByMe luôn false. Chính mình: isMe.
    const guest = await listLearners(db, { skillSlug: skill.slug, now: NOW });
    expect(guest.items.every((i) => !i.followedByMe && !i.isMe)).toBe(true);
    const self = await listLearners(db, { skillSlug: skill.slug, viewerId: mid.id, now: NOW });
    expect(self.items.find((i) => i.handle === mid.handle)).toMatchObject({ isMe: true, followedByMe: false });

    await expect(listLearners(db, { skillSlug: skill.slug, cursor: "rác" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(listLearners(db, { skillSlug: "khong-co" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("số người ở từng mốc: mốc kế tiếp của họ; người xong mốc cuối không tính; cache 60 giây được xóa khi tự đánh dấu", async () => {
    const skill = await fx.skill(db, { categoryId: catId, maxLevel: 2 });
    const a = await learner(skill, NOW);
    const b = await learner(skill, NOW);
    const done = await learner(skill, NOW);
    await fx.setUserSkillLevel(db, done.id, skill.id, 2);
    await learner(skill, NOW, { ageBand: "u16" });

    let stats = await getLearnerStats(db, { skillId: skill.id });
    expect(stats.learnerCount).toBe(3);
    expect([...stats.atLevel.entries()].sort()).toEqual([[1, 2]]);

    // Ghi thẳng DB (không qua domain) → cache còn giữ số cũ; cacheMs: 0 đọc trực tiếp.
    await db.milestoneCheck.create({ data: { userId: a.id, skillLevelId: skill.levels.get(1)!.levelId } });
    expect((await getLearnerStats(db, { skillId: skill.id })).atLevel.get(2)).toBeUndefined();
    expect((await getLearnerStats(db, { skillId: skill.id, cacheMs: 0 })).atLevel.get(2)).toBe(1);

    // Qua domain: tự đánh dấu xóa cache của kỹ năng đó.
    await checkMilestone(db, { userId: b.id, skillLevelId: skill.levels.get(1)!.levelId });
    stats = await getLearnerStats(db, { skillId: skill.id });
    expect([...stats.atLevel.entries()].sort()).toEqual([[2, 2]]);
    const detail = await getSkillDetail(db, { slug: skill.slug });
    expect(detail.levels.map((l) => l.learnersHere)).toEqual([0, 2]);
  });

  it("theo dõi từ danh sách: không theo dõi được người dưới 16 tuổi (như hồ sơ: NOT_FOUND)", async () => {
    const me = await fx.user(db);
    const kid = await fx.user(db, { ageBand: "u16" });
    const adult = await fx.user(db);
    await expect(follow(db, { followerId: me.id, followeeId: kid.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await follow(db, { followerId: me.id, followeeId: adult.id })).toMatchObject({ following: true, followerCount: 1 });
  });
});

describe("thành viên sáng lập (D84)", () => {
  it("chỉ biên tập viên gắn được; cờ xuất hiện ở hồ sơ, feed, bình luận", async () => {
    const editor = await fx.user(db, { isEditor: true });
    const member = await fx.user(db);
    const other = await fx.user(db);
    const skill = await fx.skill(db, { categoryId: catId });

    await expect(setFounding(db, { editorId: other.id, userId: member.id, value: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(setFounding(db, { editorId: editor.id, handle: "khong_ton_tai", value: true })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setFounding(db, { editorId: editor.id, value: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await setFounding(db, { editorId: editor.id, userId: member.id, value: true })).toEqual({
      userId: member.id,
      handle: member.handle,
      isFounding: true,
    });

    expect((await getProfile(db, { handle: member.handle })).isFounding).toBe(true);
    expect((await getProfile(db, { handle: other.handle })).isFounding).toBe(false);

    const post = await fx.post(db, { authorId: member.id, skillId: skill.id });
    await commentOnPost(db, { userId: member.id, postId: post.id, body: "Chào cả nhà" });
    await commentOnPost(db, { userId: other.id, postId: post.id, body: "Hay quá" });
    const feed = await getHomeFeed(db, { userId: member.id });
    expect(feed.items.find((i) => i.id === post.id)?.author).toMatchObject({ handle: member.handle, isFounding: true });
    const comments = await listComments(db, { postId: post.id });
    expect(comments.items.map((c) => c.author.isFounding)).toEqual([true, false]);

    await setFounding(db, { editorId: editor.id, handle: member.handle, value: false });
    expect((await getProfile(db, { handle: member.handle })).isFounding).toBe(false);
  });

  it("hồ sơ: showInLearners / rulesAckAt chỉ chính chủ thấy", async () => {
    const me = await fx.user(db);
    const mine = await getProfile(db, { userId: me.id, viewerId: me.id });
    expect(mine).toMatchObject({ showInLearners: true, rulesAckAt: null });
    const first = await ackRules(db, { userId: me.id, now: NOW });
    expect(first.rulesAckAt).toEqual(NOW);
    // Idempotent: giữ mốc thời gian lần đầu.
    expect((await ackRules(db, { userId: me.id, now: new Date(NOW.getTime() + DAY) })).rulesAckAt).toEqual(NOW);
    expect((await getProfile(db, { userId: me.id, viewerId: me.id })).rulesAckAt).toEqual(NOW);
    const asGuest = await getProfile(db, { handle: me.handle });
    expect(asGuest).toMatchObject({ showInLearners: null, rulesAckAt: null });
  });
});

describe('duyệt kiểu "cổ vũ + xác nhận" (D85)', () => {
  async function setup() {
    const skill = await fx.skill(db, { categoryId: catId });
    const submitter = await fx.user(db);
    const reviewers = [];
    for (let i = 0; i < 3; i++) {
      const r = await fx.user(db, { reputation: 60 + i });
      await fx.setUserSkillLevel(db, r.id, skill.id, 5);
      reviewers.push(r);
    }
    const submit = () =>
      submitProof(db, {
        userId: submitter.id,
        skillId: skill.id,
        targetLevel: 1,
        mediaUrl: `proofs/${randomBytes(4).toString("hex")}.mp4`,
        mediaHash: hash(),
        now: NOW,
        rng,
      });
    const { proofId } = await submit();
    const assignments = await db.reviewAssignment.findMany({ where: { proofId }, orderBy: { reviewerId: "asc" } });
    const marks = async (a: (typeof assignments)[number], pass: boolean) =>
      (await getReviewTask(db, { assignmentId: a.id, reviewerId: a.reviewerId, now: NOW })).criteria.map((c, j) => ({
        criterionId: c.id,
        met: pass || j > 0,
      }));
    return { skill, submitter, proofId, assignments, marks, submit };
  }

  it("phiếu chưa đạt phải có mẹo hoặc nhận xét (FEEDBACK_REQUIRED); phiếu đạt kèm được lời khen; quá 200 ký tự bị từ chối", async () => {
    const { proofId, submitter, assignments, marks } = await setup();
    const [a1, a2] = assignments as [(typeof assignments)[number], (typeof assignments)[number]];
    const base = { assignmentId: a1.id, reviewerId: a1.reviewerId, now: NOW, rng };

    await expect(submitReview(db, { ...base, verdict: "fail", marks: await marks(a1, false) })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      reason: "FEEDBACK_REQUIRED",
    });
    // Chỉ có lời khen thì chưa đủ; toàn khoảng trắng cũng không tính.
    await expect(
      submitReview(db, { ...base, verdict: "fail", marks: await marks(a1, false), praise: "Tay rất chắc", tip: "   " }),
    ).rejects.toMatchObject({ reason: "FEEDBACK_REQUIRED" });
    await expect(
      submitReview(db, { ...base, verdict: "fail", marks: await marks(a1, false), tip: "x".repeat(201) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    // Phiếu bị từ chối không để lại gì.
    expect(await db.review.count({ where: { proofId } })).toBe(0);

    await submitReview(db, { ...base, verdict: "fail", marks: await marks(a1, false), praise: " Tay rất chắc ", tip: "Quay gần hơn một chút" });
    // Phản hồi chỉ hiện với người nộp SAU khi chốt.
    expect((await getProofStatus(db, { proofId, userId: submitter.id, now: NOW })).feedback).toBeNull();
    // Nhận xét tự do cũng đủ cho phiếu chưa đạt.
    const res = await submitReview(db, {
      assignmentId: a2.id,
      reviewerId: a2.reviewerId,
      verdict: "fail",
      marks: await marks(a2, false),
      comment: "Chưa thấy rõ nút thắt",
      now: NOW,
      rng,
    });
    expect(res.finalize.outcome).toBe("failed");
    expect(res.xpAwarded).toBe(25);

    const status = await getProofStatus(db, { proofId, userId: submitter.id, now: NOW });
    expect(status.status).toBe("failed");
    expect(status.requiredAgree).toBe(2);
    expect(status.required).toBe(2);
    expect(status.mediaDeleted).toBe(false);
    expect(status.feedback).toHaveLength(2);
    expect(status.feedback).toEqual(
      expect.arrayContaining([
        { verdict: "fail", praise: "Tay rất chắc", tip: "Quay gần hơn một chút", comment: null },
        { verdict: "fail", praise: null, tip: null, comment: "Chưa thấy rõ nút thắt" },
      ]),
    );
    // Ẩn danh người duyệt: không có id / handle nào trong phản hồi.
    expect(JSON.stringify(status.feedback)).not.toMatch(/reviewer|handle|[0-9a-f]{8}-[0-9a-f]{4}/);

    // Người duyệt xem lại phiếu của mình thấy đủ các ô.
    const mine = await getReviewTask(db, { assignmentId: a1.id, reviewerId: a1.reviewerId, now: NOW });
    expect(mine.myReview).toMatchObject({ verdict: "fail", praise: "Tay rất chắc", tip: "Quay gần hơn một chút", comment: null });
  });

  it("phiếu đạt: praise tùy chọn, hiện cho người nộp; requiredAgree trên skill.detail = min(required_agree, minReviewers)", async () => {
    const { proofId, submitter, assignments, marks, skill } = await setup();
    for (const [i, a] of assignments.slice(0, 2).entries()) {
      await submitReview(db, {
        assignmentId: a.id,
        reviewerId: a.reviewerId,
        verdict: "pass",
        marks: await marks(a, true),
        praise: i === 0 ? "Quay rõ, dễ xem" : undefined,
        now: NOW,
        rng,
      });
    }
    const status = await getProofStatus(db, { proofId, userId: submitter.id, now: NOW });
    expect(status.status).toBe("passed");
    expect(status.feedback).toEqual([{ verdict: "pass", praise: "Quay rõ, dễ xem", tip: null, comment: null }]);

    expect((await getSkillDetail(db, { slug: skill.slug })).levels.every((l) => l.requiredAgree === 2)).toBe(true);
    const single = await fx.skill(db, { categoryId: catId, minReviewers: 1 });
    expect((await getSkillDetail(db, { slug: single.slug })).levels.every((l) => l.requiredAgree === 1)).toBe(true);
  });

  it("nộp lại sau khi chưa đạt → sự kiện resubmit_after_fail (lần nộp đầu thì không)", async () => {
    const { submitter, skill } = await proofThroughLoop(db, { categoryId: catId, verdicts: ["fail", "fail"] });
    const count = () => db.event.count({ where: { name: "resubmit_after_fail", userId: submitter.id } });
    expect(await count()).toBe(0);
    await submitProof(db, {
      userId: submitter.id,
      skillId: skill.id,
      targetLevel: 1,
      mediaUrl: `proofs/${randomBytes(4).toString("hex")}.mp4`,
      mediaHash: hash(),
      now: new Date(NOW.getTime() + DAY),
      rng,
    });
    expect(await count()).toBe(1);
    const ev = await db.event.findFirstOrThrow({ where: { name: "resubmit_after_fail", userId: submitter.id } });
    expect(ev.props).toMatchObject({ targetLevel: 1, failedBefore: 1 });
    expect(ev.anonId).toBe("server");
  });

  it("gợi ý phản hồi và quy tắc đọc từ app_config (đã seed trong migration 0015)", async () => {
    const presets = await getReviewFeedbackPresets(db);
    expect(presets.praise).toContain("Tay rất chắc");
    expect(presets.tip).toContain("Quay gần hơn một chút");
    for (const s of [...presets.praise, ...presets.tip]) expect(s.length).toBeLessThanOrEqual(200);

    for (const context of ["comment", "video", "review", "tip", "message"] as const) {
      const r = await getCommunityRules(db, { context });
      expect(r.context).toBe(context);
      expect(r.rules.length).toBeGreaterThanOrEqual(3);
      expect(r.rules.length).toBeLessThanOrEqual(5);
      expect(r.ackAt).toBeNull();
    }
    expect((await getCommunityRules(db, { context: "video" })).rules).toContain("Quay liên tục, thấy rõ bạn đang làm");

    // Đổi cấu hình là đổi nội dung — không hard-code; mục rác bị lọc, tối đa 5 dòng.
    const before = await db.appConfig.findUniqueOrThrow({ where: { key: "community_rules" } });
    try {
      await setConfig(db, "community_rules", { comment: ["Một", " ", 7, "Hai", "Ba", "Bốn", "Năm", "Sáu"] });
      expect((await getCommunityRules(db, { context: "comment" })).rules).toEqual(["Một", "Hai", "Ba", "Bốn", "Năm"]);
      expect((await getCommunityRules(db, { context: "video" })).rules).toEqual([]);
    } finally {
      await setConfig(db, "community_rules", before.value);
    }

    const me = await fx.user(db);
    await ackRules(db, { userId: me.id, now: NOW });
    expect((await getCommunityRules(db, { context: "comment", viewerId: me.id })).ackAt).toEqual(NOW);
  });
});

describe("dọn video bằng chứng cũ (D88)", () => {
  it("chỉ chọn bằng chứng hết hạn / chưa đạt / bị gỡ quá retain_days, bỏ qua kháng nghị đang mở; đánh dấu idempotent", async () => {
    await db.proof.updateMany({ data: { mediaDeletedAt: NOW } }); // bỏ qua dữ liệu của các test trước
    const skill = await fx.skill(db, { categoryId: catId });
    const u = await fx.user(db);
    const old = new Date(NOW.getTime() - 31 * DAY);
    const fresh = new Date(NOW.getTime() - 29 * DAY);
    const mk = async (status: "expired" | "failed" | "removed" | "passed" | "in_review", decidedAt: Date | null) => {
      const p = await fx.proof(db, { userId: u.id, skill, targetLevel: 1, status });
      await db.proof.update({ where: { id: p.id }, data: { decidedAt } });
      return p;
    };
    const expired = await mk("expired", old);
    const failed = await mk("failed", old);
    const removed = await mk("removed", old);
    const passed = await mk("passed", old);
    const inReview = await mk("in_review", null);
    const failedFresh = await mk("failed", fresh);
    const appealed = await mk("failed", old);
    await db.appeal.create({ data: { proofId: appealed.id, userId: u.id, reason: "Xin xem lại giúp mình", status: "open" } });

    expect((await getCronDue(db, { now: NOW })).cleanupProofMedia).toBe(true);
    const list = await listProofMediaToClean(db, { now: NOW });
    expect(list.map((x) => x.proofId).sort()).toEqual([expired.id, failed.id, removed.id].sort());
    expect(list.find((x) => x.proofId === failed.id)?.mediaKey).toBe(failed.mediaUrl);
    for (const keep of [passed, inReview, failedFresh, appealed]) expect(list.map((x) => x.proofId)).not.toContain(keep.id);
    expect(await listProofMediaToClean(db, { now: NOW, limit: 2 })).toHaveLength(2);

    // Bằng chứng đã đạt không bao giờ bị đánh dấu, kể cả khi bị truyền nhầm.
    expect(await markProofMediaDeleted(db, { proofIds: [...list.map((x) => x.proofId), passed.id], now: NOW })).toEqual({ marked: 3 });
    expect(await markProofMediaDeleted(db, { proofIds: list.map((x) => x.proofId), now: NOW })).toEqual({ marked: 0 });
    expect(await listProofMediaToClean(db, { now: NOW })).toEqual([]);
    expect((await getCronDue(db, { now: NOW })).cleanupProofMedia).toBe(false);
    // Hàng DB còn nguyên.
    const row = await db.proof.findUniqueOrThrow({ where: { id: failed.id } });
    expect(row).toMatchObject({ status: "failed", mediaUrl: failed.mediaUrl, mediaDeletedAt: NOW });
    expect((await getProofStatus(db, { proofId: failed.id, userId: u.id, now: NOW })).mediaDeleted).toBe(true);
    expect((await db.proof.findUniqueOrThrow({ where: { id: passed.id } })).mediaDeletedAt).toBeNull();
  });
});

describe("milestone.syncGuest — 100 mốc, chia lô ở server", () => {
  it("áp 100 mốc trong một lần gọi, bỏ qua mốc sai thứ tự / không tồn tại, chạy lại không đổi gì", async () => {
    const skills: FxSkill[] = [];
    for (let i = 0; i < 20; i++) skills.push(await fx.skill(db, { categoryId: catId, maxLevel: 5 }));
    const ids = skills.flatMap((s) => [...s.levels.values()].map((l) => l.levelId));
    expect(ids).toHaveLength(100);
    const u = await fx.user(db);
    // Đảo thứ tự gửi lên: server tự sắp theo kỹ năng + cấp.
    expect(await syncGuestMilestones(db, { userId: u.id, skillLevelIds: [...ids].reverse() })).toEqual({ applied: 100 });
    expect(await db.milestoneCheck.count({ where: { userId: u.id } })).toBe(100);
    expect(await db.skillFollow.count({ where: { userId: u.id } })).toBe(20);
    expect(await syncGuestMilestones(db, { userId: u.id, skillLevelIds: ids })).toEqual({ applied: 0 });

    // Mốc 3 khi chưa có mốc 2 bị bỏ qua, không làm hỏng các mốc khác cùng lô.
    const v = await fx.user(db);
    const s0 = skills[0]!;
    const s1 = skills[1]!;
    const r = await syncGuestMilestones(db, {
      userId: v.id,
      skillLevelIds: [s0.levels.get(1)!.levelId, s0.levels.get(3)!.levelId, "00000000-0000-4000-8000-000000000000", s1.levels.get(1)!.levelId],
    });
    expect(r).toEqual({ applied: 2 });
  });
});
