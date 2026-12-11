import { expect, test, type APIRequestContext, type Page, type Route } from "@playwright/test";
import { expectBasicA11y } from "./helpers/a11y";
import { loginAs } from "./helpers/auth";
import { gotoScreen } from "./helpers/nav";
import { devToken, trpcMutation, trpcQuery } from "./helpers/trpc";

/**
 * Giai đoạn 4 — xác minh số điện thoại (D111, D116). Mã SMS thật chỉ in ở console của server nên test không đọc được:
 * `phone.start` / `phone.verify` và thao tác bị chặn được GIẢ LẬP ở tầng mạng (cùng cách với test nhập mã email),
 * còn cờ `phone_verification` được bật thật qua `admin.setFeature` rồi tắt lại sau mỗi test.
 */
const ok = (data: unknown, dates: Record<string, string[]> = {}) =>
  JSON.stringify([{ result: { data: { json: data, ...(Object.keys(dates).length ? { meta: { values: dates } } : {}) } } }]);
const fail = (code: string, httpStatus: number, reason: string, message: string, details: Record<string, number> | null = null) =>
  JSON.stringify([{ error: { json: { message, code: -32000, data: { code, httpStatus, reason, details, zodError: null } } } }]);
const reply = (route: Route, status: number, body: string) => route.fulfill({ status, contentType: "application/json", body });

async function setPhoneFlag(request: APIRequestContext, value: boolean): Promise<void> {
  const editor = await devToken(request, "bientap");
  const r = await trpcMutation(request, editor, "admin.setFeature", { key: "phone_verification", value });
  test.skip(r.status === 404, "Chưa có admin.setFeature");
  expect(r.status, r.raw.slice(0, 300)).toBe(200);
}

/** Giả lập phone.start: trả lượt chờ với thời gian gửi lại `resendInS` giây nữa. */
async function mockStart(page: Page, resendInS = 60): Promise<{ calls: () => number }> {
  let n = 0;
  await page.route("**/api/trpc/phone.start*", (route) => {
    n++;
    const now = Date.now();
    return reply(
      route,
      200,
      ok(
        { maskedPhone: "•••• ••• 678", expiresAt: new Date(now + 300_000).toISOString(), resendAt: new Date(now + resendInS * 1000).toISOString() },
        { expiresAt: ["Date"], resendAt: ["Date"] },
      ),
    );
  });
  return { calls: () => n };
}

