import { describe, expect, it } from "vitest";
import {
  ANALYTICS_EVENTS,
  SERVER_ONLY_EVENTS,
  maskPhone,
  normalizeVnPhone,
  phoneStartInput,
  phoneVerifyInput,
  setFeatureInput,
  squadCheerInput,
  squadCreateInput,
  squadJoinInput,
  squadName,
  analyticsTrackInput,
} from "../src";

const ID = "3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f";

describe("số điện thoại Việt Nam (D111)", () => {
  it("chuẩn hóa 0xxxxxxxxx / 84… / +84… về E.164, bỏ khoảng trắng và dấu phân cách", () => {
    for (const raw of ["0912345678", "0912 345 678", "0912.345.678", "(091) 234-5678", "84912345678", "+84912345678", "+84 912 345 678", " 0912345678 "]) {
      expect(normalizeVnPhone(raw)).toBe("+84912345678");
    }
    for (const head of ["3", "5", "7", "8", "9"]) expect(normalizeVnPhone(`0${head}12345678`)).toBe(`+84${head}12345678`);
  });

  it("từ chối số bàn, số nước ngoài, thiếu / thừa chữ số, chữ cái", () => {
    for (const raw of ["", "0212345678", "0412345678", "091234567", "09123456789", "+12025550100", "+8491234567", "+849123456789", "912345678", "09123abc78", "0084912345678", "+840912345678"]) {
      expect(normalizeVnPhone(raw)).toBeNull();
    }
  });

  it("maskPhone chỉ lộ 3 số cuối", () => {
    expect(maskPhone("+84912345678")).toBe("•••• ••• 678");
    expect(maskPhone("+84912345678")).not.toMatch(/912|345/);
  });

  it("phone.start chuẩn hóa ngay ở schema; phone.verify nhận đúng 6 chữ số", () => {
    expect(phoneStartInput.parse({ phone: "0912 345 678" })).toEqual({ phone: "+84912345678" });
    expect(phoneStartInput.safeParse({ phone: "+1 202 555 0100" }).success).toBe(false);
    expect(phoneStartInput.safeParse({ phone: "0".repeat(40) }).success).toBe(false);
    expect(phoneVerifyInput.parse({ code: " 123 456 " })).toEqual({ code: "123456" });
    for (const code of ["12345", "1234567", "12a456", ""]) expect(phoneVerifyInput.safeParse({ code }).success).toBe(false);
  });
});

describe("tổ đội (D109)", () => {
  it("tên tổ: gộp khoảng trắng, 1–30 ký tự, không nhận liên kết / HTML / email", () => {
    expect(squadName.parse("  Tổ   nút dây  ")).toBe("Tổ nút dây");
    expect(squadName.parse("Đội 3 & bạn bè!")).toBe("Đội 3 & bạn bè!");
    expect(squadName.safeParse("a".repeat(30)).success).toBe(true);
    for (const bad of ["", "   ", "a".repeat(31), "xem http://x.vn", "a@b.vn", "<b>Tổ</b>", "to/doi", "---"]) {
      expect(squadName.safeParse(bad).success).toBe(false);
    }
  });

  it("input: mã mời mờ, loại cổ vũ", () => {
    expect(squadCreateInput.safeParse({ skillId: ID, name: "Tổ nút dây" }).success).toBe(true);
    expect(squadCreateInput.safeParse({ skillId: "x", name: "Tổ nút dây" }).success).toBe(false);
    expect(squadJoinInput.safeParse({ inviteCode: "AbC_def-0123456789abcdef" }).success).toBe(true);
    for (const inviteCode of ["ngan", "co dau cach 0123456789", "a".repeat(65), "../../etc/passwd0000"]) {
      expect(squadJoinInput.safeParse({ inviteCode }).success).toBe(false);
    }
    expect(squadCheerInput.safeParse({ squadId: ID, toUserId: ID, kind: "nudge" }).success).toBe(true);
    expect(squadCheerInput.safeParse({ squadId: ID, toUserId: ID, kind: "poke" }).success).toBe(false);
  });

  it("sự kiện squad_* chỉ server được ghi", () => {
    for (const name of ["squad_create", "squad_join", "squad_cheer", "squad_week_done"] as const) {
      expect(ANALYTICS_EVENTS).toContain(name);
      expect(SERVER_ONLY_EVENTS).toContain(name);
      expect(analyticsTrackInput.safeParse({ name, anonId: "a".repeat(20) }).success).toBe(false);
    }
  });
});

describe("cờ tính năng (D108)", () => {
  it("chỉ sửa được groups / phone_verification", () => {
    expect(setFeatureInput.safeParse({ key: "groups", value: true }).success).toBe(true);
    expect(setFeatureInput.safeParse({ key: "phone_verification", value: false }).success).toBe(true);
    for (const key of ["zalo_login", "facebook_login", "x"]) expect(setFeatureInput.safeParse({ key, value: true }).success).toBe(false);
    expect(setFeatureInput.safeParse({ key: "groups", value: "yes" }).success).toBe(false);
  });
});
