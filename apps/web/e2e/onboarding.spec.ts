import { expect, test } from "@playwright/test";
import { expectBasicA11y } from "./helpers/a11y";
import { loginAs } from "./helpers/auth";
import { gotoScreen } from "./helpers/nav";
import { clickable } from "./helpers/ui";

/**
 * Onboarding (Onboarding.html): người mới chọn ≥ 3 kỹ năng → (tự đánh giá, chỉ là gợi ý) → thử thách đầu tiên → hồ sơ.
 * Test này đổi dữ liệu của "nguoimoi" (onboarded_at) nên chỉ chạy được một lần sau mỗi lần seed.
 */
test.describe.serial("Onboarding người mới", () => {
  const PICKS = ["Thắt nút dây", "Tung hứng", "Sơ cứu"];

  test("hỏi năm sinh trước: một câu trung tính, không gợi ý ngưỡng tuổi", async ({ page }) => {
    await loginAs(page, "nguoimoi");
    await gotoScreen(page, "/onboarding", "Onboarding");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bạn sinh năm nào?");
    const main = page.getByRole("main");
    // Không hỏi dẫn dắt kiểu "bạn đã đủ 16 tuổi chưa?" và không nêu ngưỡng nào.
    const copy = (await main.locator("h1, p").allInnerTexts()).join(" ");
    expect(copy).not.toMatch(/\b(13|16|18)\b|đủ tuổi|tuổi trở lên|trên \d+ tuổi/);
    await expect(main).toContainText("Chỉ nhóm tuổi được lưu");
    await expectBasicA11y(page, "Onboarding - năm sinh");

    const year = page.getByRole("combobox", { name: "Năm sinh" });
    const go = page.getByRole("button", { name: "Tiếp tục" });
    await expect(go).toBeDisabled();
    // Người mới của bộ test dưới 16 tuổi: các test sau kiểm tra lối vào đăng nội dung bị ẩn.
    await year.selectOption(String(new Date().getFullYear() - 12));
    await go.click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/giỏi điều gì/i);
  });

  test("chọn 3 kỹ năng rồi vào hồ sơ", async ({ page }) => {
    // Đã khai năm sinh ở test trước → vào thẳng bước chọn kỹ năng.
    await loginAs(page, "nguoimoi");
    await gotoScreen(page, "/onboarding", "Onboarding");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(/giỏi điều gì/i);
    await expectBasicA11y(page, "Onboarding - chọn kỹ năng");

    const next = page.getByRole("button", { name: /^(Tiếp tục|Đã chọn \d+\/\d+|Xong|Hoàn tất|Bắt đầu thôi|Để sau)$/ });

    // Chọn 2 kỹ năng: chưa đủ, chưa được đi tiếp (quy tắc ≥ 3)
    for (const name of PICKS.slice(0, 2)) await clickable(page, name).first().click();
    await expect(next.first(), "Phải chặn khi mới chọn 2 kỹ năng (cần ≥ 3)").toBeDisabled();

    await clickable(page, PICKS[2]!).first().click();
    for (const name of PICKS) {
      const chip = clickable(page, name).first();
      // Trạng thái đã chọn phải đọc được bằng trình đọc màn hình
      const selected = await chip.evaluate(
        (el) =>
          el.getAttribute("aria-pressed") ??
          el.getAttribute("aria-checked") ??
          el.getAttribute("aria-selected") ??
          (el instanceof HTMLInputElement ? String(el.checked) : null),
      );
      expect(selected, `Chip "${name}" thiếu trạng thái chọn (aria-pressed/aria-checked)`).toBe("true");
    }

    // Đi qua các bước (tự đánh giá, thử thách đầu tiên) tới khi rời /onboarding
    const onOnboarding = () => /\/onboarding/.test(new URL(page.url()).pathname);
    for (let step = 0; step < 6; step++) {
      // Chờ trạng thái ổn định: hoặc đã rời /onboarding (router.push bất đồng bộ), hoặc nút bước kế tiếp đã hiện
      await expect
        .poll(async () => !onOnboarding() || (await next.first().isVisible().catch(() => false)), { timeout: 30_000 })
        .toBe(true);
      if (!onOnboarding()) break;
      const selfLevel = page.getByRole("radio", { name: /Mới bắt đầu/ }).or(page.getByRole("button", { name: /^Mới bắt đầu$/ }));
      if (await selfLevel.first().isVisible().catch(() => false)) await selfLevel.first().click();
      await expect(next.first()).toBeEnabled();
      const h1 = page.getByRole("heading", { level: 1 });
      const title = await h1.innerText();
      await next.first().click();
      // Bước đã chuyển: tiêu đề đổi hoặc đã rời trang
      await expect
        .poll(async () => !onOnboarding() || (await h1.innerText().catch(() => "")) !== title, { timeout: 30_000 })
        .toBe(true);
    }

    await expect(page, "Xong onboarding phải tới hồ sơ").toHaveURL(/\/profile/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Người Mới");
    // D65: thống kê "Kỹ năng" đếm mọi kỹ năng đang theo (kể cả cấp 0) → ≥ 3 sau onboarding
    const skillStat = page.locator("dl > div").filter({ has: page.getByText(/^Kỹ năng$/) }).locator("dd");
    expect(Number((await skillStat.first().innerText()).replace(/\D/g, ""))).toBeGreaterThanOrEqual(3);

    // Đã onboarding: quay lại /onboarding phải bị chuyển đi
    await page.goto("/onboarding");
    await expect(page).not.toHaveURL(/\/onboarding/);
  });

  test("dưới 16 tuổi: vẫn học và đánh dấu mốc; không có lối vào gửi video, nhắn tin", async ({ page }) => {
    await loginAs(page, "nguoimoi");
    await gotoScreen(page, "/home", "Trang chủ");
    const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
    await expect(nav.getByRole("link", { name: "Hồ sơ" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Gửi video" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Tin nhắn" })).toHaveCount(0);

    await gotoScreen(page, "/skills/dan-len", "Chi tiết kỹ năng");
    await expect(page.getByRole("button", { name: "Xong rồi", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Nhờ xác nhận" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Nhờ xác nhận" })).toHaveCount(0);

    await gotoScreen(page, "/u/minhhoang", "Hồ sơ người khác");
    await expect(page.getByRole("button", { name: /Theo dõi/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nhắn tin" })).toHaveCount(0);

    // Vào thẳng đường dẫn gửi video: lời giải thích nhẹ nhàng thay cho máy quay.
    await gotoScreen(page, "/proof/new?skill=dan-len", "Gửi video");
    await expect(page.getByRole("main")).toContainText("mở khi bạn đủ 16 tuổi");
    await expect(page.getByRole("main")).toContainText("vẫn học, đánh dấu mốc và lưu");
    await expect(page.getByRole("link", { name: "Luyện tiếp" })).toHaveAttribute("href", "/skills/dan-len");
  });
});