test.describe("Xác minh số điện thoại", () => {
  test.beforeEach(async ({ request }) => setPhoneFlag(request, true));
  test.afterEach(async ({ request }) => setPhoneFlag(request, false));

  test("bị chặn PHONE_REQUIRED → sheet hai bước → xác minh xong tự gửi lại thao tác", async ({ page, request }) => {
    const tips = await trpcQuery(request, null, "tip.listBySkill", { skillSlug: "that-nut-day", sort: "top", limit: 5 });
    const tip = (tips.data as { items: { id: string }[] }).items[0]!;
    await loginAs(page, "hoangnam");

    // Bình luận: lần đầu bị chặn vì chưa xác minh số, lần chạy lại thì qua.
    let comments = 0;
    await page.route("**/api/trpc/post.comment?*", (route) => {
      comments++;
      return comments === 1
        ? reply(route, 403, fail("FORBIDDEN", 403, "PHONE_REQUIRED", "Cần xác minh số điện thoại trước khi đăng."))
        : reply(route, 200, ok({ id: "00000000-0000-4000-8000-000000000001" }));
    });
    const start = await mockStart(page, 2);
    let verifies = 0;
    await page.route("**/api/trpc/phone.verify*", (route) => {
      verifies++;
      return verifies === 1
        ? reply(route, 400, fail("BAD_REQUEST", 400, "PHONE_CODE_INVALID", "Mã chưa đúng. Bạn còn 4 lần thử.", { attemptsLeft: 4 }))
        : reply(route, 200, ok({ verified: true, maskedPhone: "•••• ••• 678", verifiedAt: new Date().toISOString() }, { verifiedAt: ["Date"] }));
    });

    await gotoScreen(page, `/tips/${tip.id}`, "Trang mẹo");
    await page.getByRole("textbox", { name: "Bình luận" }).fill("E2E thử xác minh số");
    await page.getByRole("button", { name: "Gửi bình luận" }).click();

    const sheet = page.getByRole("dialog", { name: "Xác minh số điện thoại" });
    await expect(sheet).toBeVisible();
    const phone = sheet.getByRole("textbox", { name: "Số di động" });
    await expect(phone).toHaveAttribute("inputmode", "numeric");
    await expect(phone).toHaveAttribute("autocomplete", "tel-national");
    await expectBasicA11y(page, "Sheet xác minh số (bước 1)");

    // Số bàn / số thiếu → báo ngay tại ô, không gọi máy chủ.
    await phone.fill("0281234567");
    await sheet.getByRole("button", { name: "Gửi mã" }).click();
    await expect(sheet.getByRole("alert")).toContainText("Nhập số di động Việt Nam");
    expect(start.calls()).toBe(0);

    await phone.fill("0912 345 678");
    await sheet.getByRole("button", { name: "Gửi mã" }).click();
    const code = sheet.getByRole("textbox", { name: "Mã xác minh" });
    await expect(code).toBeVisible();
    await expect(code).toHaveAttribute("autocomplete", "one-time-code");
    await expect(sheet).toContainText("•••• ••• 678");
    await expect(sheet.getByRole("button", { name: /Gửi lại sau \d+s/ })).toBeDisabled();
    await expectBasicA11y(page, "Sheet xác minh số (bước 2)");

    // Mã sai: lời nhắn của máy chủ (có số lần còn lại), ô được xóa để nhập lại.
    await code.fill("111111");
    await expect(sheet.getByRole("alert")).toContainText("còn 4 lần thử");
    await expect(code).toHaveValue("");
    // Hết thời gian chờ → gửi lại được.
    await expect(sheet.getByRole("button", { name: "Gửi lại mã" })).toBeEnabled({ timeout: 10_000 });

    await code.fill("222222");
    await expect(sheet).toBeHidden();
    // Thao tác gốc được chạy lại đúng một lần nữa.
    await expect.poll(() => comments).toBe(2);
  });

  test("các lỗi của bước nhập mã: hết hạn, quá số lần, số đã dùng", async ({ page }) => {
    await loginAs(page, "hoangnam");
    await mockStart(page);
    const queue = [
      fail("BAD_REQUEST", 400, "PHONE_CODE_EXPIRED", "Mã đã hết hạn."),
      fail("TOO_MANY_REQUESTS", 429, "PHONE_TOO_MANY_ATTEMPTS", "Sai quá nhiều lần."),
      fail("CONFLICT", 409, "PHONE_TAKEN", "Số đã thuộc tài khoản khác."),
    ];
    await page.route("**/api/trpc/phone.verify*", (route) => reply(route, 400, queue.shift() ?? fail("BAD_REQUEST", 400, "PHONE_CODE_INVALID", "Mã chưa đúng.")));

    await gotoScreen(page, "/profile", "Hồ sơ");
    await page.getByRole("button", { name: "Cài đặt" }).click();
    const row = page.locator('[data-phone="unverified"]');
    await expect(row).toContainText("Chưa xác minh");
    await row.click();
    const sheet = page.getByRole("dialog", { name: "Xác minh số điện thoại" });
    await sheet.getByRole("textbox", { name: "Số di động" }).fill("0912345678");
    await sheet.getByRole("button", { name: "Gửi mã" }).click();
    const code = sheet.getByRole("textbox", { name: "Mã xác minh" });

    await code.fill("111111");
    await expect(sheet.getByRole("alert")).toContainText("Mã đã hết hạn");
    await code.fill("111111");
    await expect(sheet.getByRole("alert")).toContainText("Nhập sai quá nhiều lần");
    // Số đã thuộc tài khoản khác: quay về bước nhập số kèm lời nhắn.
    await code.fill("111111");
    await expect(sheet.getByRole("textbox", { name: "Số di động" })).toBeVisible();
    await expect(sheet.getByRole("alert")).toContainText("Số này đã dùng cho tài khoản khác");
  });

  test("gửi mã lỗi: quá nhiều lần và nhà mạng chưa gửi được", async ({ page }) => {
    await loginAs(page, "hoangnam");
    const queue = [
      { status: 429, body: fail("TOO_MANY_REQUESTS", 429, "RATE_LIMITED", "Quá nhiều lần.") },
      { status: 412, body: fail("PRECONDITION_FAILED", 412, "SMS_FAILED", "Chưa gửi được mã.") },
    ];
    await page.route("**/api/trpc/phone.start*", (route) => {
      const next = queue.shift()!;
      return reply(route, next.status, next.body);
    });
    await gotoScreen(page, "/profile", "Hồ sơ");
    await page.getByRole("button", { name: "Cài đặt" }).click();
    await page.locator('[data-phone="unverified"]').click();
    const sheet = page.getByRole("dialog", { name: "Xác minh số điện thoại" });
    await sheet.getByRole("textbox", { name: "Số di động" }).fill("0912345678");
    await sheet.getByRole("button", { name: "Gửi mã" }).click();
    await expect(sheet.getByRole("alert")).toContainText("Chờ một lát rồi thử lại");
    await sheet.getByRole("button", { name: "Gửi mã" }).click();
    await expect(sheet.getByRole("alert")).toContainText("Chưa gửi được mã");
  });
});

test("cờ phone_verification tắt: Cài đặt không có dòng số điện thoại", async ({ page, request }) => {
  await setPhoneFlag(request, false);
  await loginAs(page, "hoangnam");
  await gotoScreen(page, "/profile", "Hồ sơ");
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await expect(page.getByRole("dialog", { name: "Cài đặt" })).toBeVisible();
  await expect(page.locator("[data-phone]")).toHaveCount(0);
});
