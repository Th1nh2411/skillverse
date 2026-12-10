import { expect, test } from "@playwright/test";
import { expectBasicA11y } from "./helpers/a11y";
import { loginAs } from "./helpers/auth";
import { expectNotFoundPage, gotoScreen } from "./helpers/nav";
import { devToken, skipIfNoProcedure, trpcMutation, trpcQuery } from "./helpers/trpc";

/**
 * Giai đoạn 3 — vòng quay lại: thanh dưới gọn, nhịp tuần + ghi buổi luyện, cài đặt thông báo, lời mời push,
 * tổng kết tháng + thẻ chia sẻ công khai, đo nguồn quay lại (?src=…). Dữ liệu seed của minhhoang.
 */

/** Tháng vừa khép theo giờ Việt Nam (kỳ đã khép mới chia sẻ được). */
function previousVnMonth(): { year: number; month: number } {
  const vn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const m0 = vn.getUTCMonth();
  return m0 === 0 ? { year: vn.getUTCFullYear() - 1, month: 12 } : { year: vn.getUTCFullYear(), month: m0 };
}

test.describe("Thanh dưới và mật độ", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, "minhhoang");
  });

  test("thanh dưới: Trang chủ / Khám phá / + / Thông báo / Hồ sơ; Thử thách rời thanh dưới nhưng vẫn tới được", async ({ page }) => {
    await gotoScreen(page, "/home", "Trang chủ");
    const nav = page.getByRole("navigation", { name: "Điều hướng chính" });
    // Nút "+" ở giữa do luồng tạo mẹo / video quản lý (xem tips.spec) nên không kiểm ở đây.
    for (const name of ["Trang chủ", "Khám phá", "Hồ sơ"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: /^Thông báo/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Thử thách" })).toHaveCount(0);

    await nav.getByRole("link", { name: /^Thông báo/ }).click();
    await expect(page).toHaveURL(/\/notifications$/);

    // Thử thách và Trao đổi kỹ năng nằm ở cuối Khám phá…
    await gotoScreen(page, "/discover", "Khám phá");
    const together = page.getByRole("region", { name: "Chơi cùng nhau" });
    await expect(together.getByRole("link", { name: "Trao đổi kỹ năng" })).toHaveAttribute("href", "/swaps");
    await together.getByRole("link", { name: "Thử thách" }).click();
    await expect(page).toHaveURL(/\/challenges/);

    // …và trong menu hồ sơ.
    await gotoScreen(page, "/profile", "Hồ sơ");
    await page.getByRole("button", { name: "Cài đặt" }).click();
    const sheet = page.getByRole("dialog", { name: "Cài đặt" });
    await expect(sheet.getByRole("link", { name: "Thử thách" })).toHaveAttribute("href", "/challenges");
    await expect(sheet.getByRole("link", { name: "Thông báo" })).toHaveAttribute("href", "/settings/notifications");
  });

  test("trang chủ: không còn nhiệm vụ ngày, chuỗi ngày hay +XP; có thẻ nhịp tuần", async ({ page }) => {
    await gotoScreen(page, "/home", "Trang chủ");
    await expect(page.getByRole("heading", { name: "Nhiệm vụ hôm nay" })).toHaveCount(0);
    await expect(page.getByText(/ngày liên tiếp/)).toHaveCount(0);
    const card = page.getByRole("region", { name: "Nhịp tuần" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("list", { name: "8 tuần gần nhất" }).getByRole("listitem")).toHaveCount(8);
    await expect(card.getByText(/XP/)).toHaveCount(0);
    // Không có chữ nào về việc mất nhịp.
    await expect(card.getByText(/mất|đứt|bỏ lỡ/i)).toHaveCount(0);
  });
});

test.describe.serial("Nhịp tuần và ghi buổi luyện", () => {
  const NOTE = `e2e ghi chú ${Date.now() % 100000}`;

  test.beforeEach(async ({ page }) => {
    await loginAs(page, "minhhoang");
  });

  test("“Hôm nay có luyện”: chọn kỹ năng, ghi chú, tuần này thành có luyện", async ({ page }) => {
    await gotoScreen(page, "/home", "Trang chủ");
    const card = page.getByRole("region", { name: "Nhịp tuần" });
    await card.getByRole("button", { name: "Hôm nay có luyện" }).click();
    const sheet = page.getByRole("dialog", { name: "Hôm nay luyện gì?" });
    await expect(sheet).toBeVisible();
    const skills = sheet.getByRole("radio");
    await expect(skills.first()).toBeVisible();
    await skills.first().click();
    await expect(skills.first()).toHaveAttribute("aria-checked", "true");
    const note = sheet.getByLabel("Ghi chú cho riêng bạn (không bắt buộc)");
    await expect(note).toHaveAttribute("maxlength", "140");
    await note.fill(NOTE);
    await sheet.getByRole("button", { name: "Ghi lại" }).click();
    await expect(sheet).toBeHidden();
    await expect(card.getByRole("status")).toHaveText("Tuần này có luyện");
    await expect(card.getByRole("listitem").last()).toContainText("tuần này, có luyện");
  });

  test("sổ luyện tập riêng tư trên hồ sơ có ghi chú vừa viết; hồ sơ công khai không lộ ghi chú", async ({ page }) => {
    await gotoScreen(page, "/profile", "Hồ sơ");
    await expect(page.getByRole("region", { name: "Nhịp tuần" }).getByRole("listitem")).toHaveCount(8);
    await page.getByRole("button", { name: "Sổ luyện tập" }).click();
    await expect(page.getByRole("dialog", { name: "Sổ luyện tập" }).getByText(NOTE)).toBeVisible();

    await loginAs(page, "bientap");
    await gotoScreen(page, "/u/minhhoang", "Hồ sơ người khác");
    await expect(page.getByText("tuần giữ nhịp")).toBeVisible();
    await expect(page.getByText(NOTE)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sổ luyện tập" })).toHaveCount(0);
  });
});

test.describe("Cài đặt thông báo và lời mời push", () => {
  test("ba công tắc: tắt email hoạt động được lưu lại; push ẩn khi máy chủ chưa bật", async ({ page, request }) => {
    await loginAs(page, "minhhoang");
    await gotoScreen(page, "/settings/notifications", "Cài đặt thông báo");
    const activity = page.getByRole("switch", { name: /Email hoạt động/ });
    const digest = page.getByRole("switch", { name: /Bản tin tuần/ });
    await expect(activity).toBeVisible();
    await expect(digest).toBeVisible();
    const before = await activity.getAttribute("aria-checked");
    const flipped = before === "true" ? "false" : "true";
    await activity.click();
    await expect(activity).toHaveAttribute("aria-checked", flipped);
    await page.reload();
    await expect(page.getByRole("switch", { name: /Email hoạt động/ })).toHaveAttribute("aria-checked", flipped);
    // Trả về như cũ để chạy lại được.
    await page.getByRole("switch", { name: /Email hoạt động/ }).click();
    await expect(page.getByRole("switch", { name: /Email hoạt động/ })).toHaveAttribute("aria-checked", before ?? "true");

    const pk = await trpcQuery(request, null, "push.publicKey");
    skipIfNoProcedure(pk, "push.publicKey");
    const enabled = (pk.data as { enabled: boolean }).enabled;
    await expect(page.getByRole("switch", { name: /Thông báo đẩy/ })).toHaveCount(enabled ? 1 : 0);
    await expectBasicA11y(page, "Cài đặt thông báo");
  });

  test("lời mời bật thông báo không bao giờ hiện ở lần ghé đầu tiên", async ({ page }) => {
    await loginAs(page, "minhhoang");
    await gotoScreen(page, "/home", "Trang chủ");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("sv:value-moment", { detail: "milestone" })));
    await page.waitForTimeout(2500);
    await expect(page.getByRole("dialog", { name: "Bật thông báo nhé?" })).toBeHidden();
  });

  test("push bật trên máy chủ: sau một khoảnh khắc giá trị (không phải lần đầu) mới mời; “Để sau” → 14 ngày không mời lại", async ({ page }) => {
    await loginAs(page, "minhhoang");
    // Giả lập máy chủ đã bật push + trình duyệt chưa được hỏi quyền; đây không phải lần ghé đầu.
    await page.addInitScript(() => {
      try {
        window.localStorage.setItem("sv.push.seen.v1", "1");
        Object.defineProperty(Notification, "permission", { get: () => "default" });
      } catch {
        /* trình duyệt không có Notification → test tự bỏ qua bên dưới */
      }
    });
    await page.route("**/api/trpc/**", async (route) => {
      const procs = new URL(route.request().url()).pathname.split("/api/trpc/")[1]!.split(",");
      if (!procs.includes("push.publicKey")) return route.continue();
      const res = await route.fetch();
      const body = (await res.json()) as unknown;
      const arr = (Array.isArray(body) ? body : [body]) as unknown[];
      procs.forEach((p, i) => {
        if (p === "push.publicKey") arr[i] = { result: { data: { json: { enabled: true, publicKey: "B".repeat(87) } } } };
      });
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(Array.isArray(body) ? arr : arr[0]) });
    });
    await gotoScreen(page, "/home", "Trang chủ");
    const fire = () => page.evaluate(() => window.dispatchEvent(new CustomEvent("sv:value-moment", { detail: "milestone" })));
    await fire();
    const prompt = page.getByRole("dialog", { name: "Bật thông báo nhé?" });
    await expect(prompt).toBeVisible();
    await expect(prompt.getByRole("button", { name: "Bật thông báo" })).toBeVisible();
    await prompt.getByRole("button", { name: "Để sau" }).click();
    await expect(prompt).toBeHidden();
    expect(await page.evaluate(() => Number(window.localStorage.getItem("sv.push.snooze.v1")))).toBeGreaterThan(0);
    await fire();
    await page.waitForTimeout(2500);
    await expect(prompt).toBeHidden();
  });
});

