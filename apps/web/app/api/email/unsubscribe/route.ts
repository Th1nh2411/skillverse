/**
 * Hủy nhận email một chạm (D89) — hoạt động khi CHƯA đăng nhập, xác thực bằng token ký trong `?t=`.
 *  - POST  /api/email/unsubscribe?t=…            → hủy ngay. Đây là đích của header `List-Unsubscribe` +
 *          `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058): Gmail / Yahoo tự POST khi người dùng bấm
 *          "Hủy đăng ký" trong hộp thư. Cũng là đích của nút trên trang xác nhận.
 *  - POST  …&resubscribe=1                       → nhận lại (nút "Nhận lại" sau khi hủy nhầm).
 *  - GET   /api/email/unsubscribe?t=…            → trang xác nhận tối giản với MỘT nút. GET không tự đổi gì vì bộ quét
 *          link của hộp thư / phần mềm bảo mật mở trước mọi link trong email — nếu GET hủy luôn thì người dùng bị hủy
 *          nhận mà không hề bấm.
 * Token mờ (không chứa email / handle), không có hạn. Token sai → cùng một trang lỗi, không lộ thông tin gì.
 * Không cần kiểm tra Origin: POST không dùng cookie, quyền nằm trọn trong token.
 */
import { setEmailSubscription, type UnsubscribeKind } from "@skillverse/domain";
import { verifyUnsubscribeToken } from "@skillverse/api";
import { getPrisma } from "@skillverse/db";
import { unsubscribeToken } from "@skillverse/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LABEL: Record<UnsubscribeKind, string> = {
  activity: "email thông báo hoạt động (duyệt video, lưu mẹo, bình luận)",
  digest: "bản tin tuần theo kỹ năng",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function page(title: string, body: string, status = 200): Response {
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>${esc(title)} · SkillVerse</title>
<style>:root{color-scheme:dark}body{margin:0;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;background:#0e1611;color:#f1eee4;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center}
h1{font-size:22px;margin:0}p{margin:0;color:#a9b5a6;max-width:34ch}form{margin:0}button,a.btn{display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:0 24px;border:0;border-radius:16px;background:#e9a23b;color:#1a1406;font:700 15px system-ui,sans-serif;cursor:pointer;text-decoration:none}
button.ghost{background:transparent;color:#f1eee4;border:1px solid #3a4a3f}button:focus-visible,a:focus-visible{outline:2px solid #e9a23b;outline-offset:3px}a{color:#e9a23b}</style></head>
<body>${body}</body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}

function invalid(): Response {
  return page(
    "Link không còn dùng được",
    `<h1>Link không còn dùng được</h1><p>Bạn vẫn có thể bật / tắt email trong phần cài đặt thông báo của ứng dụng.</p><a class="btn" href="/">Mở SkillVerse</a>`,
    400,
  );
}

function read(req: Request): { token: string; userId: string; kind: UnsubscribeKind; resubscribe: boolean } | null {
  const url = new URL(req.url);
  const parsed = unsubscribeToken.safeParse(url.searchParams.get("t") ?? "");
  if (!parsed.success) return null;
  const v = verifyUnsubscribeToken(parsed.data);
  return v ? { token: parsed.data, ...v, resubscribe: url.searchParams.get("resubscribe") === "1" } : null;
}

export function GET(req: Request) {
  const t = read(req);
  if (!t) return invalid();
  return page(
    "Hủy nhận email",
    `<h1>Hủy nhận email?</h1><p>Bạn sẽ không còn nhận ${esc(LABEL[t.kind])} từ SkillVerse. Thông báo trong ứng dụng vẫn như cũ.</p>
<form method="post" action="/api/email/unsubscribe?t=${esc(t.token)}"><button type="submit">Hủy nhận</button></form>`,
  );
}

export async function POST(req: Request) {
  const t = read(req);
  if (!t) return invalid();
  // RFC 8058: thân POST của hộp thư là "List-Unsubscribe=One-Click"; nút trên trang gửi form rỗng.
  const body = await req.text().catch(() => "");
  const method = body.includes("List-Unsubscribe=One-Click") ? "one_click" : "page";
  await setEmailSubscription(getPrisma(), { userId: t.userId, kind: t.kind, subscribed: t.resubscribe, method });
  if (t.resubscribe) {
    return page("Đã bật lại", `<h1>Đã bật lại</h1><p>Bạn sẽ tiếp tục nhận ${esc(LABEL[t.kind])}.</p><a class="btn" href="/">Mở SkillVerse</a>`);
  }
  return page(
    "Đã hủy nhận",
    `<h1>Đã hủy nhận</h1><p>Bạn sẽ không còn nhận ${esc(LABEL[t.kind])}. Đổi ý lúc nào cũng được trong cài đặt thông báo.</p>
<form method="post" action="/api/email/unsubscribe?t=${esc(t.token)}&amp;resubscribe=1"><button type="submit" class="ghost">Bấm nhầm? Nhận lại</button></form>
<a href="/">Mở SkillVerse</a>`,
  );
}
