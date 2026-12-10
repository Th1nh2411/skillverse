/**
 * POST /api/cron — tác vụ định kỳ (hết hạn bằng chứng chờ quá lâu, gán lại / bù người duyệt, đóng đấu 1v1,
 * đóng đề xuất hết hạn, hồi uy tín tuần, dọn dữ liệu tạm).
 * Bảo vệ bằng CRON_SECRET: header `Authorization: Bearer <secret>` hoặc `x-cron-secret`.
 * Gọi bởi .github/workflows/cron.yml MỖI GIỜ (D76). Mọi hạn tính theo thời gian nên tần suất không ảnh hưởng kết quả.
 * runCron chạy MỘT truy vấn rẻ "có gì đến hạn không?" trước; không có việc → trả ngay `{ ok: true, idle: true }`.
 */
import { NextResponse } from "next/server";
import { cronIdle, runCron, verifyCronSecret } from "@skillverse/api";
import { getPrisma } from "@skillverse/db";
import { sendAppEmail } from "@/lib/server/email";

export const dynamic = "force-dynamic";
// nodemailer (SMTP) và web-push cần Node runtime, không chạy trên Edge.
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!verifyCronSecret(req.headers, process.env.CRON_SECRET)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const startedAt = Date.now();
  // D90–D92: cuối lượt, cron gom + gửi email gọi lại (SMTP) và xả hộp thư đi web push (VAPID, tự tắt khi chưa cấu hình).
  const jobs = await runCron(getPrisma(), { email: { send: sendAppEmail } });
  const ok = Object.values(jobs).every((j) => j.ok);
  return NextResponse.json({ ok, idle: cronIdle(jobs), tookMs: Date.now() - startedAt, jobs }, { status: ok ? 200 : 500 });
}
