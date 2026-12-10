import { describe, expect, it } from "vitest";
import {
  ANALYTICS_EVENTS,
  GUEST_SYNC_MAX,
  communityRulesInput,
  milestoneSyncGuestInput,
  setFoundingInput,
  skillLearnersInput,
  submitReviewInput,
  updatePrivacyInput,
} from "../src";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("review.submit — phản hồi có cấu trúc (D85)", () => {
  const fail = { assignmentId: id(1), verdict: "fail" as const, marks: [{ criterionId: id(2), met: false }] };
  const pass = { assignmentId: id(1), verdict: "pass" as const, marks: [{ criterionId: id(2), met: true }] };

  it("chưa đạt cần mẹo hoặc nhận xét; chỉ lời khen / khoảng trắng thì chưa đủ", () => {
    expect(submitReviewInput.safeParse(fail).success).toBe(false);
    expect(submitReviewInput.safeParse({ ...fail, praise: "Tay rất chắc" }).success).toBe(false);
    expect(submitReviewInput.safeParse({ ...fail, tip: "   " }).success).toBe(false);
    expect(submitReviewInput.safeParse({ ...fail, tip: " Quay gần hơn một chút " }).data?.tip).toBe("Quay gần hơn một chút");
    expect(submitReviewInput.safeParse({ ...fail, comment: "Chưa thấy rõ nút thắt" }).success).toBe(true);
    const r = submitReviewInput.safeParse(fail);
    expect(r.error?.issues[0]?.path).toEqual(["tip"]);
  });

  it("đạt: không bắt buộc gì; praise / tip tối đa 200 ký tự", () => {
    expect(submitReviewInput.safeParse(pass).success).toBe(true);
    expect(submitReviewInput.safeParse({ ...pass, praise: "x".repeat(200) }).success).toBe(true);
    expect(submitReviewInput.safeParse({ ...pass, praise: "x".repeat(201) }).success).toBe(false);
    expect(submitReviewInput.safeParse({ ...fail, tip: "x".repeat(201) }).success).toBe(false);
  });
});

describe("người đang học, thành viên sáng lập, quy tắc", () => {
  it("skill.learners: limit ≤ 30, mặc định 20", () => {
    expect(skillLearnersInput.parse({ skillSlug: "gap-giay" }).limit).toBe(20);
    expect(skillLearnersInput.safeParse({ skillSlug: "gap-giay", limit: 30 }).success).toBe(true);
    expect(skillLearnersInput.safeParse({ skillSlug: "gap-giay", limit: 31 }).success).toBe(false);
    expect(skillLearnersInput.safeParse({ skillSlug: "Gấp Giấy" }).success).toBe(false);
  });

  it("admin.setFounding: đúng một trong userId / handle", () => {
    expect(setFoundingInput.safeParse({ handle: "minhhoang", value: true }).success).toBe(true);
    expect(setFoundingInput.safeParse({ userId: id(3), value: false }).success).toBe(true);
    expect(setFoundingInput.safeParse({ value: true }).success).toBe(false);
    expect(setFoundingInput.safeParse({ handle: "minhhoang", userId: id(3), value: true }).success).toBe(false);
    expect(setFoundingInput.safeParse({ handle: "minhhoang" }).success).toBe(false);
  });

  it("community.rules: chỉ 5 ngữ cảnh; user.updatePrivacy cần boolean", () => {
    for (const context of ["comment", "video", "review", "tip", "message"]) {
      expect(communityRulesInput.safeParse({ context }).success).toBe(true);
    }
    expect(communityRulesInput.safeParse({ context: "profile" }).success).toBe(false);
    expect(updatePrivacyInput.safeParse({ showInLearners: false }).success).toBe(true);
    expect(updatePrivacyInput.safeParse({ showInLearners: "no" }).success).toBe(false);
  });

  it("milestone.syncGuest nhận tới 100 mốc; có sự kiện resubmit_after_fail", () => {
    expect(GUEST_SYNC_MAX).toBe(100);
    expect(milestoneSyncGuestInput.safeParse({ skillLevelIds: Array.from({ length: 100 }, (_, i) => id(i)) }).success).toBe(true);
    expect(milestoneSyncGuestInput.safeParse({ skillLevelIds: Array.from({ length: 101 }, (_, i) => id(i)) }).success).toBe(false);
    expect(ANALYTICS_EVENTS).toContain("resubmit_after_fail");
  });
});