test.describe("Quay lại từ email / push", () => {
  test("?src=push: ghi một sự kiện kèm nguồn rồi gỡ tham số khỏi URL", async ({ page }) => {
    await loginAs(page, "minhhoang");
    // sendBeacon không lộ thân request cho Playwright → ép analytics dùng fetch (nhánh dự phòng có sẵn).
    await page.addInitScript(() => {
      navigator.sendBeacon = () => false;
    });
    const tracked = page.waitForRequest((r) => r.url().includes("/api/trpc/analytics.track") && (r.postData() ?? "").includes('"src":"push"'));
    await page.goto("/home?src=push");
    const req = await tracked;
    expect(req.postData()).toContain('"from":"reengage"');
    await expect(page).toHaveURL(/\/home$/);
  });

  test("giá trị src lạ không bị ghi và không bị đụng tới", async ({ page }) => {
    await loginAs(page, "minhhoang");
    await gotoScreen(page, "/home?src=khac", "Trang chủ");
    await expect(page).toHaveURL(/src=khac/);
  });
});

test.describe.serial("Tổng kết tháng", () => {
  const { year, month } = previousVnMonth();

  test("khách bị mời đăng nhập; chủ nhân xem được tổng kết dạng vuốt", async ({ page }) => {
    await page.goto(`/recap/${year}/${month}`);
    await expect(page).toHaveURL(/\/login\?next=/);

    await loginAs(page, "minhhoang");
    await gotoScreen(page, `/recap/${year}/${month}`, "Tổng kết tháng");
    await expect(page.getByRole("heading", { level: 1, name: "Tổng kết" })).toBeVisible();
    const deck = page.getByRole("region", { name: new RegExp(`Tổng kết Tháng ${month}, ${year}`) });
    await expect(deck).toBeVisible();
    await expect(deck.getByText(/^1\/\d+$/)).toBeVisible();
    await deck.getByRole("button", { name: "Trang sau" }).click();
    await expect(deck.getByText(/^2\/\d+$/)).toBeVisible();
    await expect(deck.getByRole("button", { name: "Trang trước" })).toBeEnabled();
    await expectBasicA11y(page, "Tổng kết tháng");

    // Cả năm: có lối vào từng tháng.
    await gotoScreen(page, `/recap/${year}`, "Tổng kết năm");
    await expect(page.getByRole("navigation", { name: "Từng tháng" }).getByRole("link", { name: `Tháng ${month}`, exact: true })).toBeVisible();
  });

  test("kỳ không hợp lệ hoặc chưa bắt đầu → không tìm thấy", async ({ page }) => {
    await loginAs(page, "minhhoang");
    await expectNotFoundPage(page, await page.goto(`/recap/${year}/13`));
    await expectNotFoundPage(page, await page.goto(`/recap/${year + 2}/1`));
  });

  test("chia sẻ: thẻ công khai theo mã + ảnh OG; thu hồi thì mất", async ({ page, request }) => {
    const token = await devToken(request, "minhhoang");
    const made = await trpcMutation(request, token, "recap.createShare", { year, month });
    skipIfNoProcedure(made, "recap.createShare");
    expect(made.error, made.raw).toBeNull();
    const share = (made.data as { token: string }).token;

    // Khách (không cookie) mở được thẻ công khai.
    await gotoScreen(page, `/recap/s/${share}`, "Thẻ tổng kết công khai");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(`tháng ${month}, ${year}`);
    // exact: <title> của trang cũng chứa tên (Playwright tính cả <title>).
    await expect(page.getByText("Minh Hoàng", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Bắt đầu" })).toHaveAttribute("href", "/discover");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", new RegExp(`/og/recap/${share}`));
    await expect(page.getByText(/@minhhoang|demo\.skillverse\.local/)).toHaveCount(0);
    await expectBasicA11y(page, "Thẻ tổng kết công khai");
    const og = await request.get(`/og/recap/${share}`);
    expect(og.status()).toBe(200);
    expect(og.headers()["content-type"]).toContain("image/png");

    // Chủ nhân thấy nút thu hồi; thu hồi xong thẻ công khai và ảnh OG biến mất.
    await loginAs(page, "minhhoang");
    await gotoScreen(page, `/recap/${year}/${month}`, "Tổng kết tháng");
    const deck = page.getByRole("region", { name: /Tổng kết Tháng/ });
    const next = deck.getByRole("button", { name: "Trang sau" });
    const pages = Number(((await deck.getByText(/^1\/\d+$/).textContent()) ?? "1/1").split("/")[1]);
    for (let i = 1; i < pages; i++) await next.click();
    await expect(deck.getByText(`${pages}/${pages}`)).toBeVisible();
    await deck.getByRole("button", { name: "Thu hồi link" }).click();
    await expect(deck.getByRole("button", { name: "Thu hồi link" })).toHaveCount(0);
    expect((await request.get(`/og/recap/${share}`)).status()).toBe(404);
    await page.context().clearCookies();
    await expectNotFoundPage(page, await page.goto(`/recap/s/${share}`));
  });
});
