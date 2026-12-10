import { expect, test, type Page, type Route } from "@playwright/test";
import { EMAIL_CODE_ENDPOINT } from "../lib/auth-client";
import { expectBasicA11y } from "./helpers/a11y";
import { loginAs } from "./helpers/auth";
import { e2eDb } from "./helpers/db";
import { gotoScreen } from "./helpers/nav";

/**
 * Màn nhập mã 6 số (giao diện) và lỗi tuổi trả về từ máy chủ (AGE_REQUIRED / AGE_RESTRICTED) hiện sheet tại chỗ.
 * Máy chủ được giả lập ở tầng mạng cho hai trường hợp khó dựng bằng seed: mã sai/đúng và tài khoản chưa có nhóm tuổi.
 */
async function openCodeStep(page: Page, next = "/discover") {
  await gotoScreen(page, "/login", "Đăng nhập");
  await page.evaluate((n) => {
    sessionStorage.setItem("sv.login.email", "nguoi-thu@example.test");
    sessionStorage.setItem("sv.login.next", n);
  }, next);
  // Auth.js đưa về /login?provider=nodemailer&type=email sau khi gửi thư.
  await gotoScreen(page, "/login?provider=nodemailer&type=email", "Nhập mã");
}

test.describe("Đăng nhập bằng mã 6 số", () => {
  test("6 ô số: bàn phím số, one-time-code, tự nhảy ô, lùi bằng Backspace", async ({ page }) => {
    await openCodeStep(page);
    await expect(page.getByRole("heading", { name: "Nhập mã 6 số" })).toBeVisible();
    await expect(page.getByText("Link trong email cũng dùng được.")).toBeVisible();
    // Email không nằm trên URL.
    expect(page.url()).not.toContain("example.test");

    const boxes = page.getByRole("group", { name: "Mã 6 số" }).getByRole("textbox");
    await expect(boxes).toHaveCount(6);
    await expect(boxes.first()).toHaveAttribute("autocomplete", "one-time-code");
    for (let i = 0; i < 6; i++) await expect(boxes.nth(i)).toHaveAttribute("inputmode", "numeric");
    await expect(boxes.first()).toBeFocused();

    await page.keyboard.type("12");
    await expect(boxes.nth(0)).toHaveValue("1");
    await expect(boxes.nth(1)).toHaveValue("2");
    await expect(boxes.nth(2)).toBeFocused();
    await page.keyboard.type("a"); // chữ bị bỏ qua
    await expect(boxes.nth(2)).toHaveValue("");
    await page.keyboard.press("Backspace");
    await expect(boxes.nth(1)).toBeFocused();
    await expect(boxes.nth(1)).toHaveValue("");
    await expectBasicA11y(page, "Nhập mã 6 số");
  });

  test("dán cả mã: sai thì báo lỗi và xóa ô; đúng thì vào đúng trang next", async ({ page }) => {
    const seen: { email?: string; code?: string }[] = [];
    let ok = false;
    await page.route(`**${EMAIL_CODE_ENDPOINT}`, async (route: Route) => {
      seen.push(route.request().postDataJSON() as { email?: string; code?: string });
      if (ok) await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
      else
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: "Mã chưa đúng hoặc đã hết hạn." }),
        });
    });
    await openCodeStep(page, "/discover");
    const boxes = page.getByRole("group", { name: "Mã 6 số" }).getByRole("textbox");

    const paste = (text: string) =>
      boxes.nth(0).evaluate((el, t) => {
        const data = new DataTransfer();
        data.setData("text/plain", t);
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      }, text);

    await paste("Mã của bạn: 123 456");
    await expect(page.getByText("Mã chưa đúng hoặc đã hết hạn.")).toBeVisible();
    await expect(boxes.nth(0)).toHaveValue("");
    expect(seen[0]).toEqual({ email: "nguoi-thu@example.test", code: "123456" });

    ok = true;
    await paste("654321");
    await expect(page).toHaveURL(/\/discover$/);
    expect(seen[1]?.code).toBe("654321");
  });

  test("mở link xác nhận ở tab khác (không có email trong phiên): chỉ nhắc mở email", async ({ page }) => {
    await gotoScreen(page, "/login?provider=nodemailer&type=email", "Đã gửi email");
    await expect(page.getByRole("heading", { name: "Mở email để vào" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Mã 6 số" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Dùng email khác" })).toHaveAttribute("href", "/login");
  });
});

/** Trả lỗi tRPC (định dạng batch + superjson) kèm mã miền ở `data.reason`. */
function trpcAgeError(reason: "AGE_REQUIRED" | "AGE_RESTRICTED", path: string) {
  const message = reason === "AGE_REQUIRED" ? "Cần khai năm sinh trước." : "Chưa đủ tuổi để đăng nội dung công khai.";
  return JSON.stringify([
    {
      error: {
        json: { message, code: -32003, data: { code: "FORBIDDEN", httpStatus: 403, path, reason, zodError: null } },
      },
    },
  ]);
}

test.describe("Lỗi tuổi từ máy chủ hiện sheet tại chỗ", () => {
  async function openProposalComment(page: Page): Promise<void> {
    const proposal = await e2eDb().proposal.findFirst({
      where: { status: { in: ["gathering", "voting"] } },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    test.skip(!proposal, "Seed chưa có đề xuất đang mở");
    await loginAs(page, "minhhoang");
    await gotoScreen(page, `/proposals/${proposal!.id}`, "Chi tiết đề xuất");
  }

  test("AGE_REQUIRED: hỏi năm sinh ngay tại màn đang đứng", async ({ page }) => {
    await openProposalComment(page);
    await page.route("**/api/trpc/proposal.comment*", (route) =>
      route.fulfill({ status: 403, contentType: "application/json", body: trpcAgeError("AGE_REQUIRED", "proposal.comment") }),
    );
    await page.getByRole("textbox", { name: "Bình luận" }).fill("Góp ý thử nghiệm");
    await page.getByRole("button", { name: "Gửi bình luận" }).click();

    const sheet = page.getByRole("dialog", { name: "Bạn sinh năm nào?" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("combobox", { name: "Năm sinh" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Xong" })).toBeDisabled();
    // Vẫn ở nguyên màn, nội dung đang gõ không mất.
    await expect(page).toHaveURL(/\/proposals\//);
    await sheet.getByRole("button", { name: "Đóng" }).click();
    await expect(page.getByRole("textbox", { name: "Bình luận" })).toHaveValue("Góp ý thử nghiệm");
  });

  test("AGE_RESTRICTED: lời giải thích nhẹ nhàng, vẫn học và lưu được", async ({ page }) => {
    await openProposalComment(page);
    await page.route("**/api/trpc/proposal.comment*", (route) =>
      route.fulfill({ status: 403, contentType: "application/json", body: trpcAgeError("AGE_RESTRICTED", "proposal.comment") }),
    );
    await page.getByRole("textbox", { name: "Bình luận" }).fill("Góp ý thử nghiệm");
    await page.getByRole("button", { name: "Gửi bình luận" }).click();

    const sheet = page.getByRole("dialog", { name: "Phần này mở khi bạn đủ 16 tuổi" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("vẫn học, đánh dấu mốc và lưu");
    await sheet.getByRole("button", { name: "Đã hiểu" }).click();
    await expect(sheet).toBeHidden();
  });
});
