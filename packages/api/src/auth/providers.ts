/**
 * Đăng nhập Zalo + Facebook (D113, D114) cho Auth.js — cấu hình provider dựng ở đây (thuần, test được), apps/web/auth.ts
 * chỉ việc gắn vào. Cả hai TỰ BẬT khi có đủ cặp khóa môi trường (`AUTH_ZALO_ID/SECRET`, `AUTH_FACEBOOK_ID/SECRET`).
 *
 * Nguyên tắc chung:
 * - KHÔNG lấy, không lưu email từ hai nhà cung cấp này: Zalo không trả email, email của Facebook không đảm bảo đã xác
 *   minh. Tài khoản tạo ra không có email (users.email = null) nên không bao giờ tự liên kết / chiếm tài khoản theo email.
 * - Không lưu ảnh đại diện của họ (URL có hạn, lại phải nới CSP cho CDN bên ngoài) và không lưu access token.
 *
 * ZALO — CHƯA KIỂM CHỨNG với tài liệu chính thức (developers.zalo.me chỉ hiển thị bằng JavaScript, không đọc tự động
 * được lúc viết). Hình dạng dưới đây theo tài liệu Social API v4 đã biết: xem docs/DEPLOY.md mục "Đăng nhập Zalo".
 */
import { createHmac } from "node:crypto";
import { customFetch } from "@auth/core";
import type { OAuthConfig, OAuthUserConfig } from "@auth/core/providers";
import type { FacebookProfile } from "@auth/core/providers/facebook";
import type { LoginMethod } from "./login";

type Env = Record<string, string | undefined>;

/** Phương thức đăng nhập nào đang bật — CHỈ theo biến môi trường (UI dùng để ẩn / hiện nút). */
export function loginProviderFlags(env: Env = process.env): { google: boolean; facebook: boolean; zalo: boolean } {
  return {
    google: Boolean(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET),
    facebook: Boolean(env.AUTH_FACEBOOK_ID && env.AUTH_FACEBOOK_SECRET),
    zalo: Boolean(env.AUTH_ZALO_ID && env.AUTH_ZALO_SECRET),
  };
}

/** `account.provider` của Auth.js → `props.method` của sự kiện login_complete. */
export function loginMethodForProvider(provider: string | null | undefined): LoginMethod {
  return provider === "google" || provider === "facebook" || provider === "zalo" ? provider : "email";
}

/** Hồ sơ tối thiểu đưa cho adapter: không email, không ảnh. */
export type SocialProfile = { id: string; name: string | null; email: null; image: null };

function cleanName(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : null;
}

// ---------------------------------------------------------------------------
// Zalo (OAuth 2.0 + PKCE, Social API v4) — CHƯA KIỂM CHỨNG
// ---------------------------------------------------------------------------

export const ZALO_AUTHORIZATION_URL = "https://oauth.zaloapp.com/v4/permission";
export const ZALO_TOKEN_URL = "https://oauth.zaloapp.com/v4/access_token";
export const ZALO_USERINFO_URL = "https://graph.zalo.me/v2.0/me?fields=id,name";

export type ZaloProfile = { id?: string | number; name?: string; error?: number | string; message?: string };

/** Hồ sơ Zalo → hồ sơ tối thiểu. `id` là id theo ứng dụng (mỗi app một id khác nhau cho cùng một người). */
export function zaloProfile(raw: ZaloProfile): SocialProfile {
  if (raw.error !== undefined && Number(raw.error) !== 0) throw new Error(`Zalo userinfo lỗi ${raw.error}`);
  if (raw.id === undefined || raw.id === null || String(raw.id) === "") throw new Error("Zalo userinfo thiếu id");
  return { id: String(raw.id), name: cleanName(raw.name), email: null, image: null };
}

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

function formParams(body: unknown): URLSearchParams {
  if (body instanceof URLSearchParams) return body;
  return new URLSearchParams(typeof body === "string" ? body : "");
}

/**
 * `fetch` thay thế cho bước đổi mã lấy token của Auth.js. Zalo lệch chuẩn OAuth 2.0 ở ba chỗ nên phải dịch hai chiều:
 * - gửi: khóa bí mật đi trong header `secret_key` (không phải client_secret trong thân), id ứng dụng tên là `app_id`;
 * - nhận: lỗi vẫn trả HTTP 200 kèm `error` → đổi thành 400 chuẩn OAuth; thiếu `token_type`, `expires_in` là chuỗi.
 * Mọi request khác đi thẳng qua `fetch` thường.
 */
