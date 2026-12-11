import { expect, test, type APIRequestContext } from "@playwright/test";
import { expectBasicA11y, expectNoPersonalDataInUrl } from "./helpers/a11y";
import { loginAs } from "./helpers/auth";
import { expectNotFoundPage, gotoScreen } from "./helpers/nav";
import { devToken, trpcMutation, trpcQuery } from "./helpers/trpc";

/**
 * Giai đoạn 4 — tổ đội (D108–D110). Seed bật cờ `groups` và có tổ "Tổ nút dây" (that-nut-day):
 * minhhoang là chủ tổ, quocbao và ducanh là thành viên. Test tự dọn (rời tổ, bật lại cờ) để chạy lại được.
 */
const SQUAD_NAME = "Tổ nút dây";
type Mine = { items: { id: string; name: string }[] };
type Detail = { id: string; inviteCode: string; members: { handle: string; displayName: string; canCheer: boolean; isMe: boolean }[] };

async function seedSquad(request: APIRequestContext): Promise<{ token: string; squad: Detail }> {
  const token = await devToken(request, "minhhoang");
  const mine = await trpcQuery(request, token, "squad.mine");
  test.skip(mine.status !== 200, "Cờ groups đang tắt hoặc chưa có squad.mine");
  const item = (mine.data as Mine).items.find((s) => s.name === SQUAD_NAME);
  expect(item, `Seed phải có tổ "${SQUAD_NAME}"`).toBeTruthy();
  const get = await trpcQuery(request, token, "squad.get", { id: item!.id });
  expect(get.status, get.raw.slice(0, 300)).toBe(200);
  return { token, squad: get.data as Detail };
}

