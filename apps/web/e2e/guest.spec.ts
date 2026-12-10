import { expect, test, type Page } from "@playwright/test";
import { detectInAppBrowser, escapeUrl } from "../lib/inapp-browser";
import { loginHref, safeNext } from "../lib/safe-next";
import { expectBasicA11y } from "./helpers/a11y";
import { loginAs } from "./helpers/auth";
import { e2eDb } from "./helpers/db";
import { gotoScreen } from "./helpers/nav";

/**
 * Giai đoạn "Mở cửa": khách xem không cần đăng nhập, đánh dấu mốc đầu tiên lưu tạm trên máy,
 * sheet mềm "Giữ tiến độ của bạn", đăng nhập rồi đồng bộ; màn riêng tư chuyển về /login kèm `next` an toàn;
 * trình duyệt nhúng có dải "Mở bằng trình duyệt".
 */
const SKILL = "dan-len"; // hoangnam chưa có tiến độ ở kỹ năng này (seed)
const GUEST_KEY = "sv.guest.v1";

const UA = {
  facebookIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.33.108;FBBV/1;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBLC/vi_VN]",
  messengerAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/460.0.0.48.109;]",
  instagramIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.3.29.91 (iPhone15,2; iOS 17_4; vi_VN; vi; scale=3.00; 1179x2556; 593352402)",
  zaloAndroid:
    "Mozilla/5.0 (Linux; Android 13; SM-A536E) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 Zalo android/24.05.01",
  zaloIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/530 ZaloTheme/light ZaloLanguage/vi",
  tiktokAndroid:
    "Mozilla/5.0 (Linux; Android 13; SM-S918B Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36 trill_340105 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/34.1.5 ByteLocale/vi-VN BytedanceWebview/d8a21c6",
  lineIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.6.0",
  safari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
};

test.describe("Hàm thuần: trình duyệt nhúng và tham số next", () => {
  test("nhận diện Facebook, Messenger, Instagram, Zalo, TikTok, Line; bỏ qua Safari và Chrome", () => {
    expect(detectInAppBrowser(UA.facebookIos)).toEqual({ app: "facebook", os: "ios" });
    expect(detectInAppBrowser(UA.messengerAndroid)).toEqual({ app: "messenger", os: "android" });
    expect(detectInAppBrowser(UA.instagramIos)).toEqual({ app: "instagram", os: "ios" });
    expect(detectInAppBrowser(UA.zaloAndroid)).toEqual({ app: "zalo", os: "android" });
    expect(detectInAppBrowser(UA.zaloIos)).toEqual({ app: "zalo", os: "ios" });
    expect(detectInAppBrowser(UA.tiktokAndroid)).toEqual({ app: "tiktok", os: "android" });
    expect(detectInAppBrowser(UA.lineIos)).toEqual({ app: "line", os: "ios" });
    expect(detectInAppBrowser(UA.safari)).toBeNull();
    expect(detectInAppBrowser(UA.chromeAndroid)).toBeNull();
    expect(detectInAppBrowser("")).toBeNull();
    expect(detectInAppBrowser(null)).toBeNull();
  });

  test("liên kết thoát: intent:// cho Android, x-safari-https:// cho iOS, chỉ nhận http(s)", () => {
    expect(escapeUrl("https://skillverse.vn/skills/nhom-lua?x=1", "android")).toBe(
      "intent://skillverse.vn/skills/nhom-lua?x=1#Intent;scheme=https;end",
    );
    expect(escapeUrl("https://skillverse.vn/login", "ios")).toBe("x-safari-https://skillverse.vn/login");
    expect(escapeUrl("https://skillverse.vn/login", "other")).toBeNull();
    expect(escapeUrl("javascript:alert(1)", "android")).toBeNull();
    expect(escapeUrl("không phải url", "ios")).toBeNull();
  });

  test("next: chỉ đường dẫn nội bộ, bỏ query lạ, không quay lại /login hay /api", () => {
    expect(safeNext("/skills/nhom-lua")).toBe("/skills/nhom-lua");
    expect(safeNext("/proof/new?skill=nhom-lua&email=a@b.vn")).toBe("/proof/new?skill=nhom-lua");
    expect(safeNext("/messages?to=someone@mail.vn")).toBe("/messages");
    expect(safeNext("//evil.example/x")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/login?next=/login")).toBe("/");
    expect(safeNext("/api/dev/login")).toBe("/");
    expect(safeNext("/a/../admin")).toBe("/");
    expect(safeNext(undefined)).toBe("/");
    expect(safeNext("/x".repeat(200))).toBe("/");
    expect(loginHref("/home")).toBe("/login");
    expect(loginHref("/profile")).toBe("/login?next=%2Fprofile");
  });
});

test.describe("Màn riêng tư chuyển về đăng nhập kèm next", () => {
  for (const [path, next] of [
    ["/profile", "/profile"],
    ["/messages", "/messages"],
    ["/notifications", "/notifications"],
    ["/review", "/review"],
    ["/admin", "/admin"],
    ["/proof/new?skill=nhom-lua&ref=abc", "/proof/new?skill=nhom-lua"],
    ["/skills/propose", "/skills/propose"],
    [`/skills/${SKILL}/suggest`, `/skills/${SKILL}/suggest`],
  ] as const) {
    test(`${path} → /login?next=${next}`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login\?next=/);
      expect(new URL(page.url()).searchParams.get("next")).toBe(next);
    });
  }

  test("đăng nhập xong quay về đúng next; next lạ bị bỏ", async ({ page }) => {
    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile/);
    await loginAs(page, "minhhoang");
    await page.reload();
    await expect(page).toHaveURL(/\/profile$/);

    await page.goto("/login?next=//evil.example/x");
    await expect(page).not.toHaveURL(/evil/);
    expect(new URL(page.url()).origin).toBe(new URL(test.info().project.use.baseURL!).origin);
  });
});

