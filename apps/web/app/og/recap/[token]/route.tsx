/**
 * Ảnh OG 1200x630 cho thẻ tổng kết: /og/recap/<token>
 * Công khai (proxy bỏ qua /og). Mã sai / đã thu hồi → 404. Dữ liệu duy nhất về người là tên hiển thị.
 */
import { DomainError, getRecapShareCard } from "@skillverse/domain";
import { getPrisma } from "@skillverse/db";
import { recapShareCardInput } from "@skillverse/validation";
import { renderRecapCard } from "../../_lib/recap-card";

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const parsed = recapShareCardInput.safeParse({ token: (await ctx.params).token });
  if (!parsed.success) return new Response("Not found", { status: 404 });
  try {
    const card = await getRecapShareCard(getPrisma(), { token: parsed.data.token });
    return await renderRecapCard(card, card.user.displayName);
  } catch (e) {
    if (e instanceof DomainError && e.code === "NOT_FOUND") return new Response("Not found", { status: 404 });
    throw e;
  }
}