test.describe("Tổ đội", () => {
  test("danh sách và chi tiết: thành viên, mục tiêu tuần, hoạt động; người ngoài không xem được", async ({ page, request }) => {
    const { squad } = await seedSquad(request);
    await loginAs(page, "minhhoang");
    await gotoScreen(page, "/squads", "Tổ đội");
    await expect(page.getByRole("heading", { level: 1, name: "Tổ đội" })).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    const card = page.locator(`[data-squad="${squad.id}"]`);
    await expect(card).toContainText(SQUAD_NAME);
    await expect(card.locator("[data-goal]")).toBeVisible();
    // Thẻ có ảnh đại diện từng thành viên (bạn đồng hành nếu có); tên nằm trong nhãn truy cập.
    await expect(card.locator("[data-squad-members]")).toHaveAttribute("data-squad-members", String(squad.members.length));
    await expect(card.getByRole("img", { name: new RegExp(`^${squad.members.length} trên \\d+ người: `) })).toBeVisible();
    await expectBasicA11y(page, "Tổ đội (danh sách)");

    await card.click();
    await expect(page).toHaveURL(new RegExp(`/squads/${squad.id}$`));
    await expect(page.getByRole("heading", { level: 1, name: SQUAD_NAME })).toBeVisible();
    await expect(page.locator("[data-member]")).toHaveCount(squad.members.length);
    await expect(page.getByRole("region", { name: "Mục tiêu tuần này" }).locator("[data-goal]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Mời bạn vào tổ" })).toBeVisible();
    await expectBasicA11y(page, "Tổ đội (chi tiết)");

    // Chủ tổ có đổi tên / đổi link / cất tổ; ai cũng có "Rời tổ".
    await page.getByRole("button", { name: "Tùy chọn tổ" }).click();
    const menu = page.getByRole("dialog", { name: SQUAD_NAME });
    for (const name of ["Đổi tên", "Đổi link mời", "Rời tổ", "Cất tổ đi"]) await expect(menu.getByRole("button", { name })).toBeVisible();
    await menu.getByRole("button", { name: "Rời tổ" }).click();
    await expect(page.getByRole("dialog", { name: "Rời tổ?" })).toContainText("người vào sớm nhất sẽ thành chủ tổ mới");
    await page.getByRole("dialog", { name: "Rời tổ?" }).getByRole("button", { name: "Thôi" }).click();

    // Liên kết từ thông báo đẩy vẫn mở đúng trang.
    await gotoScreen(page, `/squads/${squad.id}?src=push`, "Tổ đội (từ thông báo đẩy)");
    await expect(page.getByRole("heading", { level: 1, name: SQUAD_NAME })).toBeVisible();

    // Người ngoài tổ: cùng màn "không tìm thấy".
    await loginAs(page, "thuha");
    const res = await page.goto(`/squads/${squad.id}`);
    await expectNotFoundPage(page, res);
  });

  test("cổ vũ một đồng đội", async ({ page, request }) => {
    const { squad } = await seedSquad(request);
    const target = squad.members.find((m) => !m.isMe && m.canCheer);
    test.skip(!target, "Hôm nay minhhoang đã dùng hết lượt cổ vũ (chạy lại trên cùng DB)");
    await loginAs(page, "minhhoang");
    await gotoScreen(page, `/squads/${squad.id}`, "Tổ đội (chi tiết)");
    await page.getByRole("button", { name: `Cổ vũ ${target!.displayName}` }).click();
    await expect(page.getByText(`Đã cổ vũ ${target!.displayName}`)).toBeVisible();
  });

  test("lời mời: khách thấy lời mời đăng nhập, người đã đăng nhập xem trước rồi vào tổ", async ({ page, request }) => {
    const { squad } = await seedSquad(request);
    const path = `/squads/join/${squad.inviteCode}`;
    await gotoScreen(page, path, "Lời mời vào tổ (khách)");
    expectNoPersonalDataInUrl(page.url());
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
    await expect(page.getByRole("heading", { level: 1, name: "Bạn được mời vào một tổ đội" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Đăng nhập để xem" })).toHaveAttribute("href", new RegExp(`^/login\\?next=${encodeURIComponent(path)}$`));
    await expectBasicA11y(page, "Lời mời vào tổ (khách)");

    const joiner = await devToken(request, "thuha");
    try {
      await loginAs(page, "thuha");
      await gotoScreen(page, path, "Lời mời vào tổ");
      await expect(page.getByRole("heading", { level: 1, name: SQUAD_NAME })).toBeVisible();
      await expect(page.locator('[data-invite="open"]')).toBeVisible();
      await expectBasicA11y(page, "Lời mời vào tổ");
      await page.getByRole("button", { name: "Vào tổ" }).click();
      await expect(page).toHaveURL(new RegExp(`/squads/${squad.id}$`));
      await expect(page.locator('[data-member="thuha"]')).toBeVisible();

      // Mở lại lời mời khi đã là thành viên.
      await gotoScreen(page, path, "Lời mời vào tổ (đã là thành viên)");
      await expect(page.getByRole("link", { name: "Mở tổ của bạn" })).toHaveAttribute("href", `/squads/${squad.id}`);
    } finally {
      await trpcMutation(request, joiner, "squad.leave", { squadId: squad.id });
    }

    // Mã không tồn tại → lời nhắn thân thiện, không lộ gì thêm.
    await gotoScreen(page, "/squads/join/khong-co-ma-nay-0000", "Lời mời hỏng");
    await expect(page.getByText("Lời mời này không còn dùng được")).toBeVisible();
  });

  test("tắt cờ groups: lối vào biến mất và /squads thành màn không tìm thấy; bật lại thì có", async ({ page, request }) => {
    await seedSquad(request);
    const editor = await devToken(request, "bientap");
    const off = await trpcMutation(request, editor, "admin.setFeature", { key: "groups", value: false });
    expect(off.status, off.raw.slice(0, 300)).toBe(200);
    try {
      await loginAs(page, "minhhoang");
      await gotoScreen(page, "/profile", "Hồ sơ");
      await expect(page.locator("[data-squads-entry]")).toHaveCount(0);
      await gotoScreen(page, "/skills/that-nut-day", "Chi tiết kỹ năng");
      await expect(page.locator("[data-squads-entry]")).toHaveCount(0);
      const res = await page.goto("/squads");
      await expectNotFoundPage(page, res);
    } finally {
      const on = await trpcMutation(request, editor, "admin.setFeature", { key: "groups", value: true });
      expect(on.status, on.raw.slice(0, 300)).toBe(200);
    }
    await gotoScreen(page, "/profile", "Hồ sơ");
    await expect(page.locator('[data-squads-entry="profile"]')).toBeVisible();
    await gotoScreen(page, "/skills/that-nut-day", "Chi tiết kỹ năng");
    await expect(page.locator('[data-squads-entry="skill-mine"]')).toBeVisible();
  });

  test("quản trị: tab Tính năng có hai công tắc và hai chỉ báo đăng nhập", async ({ page }) => {
    await loginAs(page, "bientap");
    await gotoScreen(page, "/admin?tab=features", "Quản trị — Tính năng");
    await expect(page.getByRole("switch", { name: "Tổ đội" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("switch", { name: "Xác minh số điện thoại" })).toBeVisible();
    await expect(page.locator('[data-feature="zalo_login"]')).toBeVisible();
    await expect(page.locator('[data-feature="facebook_login"]')).toBeVisible();
    await expectBasicA11y(page, "Quản trị — Tính năng");
  });
});
