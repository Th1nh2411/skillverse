import { describe, expect, it } from "vitest";
import {
  ANALYTICS_EVENTS,
  COMPANION_ACCESSORIES,
  COMPANION_ACCESSORY_NAMES,
  COMPANION_MOODS,
  COMPANION_NAME_MAX,
  COMPANION_SPECIES,
  COMPANION_SPECIES_NAMES,
  analyticsTrackInput,
  companionChooseInput,
  companionName,
  companionRenameInput,
  profilePatchesInput,
} from "../src";

describe("bạn đồng hành (D101)", () => {
  it("6 loài, mỗi loài có tên hiển thị; phụ kiện cũng vậy; không có tâm trạng tiêu cực", () => {
    expect(COMPANION_SPECIES).toEqual(["tac_ke", "cu_meo", "soc", "rua", "chon", "ech"]);
    for (const s of COMPANION_SPECIES) expect(COMPANION_SPECIES_NAMES[s].length).toBeGreaterThan(0);
    for (const a of COMPANION_ACCESSORIES) expect(COMPANION_ACCESSORY_NAMES[a].length).toBeGreaterThan(0);
    expect(COMPANION_MOODS).toEqual(["celebrating", "resting", "idle"]);
    expect(COMPANION_MOODS.join(" ")).not.toMatch(/sad|hungry|sick|dead|angry|lonely/);
  });

  it("tên: gọn khoảng trắng, giữ dấu tiếng Việt, 1–20 ký tự", () => {
    expect(companionName.parse("  Lửa   Nhỏ ")).toBe("Lửa Nhỏ");
    expect(companionName.parse("Mắt Tròn")).toBe("Mắt Tròn");
    expect(companionName.parse("Bé-Na 2")).toBe("Bé-Na 2");
    // Dạng tổ hợp (NFD) của "Lửa" vẫn được nhận và đếm theo ký tự đã chuẩn hóa.
    expect(companionName.parse("Lửa".normalize("NFD"))).toBe("Lửa");
    expect(companionName.safeParse("ế".repeat(COMPANION_NAME_MAX)).success).toBe(true);
    expect(companionName.safeParse("ế".repeat(COMPANION_NAME_MAX + 1)).success).toBe(false);
    expect(companionName.safeParse("   ").success).toBe(false);
  });

  it("tên: không liên kết, HTML, email, ký hiệu", () => {
    for (const bad of ["http://a.vn", "https://a.vn/x", "www.a.vn", "a.vn", "<b>Na</b>", "<script>", "a@b.vn", "Na!", "Na/Nu", "---", "''"]) {
      expect(companionName.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("companion.choose / rename", () => {
    expect(companionChooseInput.parse({ species: "soc" })).toEqual({ species: "soc" });
    expect(companionChooseInput.parse({ species: "soc", name: " Hạt  Dẻ " })).toEqual({ species: "soc", name: "Hạt Dẻ" });
    expect(companionChooseInput.parse({ species: "soc", name: null }).name).toBeNull();
    expect(companionChooseInput.parse({ species: "soc", name: "" }).name).toBe("");
    expect(companionChooseInput.safeParse({ species: "rong" }).success).toBe(false);
    expect(companionChooseInput.safeParse({ species: "soc", name: "http://x.vn" }).success).toBe(false);
    expect(companionRenameInput.parse({ name: "Bông" })).toEqual({ name: "Bông" });
    expect(companionRenameInput.parse({ name: null })).toEqual({ name: null });
    expect(companionRenameInput.safeParse({}).success).toBe(false);
    expect(companionRenameInput.safeParse({ name: "<i>x</i>" }).success).toBe(false);
  });
});

describe("profile.patches input (D104)", () => {
  it("handle hợp lệ, limit 1–30 (mặc định 12)", () => {
    expect(profilePatchesInput.parse({ handle: "minhhoang" })).toEqual({ handle: "minhhoang", limit: 12 });
    expect(profilePatchesInput.safeParse({ handle: "minhhoang", limit: 31 }).success).toBe(false);
    expect(profilePatchesInput.safeParse({ handle: "Minh Hoàng" }).success).toBe(false);
    expect(profilePatchesInput.safeParse({ handle: "minhhoang", cursor: "x".repeat(301) }).success).toBe(false);
  });
});

describe("analytics (D106)", () => {
  it("companion_choose và character_view nằm trong danh sách cho phép", () => {
    expect(ANALYTICS_EVENTS).toContain("companion_choose");
    expect(ANALYTICS_EVENTS).toContain("character_view");
    expect(analyticsTrackInput.safeParse({ name: "character_view", anonId: "a".repeat(20) }).success).toBe(true);
  });
});
