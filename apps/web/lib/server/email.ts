/**
 * Gửi email đăng nhập: MỘT email chứa cả magic link và mã 6 số (D81) — người mở email ở thiết bị / trình duyệt khác
 * (vd. trình duyệt trong app Facebook, Zalo) gõ mã thay vì bấm link.
 * EMAIL_SERVER trống → in link + mã ra console server (dev local).
 */
import { createTransport } from "nodemailer";

export type LoginEmail = {
  identifier: string;
  url: string;
  /** Mã 6 số và số phút hiệu lực (bỏ trống → email chỉ có link). */
  code?: string | null;
  codeTtlMinutes?: number;
  server?: string;
  from?: string;
};

/** Mã hiển thị dạng "123 456" cho dễ đọc; người dùng gõ có hay không có khoảng trắng đều được. */
export function formatCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export async function sendMagicLink(params: LoginEmail) {
  const { identifier, url, code } = params;
  const ttl = params.codeTtlMinutes ?? 10;
  const server = params.server ?? process.env.EMAIL_SERVER;
  if (!server) {
    console.info(`\n[auth] Link đăng nhập cho ${identifier}:\n${url}\n${code ? `[auth] Mã đăng nhập (${ttl} phút): ${code}\n` : ""}`);
    return;
  }
  const { host } = new URL(url);
  const transport = createTransport(server);
  const codeText = code ? `Mã đăng nhập của bạn: ${formatCode(code)} (hiệu lực ${ttl} phút)\n\nHoặc mở link sau` : "Mở link sau";
  const codeHtml = code
    ? `<p style="margin:0 0 4px">Mã đăng nhập của bạn:</p>
<p style="margin:0 0 4px;font-size:32px;font-weight:700;letter-spacing:6px;font-family:ui-monospace,Menlo,Consolas,monospace;color:#1f4d36">${formatCode(code)}</p>
<p style="margin:0 0 20px;color:#5b6b62;font-size:14px">Nhập mã này vào màn hình đăng nhập. Mã có hiệu lực ${ttl} phút.</p>
<p style="margin:0 0 8px">Hoặc bấm nút dưới đây trên chính thiết bị này:</p>`
    : "";
  const result = await transport.sendMail({
    to: identifier,
    from: params.from ?? process.env.EMAIL_FROM,
    subject: code ? `${formatCode(code)} là mã đăng nhập SkillVerse` : `Đăng nhập SkillVerse`,
    text: `Đăng nhập vào ${host}\n\n${codeText} để đăng nhập (hiệu lực 24 giờ):\n${url}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.\n`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1a2b22">
<p>Đăng nhập vào <strong>SkillVerse</strong>.</p>
${codeHtml}
<p><a href="${url}" style="display:inline-block;padding:12px 20px;background:#1f4d36;color:#fff;border-radius:8px;text-decoration:none">Đăng nhập</a></p>
<p style="color:#5b6b62;font-size:14px">Link có hiệu lực 24 giờ. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>
</div>`,
  });
  const failed = [...(result.rejected ?? []), ...(result.pending ?? [])].filter(Boolean);
  if (failed.length) throw new Error("Không gửi được email đăng nhập");
}

// ---------------------------------------------------------------------------
// Email gọi lại (D90): thông báo hoạt động + bản tin tuần, do /api/cron gửi từ hộp thư đi.
// ---------------------------------------------------------------------------

/** Dạng email mà `runCron({ email })` của @skillverse/api giao cho sender (giữ cục bộ để file này không phụ thuộc domain). */
export type AppEmail = { to: string; subject: string; text: string; html: string; headers: Record<string, string> };

const poolFor = (server: string) => createTransport({ url: server, pool: true, maxConnections: 2 });
let pooled: { server: string; transport: ReturnType<typeof poolFor> } | undefined;

/**
 * Gửi một email ứng dụng qua cùng cấu hình SMTP với email đăng nhập (EMAIL_SERVER / EMAIL_FROM).
 * EMAIL_SERVER trống → in ra console server (dev local), coi như đã gửi. Lỗi SMTP → ném để hộp thư đi thử lại.
 * Dùng một kết nối SMTP gộp (pool) cho cả lô của một lượt cron.
 */
export async function sendAppEmail(msg: AppEmail): Promise<void> {
  const server = process.env.EMAIL_SERVER;
  if (!server) {
    console.info(`\n[email] Tới ${msg.to}\n[email] Tiêu đề: ${msg.subject}\n${msg.text}\n`);
    return;
  }
  if (pooled?.server !== server) pooled = { server, transport: poolFor(server) };
  const result = await pooled.transport.sendMail({
    to: msg.to,
    from: process.env.EMAIL_FROM,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
    headers: msg.headers,
  });
  if ((result.rejected ?? []).filter(Boolean).length) throw new Error("SMTP từ chối người nhận");
}