async function guestTicks(page: Page): Promise<{ id: string; slug: string; level: number }[]> {
  return page.evaluate((key) => {
    try {
      return (JSON.parse(localStorage.getItem(key) ?? "null")?.ticks ?? []) as { id: string; slug: string; level: number }[];
    } catch {
      return [];
    }
  }, GUEST_KEY);
}

test.describe("Khách xem không cần đăng nhập", () => {
  test("trang chủ: lời mời Bắt đầu, bảng tin công khai, thanh dưới có Đăng nhập", async ({ page }) => {
    await gotoScreen(page, "/", "Trang chủ khách");
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Học cái mới");
    await expect(page.getByRole("link", { name: "Bắt đầu", exact: true })).toHaveAttribute("href", "/discover");
    const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
    await expect(nav.getByRole("link", { name: "Đăng nhập" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Hồ sơ" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Gửi video" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Bảng tin" })).toBeAttached();
    await expect(page.locator("article").first()).toBeVisible();
    await expectBasicA11y(page, "Trang chủ khách");
  });

  test("khám phá, cây kỹ năng, chi tiết kỹ năng, hồ sơ công khai đều mở được", async ({ page }) => {
    await gotoScreen(page, "/discover", "Khám phá (khách)");
    await expect(page.getByRole("heading", { level: 1, name: "Khám phá" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Đề xuất" })).toHaveCount(0);

    await gotoScreen(page, "/skills/tree/thu-cong", "Cây kỹ năng (khách)");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Thủ công");

    await gotoScreen(page, `/skills/${SKILL}`, "Chi tiết kỹ năng (khách)");
    await expect(page.getByRole("heading", { level: 1, name: "Đan len" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^\d mốc$/ })).toBeVisible();
    await expect(page.locator('script[type="application/ld+json"]')).toBeAttached();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/skills/${SKILL}$`));
    await expectBasicA11y(page, "Chi tiết kỹ năng (khách)");

    await gotoScreen(page, "/u/minhhoang", "Hồ sơ công khai (khách)");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Minh Hoàng");
    await page.getByRole("button", { name: "Theo dõi" }).click();
    const wall = page.getByRole("dialog", { name: "Giữ tiến độ của bạn" });
    await expect(wall).toBeVisible();
    await expect(wall).toContainText("Đăng nhập để theo dõi");
    await wall.getByRole("button", { name: "Để sau" }).click();
    await expect(wall).toBeHidden();
  });

  test("robots.txt và sitemap.xml: trang kỹ năng được lập chỉ mục, màn riêng tư thì không", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Allow: /skills/");
    expect(robots).toContain("Disallow: /profile");
    expect(robots).toContain("Disallow: /messages");
    expect(robots).toMatch(/Sitemap: .+\/sitemap\.xml/);
    const res = await request.get("/sitemap.xml");
    expect(res.ok()).toBeTruthy();
    const xml = await res.text();
    expect(xml).toContain(`/skills/${SKILL}</loc>`);
    expect(xml).toContain("/skills/tree/thu-cong</loc>");
    expect(xml).not.toContain("/profile");
  });
});

test.describe.serial("Khách đánh dấu mốc đầu → sheet mềm → đăng nhập → đồng bộ", () => {
  test("toàn bộ luồng", async ({ page }) => {
    await gotoScreen(page, `/skills/${SKILL}`, "Chi tiết kỹ năng (khách)");

    // Đánh dấu mốc đầu tiên: hỏi lại → ăn mừng → sheet "Giữ tiến độ của bạn".
    await page.getByRole("button", { name: "Xong rồi", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: /^Xong mốc .+\?$/ });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Xong rồi" }).click();

    const party = page.getByRole("dialog", { name: "Mốc đầu tiên!" });
    await expect(party).toBeVisible();
    await party.getByRole("button", { name: "Giữ tiến độ" }).click();

    const wall = page.getByRole("dialog", { name: "Giữ tiến độ của bạn" });
    await expect(wall).toBeVisible();
    await expect(wall).toContainText("lưu tạm trên máy này");
    await expect(wall.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute("href", `/login?next=%2Fskills%2F${SKILL}`);
    await wall.getByRole("button", { name: "Để sau" }).click();
    await expect(wall).toBeHidden();

    // Tiến độ lưu tạm: 1/5, nhãn "Chưa lưu tiến độ", còn nguyên sau khi tải lại.
    const chip = page.getByRole("button", { name: "Chưa lưu tiến độ" });
    await expect(chip).toBeVisible();
    const ticks = await guestTicks(page);
    expect(ticks).toHaveLength(1);
    expect(ticks[0]).toMatchObject({ slug: SKILL, level: 1 });
    await page.reload();
    await expect(page.getByRole("button", { name: "Chưa lưu tiến độ" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Bỏ đánh dấu mốc/ })).toBeVisible();

    // Việc cần tài khoản mở cùng sheet với dòng ngữ cảnh riêng.
    // Trang kỹ năng giờ có thẻ mẹo, mỗi thẻ cũng có nút "Lưu" → chọn đúng nút lưu kỹ năng ở thanh đầu trang.
    await page.getByRole("banner").getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(wall).toContainText("Đăng nhập để lưu");
    await wall.getByRole("button", { name: "Để sau" }).click();
    await page.getByRole("button", { name: "Nhờ xác nhận" }).first().click();
    await expect(wall).toContainText("quay video");

    // Hoàn tác được như người đã đăng nhập: bỏ rồi đánh dấu lại.
    await wall.getByRole("button", { name: "Để sau" }).click();
    await page.getByRole("button", { name: /^Bỏ đánh dấu mốc/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Bỏ đánh dấu" }).click();
    await expect.poll(async () => (await guestTicks(page)).length).toBe(0);
    await page.getByRole("button", { name: "Xong rồi", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Xong rồi" }).click();
    await expect.poll(async () => (await guestTicks(page)).length).toBe(1);
    const tickId = (await guestTicks(page))[0]!.id;
    // Mốc đầu tiên trên máy lại được ăn mừng; đóng lại để tiếp tục.
    await page.getByRole("dialog", { name: "Mốc đầu tiên!" }).getByRole("button", { name: "Giữ tiến độ" }).click();
    await wall.getByRole("link", { name: "Đăng nhập" }).click();
    await expect(page).toHaveURL(new RegExp(`/login\\?next=%2Fskills%2F${SKILL}`));

    // Đăng nhập (dev) → quay về kỹ năng → mốc của khách được đồng bộ vào tài khoản, dữ liệu tạm bị xóa.
    await loginAs(page, "hoangnam");
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/skills/${SKILL}$`));
    await expect.poll(async () => (await guestTicks(page)).length, { timeout: 20_000 }).toBe(0);
    await expect(page.getByRole("button", { name: "Chưa lưu tiến độ" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Bỏ đánh dấu mốc/ })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Đã giữ 1 mốc của bạn" })).toBeVisible();
    const saved = await e2eDb().milestoneCheck.count({ where: { user: { handle: "hoangnam" }, skillLevelId: tickId } });
    expect(saved, "milestone.syncGuest phải ghi mốc của khách vào tài khoản").toBe(1);
  });
});

test.describe("Trình duyệt nhúng", () => {
  test("Facebook trên iPhone: dải Mở bằng trình duyệt ở màn đăng nhập, hướng dẫn 2 bước + sao chép link", async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: UA.facebookIos, viewport: { width: 390, height: 844 }, locale: "vi-VN" });
    const page = await ctx.newPage();
    await gotoScreen(page, "/login", "Đăng nhập (Facebook iOS)");
    const open = page.getByRole("button", { name: "Mở bằng trình duyệt" });
    await expect(open).toBeVisible();
    await expect(page.getByRole("note")).toContainText("Facebook");
    await open.click();
    const help = page.getByRole("dialog", { name: "Mở bằng trình duyệt" });
    await expect(help).toBeVisible({ timeout: 10_000 });
    await expect(help).toContainText("Mở bằng Safari");
    await expect(help.getByRole("button", { name: "Sao chép link" })).toBeVisible();
    await ctx.close();
  });

  test("Zalo trên Android: xem trang kỹ năng bình thường, dải chỉ hiện khi cần đăng nhập", async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: UA.zaloAndroid, viewport: { width: 360, height: 780 }, locale: "vi-VN" });
    const page = await ctx.newPage();
    await gotoScreen(page, `/skills/${SKILL}`, "Chi tiết kỹ năng (Zalo)");
    await expect(page.getByRole("heading", { level: 1, name: "Đan len" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mở bằng trình duyệt" })).toHaveCount(0);
    // Trang kỹ năng giờ có thẻ mẹo, mỗi thẻ cũng có nút "Lưu" → chọn đúng nút lưu kỹ năng ở thanh đầu trang.
    await page.getByRole("banner").getByRole("button", { name: "Lưu", exact: true }).click();
    const wall = page.getByRole("dialog", { name: "Giữ tiến độ của bạn" });
    await expect(wall.getByRole("button", { name: "Mở bằng trình duyệt" })).toBeVisible();
    await expect(wall.getByRole("note")).toContainText("Zalo");
    await ctx.close();
  });

  test("Safari thường: không có dải", async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: UA.safari, viewport: { width: 390, height: 844 }, locale: "vi-VN" });
    const page = await ctx.newPage();
    await gotoScreen(page, "/login", "Đăng nhập (Safari)");
    await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mở bằng trình duyệt" })).toHaveCount(0);
    await ctx.close();
  });
});

test.describe("Trang chia sẻ", () => {
  test("khách thấy nút Bắt đầu kỹ năng này dẫn tới trang kỹ năng", async ({ page }) => {
    const proof = await e2eDb().proof.findFirst({ where: { status: "passed" }, select: { id: true } });
    test.skip(!proof, "Seed chưa có bằng chứng đã đạt");
    await gotoScreen(page, `/share/${proof!.id}`, "Trang chia sẻ");
    const cta = page.getByRole("link", { name: "Bắt đầu kỹ năng này" });
    await expect(cta).toBeVisible();
    await expect(cta).toHaveAttribute("href", /^\/skills\/[a-z0-9-]+$/);
    await cta.click();
    await expect(page).toHaveURL(/\/skills\/[a-z0-9-]+$/);
    await expect(page.getByRole("heading", { name: /^\d mốc$/ })).toBeVisible();
  });
});
