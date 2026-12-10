/** D82 — mẹo nhanh: giới hạn độ dài, vệ sinh văn bản (HTML, scheme lạ), media, sự kiện analytics. */
import { describe, expect, it } from "vitest";
import {
  ANALYTICS_EVENTS,
  cleanTipBody,
  cleanTipLine,
  savedListInput,
  tipCreateInput,
  tipListBySkillInput,
  tipPresignMediaInput,
  tipTextIssue,
  tipUpdateInput,
  TIP_BODY_MAX,
  TIP_MAX_STEPS,
  TIP_STEP_MAX,
  TIP_TITLE_MAX,
} from "../src";

const U = "11111111-1111-4111-8111-111111111111";
const base = { skillId: U, title: "Bowline bằng chuyện con thỏ", body: "Vòng nhỏ là cái hang, đầu dây là con thỏ." };

describe("vệ sinh văn bản", () => {
  it("gộp khoảng trắng, bỏ ký tự vô hình, giữ tối đa một dòng trống", () => {
    expect(cleanTipLine("  Thắt \t nút\n dây\u200B  ")).toBe("Thắt nút dây");
    expect(cleanTipBody(" Dòng  một \r\n\r\n\r\n\n  Dòng\thai  \n")).toBe("Dòng một\n\nDòng hai");
  });
  it("phát hiện thẻ HTML và scheme không an toàn, không bắt nhầm chữ thường", () => {
    expect(tipTextIssue("<b>đậm</b>")).toBe("html");
    expect(tipTextIssue("xem <script>alert(1)</script>")).toBe("html");
    expect(tipTextIssue("<!-- ẩn -->")).toBe("html");
    expect(tipTextIssue("bấm javascript:alert(1)")).toBe("unsafe_link");
    expect(tipTextIssue("JaVaScRiPt :x")).toBe("unsafe_link");
    expect(tipTextIssue("data:text/html;base64,AAAA")).toBe("unsafe_link");
    expect(tipTextIssue("file:///etc/passwd")).toBe("unsafe_link");
    expect(tipTextIssue("Dây 3 < 5 mm và 7 > 2, xem https://example.com/a?b=1")).toBeNull();
    expect(tipTextIssue("Lưu ý: kéo căng. Tỉ lệ 2:1. Metadata: không cần.")).toBeNull();
  });
});

describe("tip.create", () => {
  it("chuẩn hóa chữ, steps / media tùy chọn", () => {
    const ok = tipCreateInput.parse({ ...base, title: "  Bowline   bằng chuyện con thỏ ", steps: [" Tạo  vòng ", "Luồn dây"] });
    expect(ok.title).toBe("Bowline bằng chuyện con thỏ");
    expect(ok.steps).toEqual(["Tạo vòng", "Luồn dây"]);
    expect(ok.media).toBeUndefined();
    expect(tipCreateInput.safeParse({ ...base, skillLevelId: U }).success).toBe(true);
  });
  it("giới hạn: tiêu đề, nội dung, số bước, độ dài bước, bước trống", () => {
    const bad = (x: object) => expect(tipCreateInput.safeParse({ ...base, ...x }).success).toBe(false);
    bad({ title: "x".repeat(TIP_TITLE_MAX + 1) });
    bad({ title: "ab" });
    bad({ body: "y".repeat(TIP_BODY_MAX + 1) });
    bad({ body: "ngắn" });
    bad({ steps: Array.from({ length: TIP_MAX_STEPS + 1 }, (_, i) => `Bước ${i}`) });
    bad({ steps: ["z".repeat(TIP_STEP_MAX + 1)] });
    bad({ steps: ["   "] });
    bad({ skillId: "khong-phai-uuid" });
    expect(tipCreateInput.safeParse({ ...base, title: "x".repeat(TIP_TITLE_MAX), body: "y".repeat(TIP_BODY_MAX) }).success).toBe(true);
    expect(tipCreateInput.safeParse({ ...base, steps: Array.from({ length: TIP_MAX_STEPS }, () => "z".repeat(TIP_STEP_MAX)) }).success).toBe(true);
  });
  it("từ chối HTML và liên kết không an toàn ở mọi trường chữ", () => {
    expect(tipCreateInput.safeParse({ ...base, title: "<img src=x onerror=1>" }).success).toBe(false);
    expect(tipCreateInput.safeParse({ ...base, body: "Bấm vào javascript:alert(1) để xem" }).success).toBe(false);
    expect(tipCreateInput.safeParse({ ...base, steps: ["<a href='x'>mở</a>"] }).success).toBe(false);
  });
  it("media: ảnh không kèm poster / thời lượng; clip kèm được", () => {
    expect(tipCreateInput.safeParse({ ...base, media: { kind: "image", key: "tips/img/a.jpg" } }).success).toBe(true);
    expect(tipCreateInput.safeParse({ ...base, media: { kind: "image", key: "tips/img/a.jpg", posterKey: "tips/poster/b.jpg" } }).success).toBe(false);
    expect(tipCreateInput.safeParse({ ...base, media: { kind: "clip", key: "tips/clip/a.mp4", posterKey: "tips/poster/b.jpg", durationS: 30 } }).success).toBe(true);
    expect(tipCreateInput.safeParse({ ...base, media: { kind: "gif", key: "x" } }).success).toBe(false);
  });
});

describe("input khác", () => {
  it("update cần ít nhất một trường; skillLevelId null = bỏ gắn mốc", () => {
    expect(tipUpdateInput.safeParse({ id: U }).success).toBe(false);
    expect(tipUpdateInput.safeParse({ id: U, skillLevelId: null }).success).toBe(true);
    expect(tipUpdateInput.safeParse({ id: U, steps: [] }).success).toBe(true);
    expect(tipUpdateInput.safeParse({ id: U, title: "<i>x</i> abc" }).success).toBe(false);
  });
  it("listBySkill mặc định top / 10; presign chỉ nhận loại đã biết", () => {
    expect(tipListBySkillInput.parse({ skillSlug: "dan-len" })).toMatchObject({ sort: "top", limit: 10 });
    expect(tipListBySkillInput.safeParse({ skillSlug: "dan-len", sort: "hot" }).success).toBe(false);
    expect(tipListBySkillInput.safeParse({ skillSlug: "dan-len", limit: 31 }).success).toBe(false);
    expect(tipPresignMediaInput.safeParse({ kind: "poster", contentType: "image/webp", sizeBytes: 10 }).success).toBe(true);
    expect(tipPresignMediaInput.safeParse({ kind: "audio", contentType: "audio/mp3", sizeBytes: 10 }).success).toBe(false);
    expect(tipPresignMediaInput.safeParse({ kind: "image", contentType: "image/webp", sizeBytes: 0 }).success).toBe(false);
  });
  it("save.list nhận bộ lọc; analytics có sự kiện mẹo", () => {
    expect(savedListInput.parse({ skillSlug: "dan-len", targetType: "post" })).toMatchObject({ skillSlug: "dan-len", targetType: "post", limit: 20 });
    expect(savedListInput.safeParse({ skillSlug: "Đan Len" }).success).toBe(false);
    expect(ANALYTICS_EVENTS).toEqual(expect.arrayContaining(["tip_create", "tip_view", "tip_save"]));
  });
});
