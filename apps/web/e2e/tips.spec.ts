import { expect, test, type APIRequestContext } from "@playwright/test";
import { expectBasicA11y } from "./helpers/a11y";
import { loginAs } from "./helpers/auth";
import { gotoScreen } from "./helpers/nav";
import { devToken, trpcMutation, trpcQuery } from "./helpers/trpc";

/**
 * Giai đoạn 2 — "Mẹo nhanh" (D82), Lưu theo bộ sưu tập, "Đang học" (D83), nhãn sáng lập (D84), quy tắc tại chỗ đăng (D86).
 * Seed: 15 mẹo trên that-nut-day / dan-len / tung-hung; thành viên sáng lập bientap, minhhoang, thuha.
 * Mỗi test tự dọn mẹo mình tạo (tiêu đề bắt đầu bằng "E2E") để chạy lại được trên cùng DB.
 */
const SKILL = { slug: "that-nut-day", name: "Thắt nút dây" };
type Tip = { id: string; title: string; author: { handle: string }; milestone: { skillLevelId: string } | null };

async function seedTips(request: APIRequestContext): Promise<Tip[]> {
  const r = await trpcQuery(request, null, "tip.listBySkill", { skillSlug: SKILL.slug, sort: "top", limit: 30 });
  expect(r.status, r.raw.slice(0, 300)).toBe(200);
  const items = (r.data as { items: Tip[] }).items;
  expect(items.length, "Seed phải có mẹo cho Thắt nút dây").toBeGreaterThan(0);
  return items;
}

async function removeE2eTips(request: APIRequestContext, handle: string): Promise<void> {
  const token = await devToken(request, handle);
  const r = await trpcQuery(request, token, "tip.listByUser", { handle, limit: 30 });
  for (const t of ((r.data as { items?: Tip[] } | undefined)?.items ?? []).filter((x) => x.title.startsWith("E2E"))) {
    await trpcMutation(request, token, "tip.delete", { id: t.id });
  }
}

