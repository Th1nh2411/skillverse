/**
 * Auth.js v5: Google + email magic link (+ Facebook, Zalo khi có khóa — D113), adapter tự viết (packages/api), session strategy "database".
 * Cookie phiên chứa nguyên auth_sessions.session_token; app di động dùng cùng token làm Bearer.
 *
 * D81 — hai đường đăng nhập bổ sung KHÔNG đi qua chuyển hướng của Auth.js nhưng dùng chung adapter + auth_sessions:
 *  - mã 6 số: email magic link kèm luôn mã; kiểm mã ở POST /api/auth/email-code;
 *  - Google One Tap: POST /api/auth/one-tap xác minh ID token (chỉ cần AUTH_GOOGLE_ID).
 *
 * D113 / D114 — Facebook (`AUTH_FACEBOOK_ID/SECRET`) và Zalo (`AUTH_ZALO_ID/SECRET`) tự bật khi có đủ khóa. Cả hai KHÔNG
 * lấy email: tài khoản tạo ra không có email nên không bao giờ tự liên kết với tài khoản khác theo email chưa xác minh.
 * Cấu hình provider nằm ở packages/api (auth/providers.ts); provider Zalo CHƯA kiểm chứng với tài liệu chính thức.
 */
import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Facebook from "next-auth/providers/facebook";
import Google from "next-auth/providers/google";
import Nodemailer from "next-auth/providers/nodemailer";
import {
  allowLoginEmail,
  createAuthAdapter,
  facebookProviderOptions,
  googleOneTapClientId,
  issueEmailCode,
  loginMethodForProvider,
  loginProviderFlags,
  recordLoginComplete,
  SESSION_MAX_AGE_SECONDS,
  zaloProvider,
} from "@skillverse/api";
import { getPrisma } from "@skillverse/db";
import { sendMagicLink } from "@/lib/server/email";

const providers: Provider[] = [];

if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) {
  providers.push(Google({ allowDangerousEmailAccountLinking: false }));
}

const facebookOptions = facebookProviderOptions();
if (facebookOptions) providers.push(Facebook(facebookOptions));

const zalo = zaloProvider();
if (zalo) providers.push(zalo);

providers.push(
  Nodemailer({
    // Khi EMAIL_SERVER trống, sendMagicLink in link ra console nên server ở đây chỉ là giá trị giữ chỗ.
    server: process.env.EMAIL_SERVER || "smtp://localhost:25",
    from: process.env.EMAIL_FROM || "SkillVerse <no-reply@example.com>",
    async sendVerificationRequest({ identifier, url, provider, request }) {
      const db = getPrisma();
      const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || null;
      // Giới hạn số email đăng nhập theo email + IP (app_config.rate_limits). Vượt → Auth.js báo lỗi về /login?error=...
      if (!(await allowLoginEmail(db, { email: identifier, ip }))) {
        throw new Error("Quá nhiều yêu cầu gửi email đăng nhập");
      }
      // Cùng một email chứa cả link và mã 6 số (chỉ lưu HMAC của mã).
      const { code, ttlMinutes } = await issueEmailCode(db, { email: identifier });
      await sendMagicLink({ identifier, url, code, codeTtlMinutes: ttlMinutes, from: provider.from });
    },
  }),
);

/** Có bật đăng nhập Google không (UI dùng để ẩn/hiện nút). */
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

/**
 * Có bật đăng nhập Facebook / Zalo không (D113) — UI ẩn / hiện nút: `signIn("facebook")`, `signIn("zalo")`.
 * Cùng giá trị với `app.features().facebook_login / zalo_login`.
 */
export const facebookEnabled = loginProviderFlags().facebook;
export const zaloEnabled = loginProviderFlags().zalo;

/**
 * Client ID cho Google One Tap (công khai, không phải bí mật) — null khi chưa cấu hình AUTH_GOOGLE_ID.
 * Server component có thể truyền thẳng xuống client; hoặc client đọc NEXT_PUBLIC_GOOGLE_CLIENT_ID (phải cùng giá trị).
 */
export const googleClientId = googleOneTapClientId();

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: createAuthAdapter(getPrisma()),
  providers,
  session: { strategy: "database", maxAge: SESSION_MAX_AGE_SECONDS },
  trustHost: true,
  pages: {
    signIn: "/login",
    // Auth.js nối thêm "?provider=nodemailer&type=email" → /login hiện trạng thái "kiểm tra email".
    verifyRequest: "/login",
    // Auth.js nối thêm "?error=<Mã>".
    error: "/login",
  },
  callbacks: {
    // /api/auth/session chỉ trả tối thiểu: KHÔNG lộ session_token (cookie httpOnly) hay email.
    session({ session, user }) {
      return {
        expires: session.expires,
        user: { id: user.id, name: user.name, image: user.image },
      } as unknown as typeof session;
    },
  },
  events: {
    // Analytics tự lưu (D80): login_complete theo phương thức cho magic link ("email"), Google OAuth ("google"),
    // Facebook ("facebook") và Zalo ("zalo").
    // Mã 6 số / One Tap ghi ở route riêng. recordLoginComplete không bao giờ ném lỗi.
    async signIn({ user, account, isNewUser }) {
      if (!user.id) return;
      await recordLoginComplete(getPrisma(), {
        userId: user.id,
        method: loginMethodForProvider(account?.provider),
        isNewUser: Boolean(isNewUser),
      });
    },
  },
});
