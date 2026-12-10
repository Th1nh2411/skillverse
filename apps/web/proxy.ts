/**
 * Proxy (Next 16, Node runtime): kiểm tra lạc quan để điều hướng.
 *  - Khách (chưa đăng nhập) xem được các màn công khai: trang chủ, khám phá, cây và chi tiết kỹ năng,
 *    hồ sơ công khai, trang mẹo, trang chia sẻ / thành tích. Mọi màn còn lại → /login?next=<đường dẫn đã lọc>.
 *  - Đã đăng nhập nhưng chưa onboarding → /onboarding (giữ `next`).
 *  - Đã đăng nhập mà vào /login → về `next` hoặc trang chính.
 * Quyền thật vẫn kiểm tra ở server (tRPC protectedProcedure).
 */
import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, sessionTokenFromCookies } from "@skillverse/api";
import { getPrisma } from "@skillverse/db";
import { loginHref, safeNext } from "@/lib/safe-next";

/** Chỉ dành cho người CHƯA đăng nhập (đã đăng nhập thì về trang chính). */
const AUTH_PREFIXES = ["/login"];
/** Mở cho mọi người, kể cả tài khoản chưa onboarding (liên kết chia sẻ phải luôn mở được). */
const OPEN_PREFIXES = ["/share", "/level-up", "/recap/s"];
/** Khách xem được. Mọi đường dẫn KHÔNG nằm trong danh sách này đều cần đăng nhập. */
const GUEST_PREFIXES = ["/home", "/discover", "/skills", "/u", "/tips"];
/** Ngoại lệ bên trong vùng công khai: tạo nội dung thì cần tài khoản. */
/** Trang mời vào tổ: khách mở được để thấy lời mời rồi đăng nhập quay lại (mọi thứ khác dưới /squads là riêng tư). */
const GUEST_ALLOW = [/^\/squads\/join\/[^/]+$/];
const GUEST_DENY = [/^\/skills\/propose(?:\/|$)/, /^\/skills\/[^/]+\/suggest(?:\/|$)/, /^\/tips\/new(?:\/|$)/, /^\/tips\/[^/]+\/edit(?:\/|$)/];

function matches(prefixes: string[], pathname: string): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function isGuestPath(pathname: string): boolean {
  if (pathname === "/") return true;
  if (matches(OPEN_PREFIXES, pathname) || matches(AUTH_PREFIXES, pathname)) return true;
  if (GUEST_ALLOW.some((re) => re.test(pathname))) return true;
  return matches(GUEST_PREFIXES, pathname) && !GUEST_DENY.some((re) => re.test(pathname));
}

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (matches(OPEN_PREFIXES, pathname)) return NextResponse.next();
  const token = sessionTokenFromCookies((name) => req.cookies.get(name)?.value);
  const user = token ? await getSessionUser(getPrisma(), token) : null;

  if (!user) {
    if (isGuestPath(pathname)) return NextResponse.next();
    return NextResponse.redirect(new URL(loginHref(`${pathname}${search}`), req.url));
  }
  if (!user.onboarded) {
    if (pathname === "/onboarding" || pathname.startsWith("/onboarding/")) return NextResponse.next();
    const next = safeNext(matches(AUTH_PREFIXES, pathname) ? req.nextUrl.searchParams.get("next") : `${pathname}${search}`);
    const url = new URL("/onboarding", req.url);
    if (next !== "/" && next !== "/home") url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  if (matches(AUTH_PREFIXES, pathname)) {
    return NextResponse.redirect(new URL(safeNext(req.nextUrl.searchParams.get("next")), req.url));
  }
  if (pathname === "/onboarding") return NextResponse.redirect(new URL("/", req.url));
  return NextResponse.next();
}

export const config = {
  // Bỏ qua API (tự kiểm tra quyền), ảnh chia sẻ /og, file tĩnh và tài nguyên PWA.
  matcher: ["/((?!api/|og/|og$|_next/|favicon\\.ico|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|sw\\.js|icons/|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|woff2?)$).*)"],
};
