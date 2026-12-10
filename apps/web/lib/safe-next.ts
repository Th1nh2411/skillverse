/**
 * Tham số `next` sau khi đăng nhập: CHỈ đường dẫn nội bộ, đã kiểm tra, không mang dữ liệu cá nhân.
 * - Phải bắt đầu bằng "/" (không "//", không "\"), chỉ gồm ký tự an toàn của đường dẫn.
 * - Bỏ toàn bộ query, trừ vài khóa vô hại có giá trị dạng slug (vd. /proof/new?skill=nhom-lua).
 * Không hợp lệ → trả `fallback`.
 */
const PATH_RE = /^\/[A-Za-z0-9\-._~/]*$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const QUERY_ALLOW = ["skill", "kind"];
const MAX_LEN = 200;

export function safeNext(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_LEN) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  const q = value.indexOf("?");
  const hash = value.indexOf("#");
  const end = Math.min(q === -1 ? value.length : q, hash === -1 ? value.length : hash);
  const path = value.slice(0, end);
  if (!PATH_RE.test(path) || path.includes("/../") || path.endsWith("/..")) return fallback;
  // Không quay lại chính màn đăng nhập hay API.
  if (path === "/login" || path.startsWith("/login/") || path.startsWith("/api/")) return fallback;
  if (q === -1) return path;
  const kept = new URLSearchParams();
  const search = new URLSearchParams(value.slice(q + 1, hash === -1 || hash < q ? undefined : hash));
  for (const key of QUERY_ALLOW) {
    const v = search.get(key);
    if (v && SLUG_RE.test(v)) kept.set(key, v);
  }
  const qs = kept.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Đường dẫn màn đăng nhập kèm `next` đã lọc (bỏ `next` khi là trang chủ). */
export function loginHref(next: unknown): string {
  const n = safeNext(next, "/");
  return n === "/" || n === "/home" ? "/login" : `/login?next=${encodeURIComponent(n)}`;
}