test.describe("Mẹo nhanh — khách", () => {
  test("trang mẹo công khai: tiêu đề, canonical, dữ liệu có cấu trúc, lời mời bắt đầu, Lưu mở lời mời đăng nhập", async ({ page, request }) => {
    const [tip] = await seedTips(request);
    await gotoScreen(page, `/tips/${tip!.id}`, "Trang mẹo");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(tip!.title);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/tips/${tip!.id}$`));
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Bắt đầu kỹ năng này" })).toHaveAttribute("href", `/skills/${SKILL.slug}`);
    await expectBasicA11y(page, "Trang mẹo (khách)");

    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    const wall = page.getByRole("dialog", { name: "Giữ tiến độ của bạn" });
    await expect(wall).toBeVisible();
    await expect(wall.getByText("Đăng nhập để lưu lại và xem sau.")).toBeVisible();
  });

  test("bảng tin công khai và trang kỹ năng có thẻ mẹo; danh sách mẹo lọc theo mốc, đổi sắp xếp", async ({ page, request }) => {
    const tips = await seedTips(request);
    await gotoScreen(page, `/skills/${SKILL.slug}`, "Chi tiết kỹ năng");
    const section = page.getByRole("region", { name: "Mẹo" });
    await expect(section.locator("[data-tip]").first()).toBeVisible();
    await expectBasicA11y(page, "Chi tiết kỹ năng (khách, có mẹo)");

    // Bóng đèn + số trên một mốc → danh sách mẹo lọc theo mốc đó
    const withLevel = tips.find((t) => t.milestone)!;
    await page.locator(`a[href="/skills/${SKILL.slug}/tips?level=${withLevel.milestone!.skillLevelId}"]`).first().click();
    await page.waitForURL(new RegExp(`/skills/${SKILL.slug}/tips\\?level=`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Mẹo");
    await expect(page.getByRole("group", { name: "Lọc theo mốc" }).getByRole("button", { pressed: true })).toHaveCount(1);
    await expect(page.locator("[data-tip]").first()).toBeVisible();
    await page.getByRole("button", { name: "Mới", exact: true }).click();
    await expect(page).toHaveURL(/sort=new/);
    await expect(page.locator("[data-tip]").first()).toBeVisible();
    await page.getByRole("button", { name: "Tất cả" }).click();
    await expect(page).not.toHaveURL(/level=/);
    await expectBasicA11y(page, "Danh sách mẹo");
  });

  test("viết mẹo cần tài khoản; sơ đồ trang có trang mẹo", async ({ page, request }) => {
    await page.goto(`/tips/new?skill=${SKILL.slug}`);
    await expect(page).toHaveURL(/\/login\?next=/);
    const [tip] = await seedTips(request);
    const xml = await (await request.get("/sitemap.xml")).text();
    expect(xml).toContain(`/tips/${tip!.id}`);
    expect(await (await request.get("/robots.txt")).text()).toContain("/tips/new");
  });
});

test.describe.serial("Mẹo nhanh — viết, sửa, lưu, xóa", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, "hoangnam");
  });
  test.afterAll(async ({ request }) => {
    await removeE2eTips(request, "hoangnam");
  });

  test("nút + mở sheet chọn Mẹo hoặc Video", async ({ page }) => {
    await gotoScreen(page, "/home", "Trang chủ");
    await page.getByRole("navigation", { name: "Điều hướng chính" }).getByRole("button", { name: "Đăng mới" }).click();
    const sheet = page.getByRole("dialog", { name: "Bạn muốn chia sẻ gì?" });
    await expect(sheet.getByRole("link", { name: /Mẹo/ })).toHaveAttribute("href", "/tips/new");
    await expect(sheet.getByRole("link", { name: /Video/ })).toHaveAttribute("href", "/proof/new");
  });

  test("soạn mẹo: lỗi tại chỗ, các bước thêm / đổi chỗ, quy tắc thu gọn sau Đã hiểu, đăng xong mở trang mẹo", async ({ page }) => {
    await gotoScreen(page, `/tips/new?skill=${SKILL.slug}`, "Viết mẹo");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Viết mẹo");

    // Quy tắc: mở sẵn lần đầu, bấm "Đã hiểu" thì thu gọn (D86)
    const rules = page.locator('[data-rules="tip"]');
    await expect(rules).toBeVisible();
    const ack = rules.getByRole("button", { name: "Đã hiểu" });
    if ((await ack.count()) > 0) {
      await expect(rules.getByRole("listitem").first()).toBeVisible();
      await ack.click();
    }
    await expect(rules.getByRole("button", { name: /Chơi đẹp/ })).toHaveAttribute("aria-expanded", "false");

    await page.getByRole("button", { name: "Đăng mẹo" }).click();
    await expect(page.getByText("Tiêu đề ít nhất 3 ký tự")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Tiêu đề" })).toBeFocused();

    await page.getByRole("textbox", { name: "Tiêu đề" }).fill("E2E giữ dây căng bằng ngón út");
    await page.getByRole("textbox", { name: "Mẹo của bạn" }).fill("Kẹp đầu dây bằng ngón út để hai tay còn lại rảnh. Thử vài lần là quen.");
    const levels = page.getByRole("group", { name: "Mẹo này giúp mốc nào" }).getByRole("button");
    await levels.first().click();
    await expect(levels.first()).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Thêm bước" }).click();
    await page.getByRole("textbox", { name: "Bước 1" }).fill("Kẹp đầu dây bằng ngón út");
    await page.getByRole("button", { name: "Thêm bước" }).click();
    await page.getByRole("textbox", { name: "Bước 2" }).fill("Vòng dây qua ngón trỏ");
    await page.getByRole("button", { name: "Đưa bước 2 lên" }).click();
    await expect(page.getByRole("textbox", { name: "Bước 1" })).toHaveValue("Vòng dây qua ngón trỏ");
    await expectBasicA11y(page, "Viết mẹo");

    await page.getByRole("button", { name: "Đăng mẹo" }).click();
    await page.waitForURL(/\/tips\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("E2E giữ dây căng bằng ngón út");
    await expect(page.getByRole("list", { name: "Các bước" }).getByRole("listitem")).toHaveCount(2);
  });

  test("thích, bình luận, Lưu (đếm số), thấy trong bộ sưu tập Đã lưu, sửa trong 24 giờ, rồi xóa", async ({ page, request, browser }) => {
    const token = await devToken(request, "hoangnam");
    const mine = await trpcQuery(request, token, "tip.listByUser", { handle: "hoangnam", limit: 30 });
    const tip = (mine.data as { items: Tip[] }).items.find((t) => t.title.startsWith("E2E"));
    expect(tip, "Mẹo của test trước phải còn").toBeTruthy();
    await gotoScreen(page, `/tips/${tip!.id}`, "Trang mẹo");

    await page.getByRole("button", { name: "Thích", exact: true }).click();
    await expect(page.getByRole("button", { name: "Bỏ thích" })).toHaveText("1");
    await page.getByRole("textbox", { name: "Bình luận" }).fill("Mẹo hay quá");
    await page.getByRole("button", { name: "Gửi bình luận" }).click();
    await expect(page.getByRole("region", { name: "Bình luận" }).getByText("Mẹo hay quá")).toBeVisible();

    // D119: khách đọc được bình luận; chỉ khi bấm viết mới gặp lời mời đăng nhập.
    const guest = await browser.newContext({ baseURL: new URL(page.url()).origin, locale: "vi-VN", viewport: { width: 390, height: 844 } });
    try {
      const gp = await guest.newPage();
      await gotoScreen(gp, `/tips/${tip!.id}`, "Trang mẹo (khách)");
      const comments = gp.getByRole("region", { name: "Bình luận" });
      await expect(comments.getByText("Mẹo hay quá")).toBeVisible();
      await expect(comments.getByRole("textbox")).toHaveCount(0);
      await comments.getByRole("button", { name: "Viết bình luận" }).click();
      await expect(gp.getByRole("dialog", { name: "Giữ tiến độ của bạn" }).getByText("Đăng nhập để bình luận.")).toBeVisible();
    } finally {
      await guest.close();
    }
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page.getByRole("button", { name: "Bỏ lưu" })).toHaveText("1");
    await expectBasicA11y(page, "Trang mẹo (tác giả)");

    // Đã lưu → bộ sưu tập theo kỹ năng
    await gotoScreen(page, "/profile?tab=saved", "Đã lưu");
    const collection = page.getByRole("group", { name: "Bộ sưu tập theo kỹ năng" }).getByRole("button", { name: new RegExp(`Bộ ${SKILL.name}`) });
    await collection.click();
    await expect(collection).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(new RegExp(`skill=${SKILL.slug}`));
    await expect(page.getByRole("link", { name: /E2E giữ dây căng/ })).toBeVisible();
    await expectBasicA11y(page, "Đã lưu (bộ sưu tập)");

    // Hồ sơ của tôi → tab Mẹo
    await page.getByRole("tab", { name: /Mẹo/ }).click();
    await expect(page.locator(`[data-tip="${tip!.id}"]`)).toBeVisible();

    // Sửa
    await gotoScreen(page, `/tips/${tip!.id}`, "Trang mẹo");
    await page.getByRole("button", { name: "Tùy chọn mẹo" }).click();
    await page.getByRole("link", { name: "Sửa" }).click();
    await page.waitForURL(/\/edit$/);
    await page.getByRole("textbox", { name: "Tiêu đề" }).fill("E2E giữ dây căng bằng ngón út (đã sửa)");
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await page.waitForURL(/\/tips\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("(đã sửa)");

    // Xóa: có bước hỏi lại
    await page.getByRole("button", { name: "Tùy chọn mẹo" }).click();
    await page.getByRole("button", { name: "Xóa", exact: true }).click();
    await page.getByRole("button", { name: "Xóa mẹo" }).click();
    await page.waitForURL(new RegExp(`/skills/${SKILL.slug}$`));
    const gone = await trpcQuery(request, null, "tip.get", { id: tip!.id });
    expect(gone.status).toBe(404);
  });
});

test.describe("Đang học, nhãn sáng lập, quyền riêng tư", () => {
  test("trang kỹ năng: chồng ảnh + số người học mở danh sách có thanh mốc, dấu sáng lập và nút theo dõi", async ({ page }) => {
    await loginAs(page, "hoangnam");
    await gotoScreen(page, `/skills/${SKILL.slug}`, "Chi tiết kỹ năng");
    await page.getByRole("button", { name: /người đang học kỹ năng này/ }).click();
    const sheet = page.getByRole("dialog", { name: "Đang học" });
    await expect(sheet.getByRole("listitem").first()).toBeVisible();
    await expect(sheet.getByRole("progressbar").first()).toBeVisible();
    await expect(sheet.locator("[data-founding]").first()).toBeVisible();
    await expect(sheet.getByRole("button", { name: /^(Theo dõi|Bỏ theo dõi) / }).first()).toBeVisible();
    // Không có nút theo dõi chính mình
    await expect(sheet.getByRole("button", { name: /Theo dõi Hoàng Nam/ })).toHaveCount(0);
  });

  test("dấu Thành viên sáng lập cạnh tên trên hồ sơ công khai (khách xem được)", async ({ page }) => {
    await gotoScreen(page, "/u/thuha", "Hồ sơ người khác");
    await expect(page.getByRole("heading", { level: 1 }).getByRole("img", { name: "Thành viên sáng lập" })).toBeVisible();
    await gotoScreen(page, "/u/hoangnam", "Hồ sơ người khác");
    await expect(page.getByRole("img", { name: "Thành viên sáng lập" })).toHaveCount(0);
  });

  test("cài đặt: tắt / bật hiện trong danh sách Đang học", async ({ page, request }) => {
    await loginAs(page, "hoangnam");
    await gotoScreen(page, "/profile", "Hồ sơ");
    await page.getByRole("button", { name: "Cài đặt" }).click();
    const toggle = page.getByRole("switch", { name: /Hiện trong/ });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    const token = await devToken(request, "hoangnam");
    await expect
      .poll(async () => ((await trpcQuery(request, token, "profile.me")).data as { showInLearners: boolean }).showInLearners)
      .toBe(false);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect
      .poll(async () => ((await trpcQuery(request, token, "profile.me")).data as { showInLearners: boolean }).showInLearners)
      .toBe(true);
  });

  test("quản trị: gắn và gỡ nhãn sáng lập theo tên người dùng", async ({ page, request }) => {
    await loginAs(page, "bientap");
    await gotoScreen(page, "/admin?tab=founding", "Quản trị");
    await page.getByRole("textbox", { name: /Thành viên sáng lập/ }).fill("hoangnam");
    await page.getByRole("button", { name: "Gắn nhãn" }).click();
    await expect(page.getByRole("status").filter({ hasText: "@hoangnam" })).toContainText("đã có nhãn");
    const p = await trpcQuery(request, null, "profile.byHandle", { handle: "hoangnam" });
    expect((p.data as { isFounding: boolean }).isFounding).toBe(true);
    // Danh sách "Đang có nhãn" (admin.foundingMembers) cập nhật theo; mỗi dòng có nút gỡ riêng.
    const row = page.locator('[data-founding-member="hoangnam"]');
    await expect(row).toBeVisible();
    await page.getByRole("button", { name: "Gỡ nhãn", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "@hoangnam" })).toContainText("đã gỡ nhãn");
    await expect(row).toHaveCount(0);
    // Gắn lại rồi gỡ bằng nút trên dòng.
    await page.getByRole("button", { name: "Gắn nhãn" }).click();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Gỡ nhãn của Hoàng Nam" }).click();
    await expect(row).toHaveCount(0);
    const after = await trpcQuery(request, null, "profile.byHandle", { handle: "hoangnam" });
    expect((after.data as { isFounding: boolean }).isFounding).toBe(false);
  });
});