export function createZaloTokenFetch(o: { appId: string; appSecret: string; fetchImpl?: FetchLike }): FetchLike {
  const doFetch = o.fetchImpl ?? fetch;
  return async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(ZALO_TOKEN_URL)) return doFetch(input, init);
    const sent = formParams(init?.body);
    const body = new URLSearchParams({ app_id: o.appId, grant_type: "authorization_code", code: sent.get("code") ?? "" });
    const verifier = sent.get("code_verifier");
    if (verifier) body.set("code_verifier", verifier);
    const res = await doFetch(ZALO_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", secret_key: o.appSecret },
      body,
      signal: init?.signal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const headers = { "Content-Type": "application/json" };
    if (typeof json.access_token !== "string" || !json.access_token) {
      const detail = [json.error_name, json.error_description, json.error_reason].filter((v) => typeof v === "string").join(" — ");
      return new Response(JSON.stringify({ error: "invalid_grant", error_description: detail || `Zalo từ chối (mã ${String(json.error ?? res.status)})` }), {
        status: 400,
        headers,
      });
    }
    const expires = Number(json.expires_in);
    return new Response(
      JSON.stringify({ access_token: json.access_token, token_type: "bearer", ...(Number.isFinite(expires) && expires > 0 ? { expires_in: expires } : {}) }),
      { status: 200, headers },
    );
  };
}

/** Gọi Social API lấy id + tên. Token đi trong header `access_token`, kèm `appsecret_proof` (HMAC-SHA256 của token bằng khóa bí mật). */
export async function fetchZaloProfile(o: { accessToken: string; appSecret: string; fetchImpl?: FetchLike }): Promise<ZaloProfile> {
  const res = await (o.fetchImpl ?? fetch)(ZALO_USERINFO_URL, {
    headers: {
      access_token: o.accessToken,
      appsecret_proof: createHmac("sha256", o.appSecret).update(o.accessToken).digest("hex"),
    },
  });
  return (await res.json()) as ZaloProfile;
}

/** Provider Zalo cho Auth.js; null khi thiếu khóa (tính năng tắt). */
export function zaloProvider(env: Env = process.env, fetchImpl?: FetchLike): OAuthConfig<ZaloProfile> | null {
  const appId = env.AUTH_ZALO_ID;
  const appSecret = env.AUTH_ZALO_SECRET;
  if (!appId || !appSecret) return null;
  return {
    id: "zalo",
    name: "Zalo",
    type: "oauth",
    clientId: appId,
    clientSecret: appSecret,
    // Zalo gọi client_id là `app_id`; Auth.js tự thêm redirect_uri, state, code_challenge (S256).
    authorization: { url: ZALO_AUTHORIZATION_URL, params: { app_id: appId, scope: "" } },
    checks: ["pkce", "state"],
    client: { token_endpoint_auth_method: "client_secret_post" },
    token: { url: ZALO_TOKEN_URL },
    userinfo: {
      url: ZALO_USERINFO_URL,
      async request({ tokens }: { tokens: { access_token?: string } }) {
        return fetchZaloProfile({ accessToken: tokens.access_token ?? "", appSecret, fetchImpl });
      },
    },
    profile: zaloProfile,
    [customFetch]: createZaloTokenFetch({ appId, appSecret, fetchImpl }),
    style: { bg: "#0068ff", text: "#fff" },
  };
}

// ---------------------------------------------------------------------------
// Facebook (provider có sẵn của Auth.js, chỉnh để KHÔNG xin / không nhận email, ảnh)
// ---------------------------------------------------------------------------

export const FACEBOOK_USERINFO_URL = "https://graph.facebook.com/me?fields=id,name";

export function facebookProfile(raw: Pick<FacebookProfile, "id"> & { name?: unknown }): SocialProfile {
  if (!raw.id) throw new Error("Facebook userinfo thiếu id");
  return { id: String(raw.id), name: cleanName(raw.name), email: null, image: null };
}

/**
 * Tùy chọn truyền cho `Facebook(...)` của Auth.js: chỉ xin `public_profile`, chỉ đọc id + tên. null khi thiếu khóa.
 * (`allowDangerousEmailAccountLinking` để mặc định false; đằng nào hồ sơ cũng không mang email.)
 */
export function facebookProviderOptions(env: Env = process.env): OAuthUserConfig<FacebookProfile> | null {
  if (!env.AUTH_FACEBOOK_ID || !env.AUTH_FACEBOOK_SECRET) return null;
  return {
    clientId: env.AUTH_FACEBOOK_ID,
    clientSecret: env.AUTH_FACEBOOK_SECRET,
    authorization: { params: { scope: "public_profile" } },
    userinfo: {
      url: FACEBOOK_USERINFO_URL,
      async request({ tokens }: { tokens: { access_token?: string } }) {
        const res = await fetch(FACEBOOK_USERINFO_URL, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
        return res.json();
      },
    },
    profile: facebookProfile,
  };
}
