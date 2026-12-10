import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "./root";

export { appRouter, type AppRouter } from "./root";
export { clientIpFromHeaders, createContext, createContextFromHeaders, type Context, type SessionUser } from "./context";
export { createCallerFactory } from "./trpc";
export { createAuthAdapter } from "./auth/adapter";
export { generateUniqueHandle, handleBase } from "./auth/handle";
export {
  SESSION_COOKIE,
  SECURE_SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  createSessionFor,
  devLogin,
  devLoginEnabled,
  getSessionUser,
  sessionTokenFromCookies,
  sessionTokenFromHeaders,
} from "./auth/session";

export { recordLoginComplete, signInWithVerifiedEmail, startSession, type LoginMethod, type LoginSuccess } from "./auth/login";
export {
  EMAIL_CODE_LENGTH,
  allowLoginEmail,
  generateEmailCode,
  hashEmailCode,
  issueEmailCode,
  normalizeEmail,
  verifyEmailCode,
  type EmailCodeError,
  type VerifyEmailCodeResult,
} from "./auth/emailCode";
export {
  GOOGLE_ISSUERS,
  GoogleTokenError,
  allowOneTap,
  googleOneTapClientId,
  signInWithGoogleIdentity,
  verifyGoogleIdToken,
  type GoogleIdentity,
  type GoogleSignInResult,
} from "./auth/googleOneTap";

/** Kiểu input/output của mọi procedure — UI dùng: `RouterOutputs["profile"]["me"]`. */
export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export {
  S3Storage,
  getStorage,
  s3EnvFromProcess,
  newProofMediaKey,
  isProofMediaKeyOwnedBy,
  type Storage,
  type S3Env,
} from "./storage";
export { canViewProofMedia, createProofUpload, verifyUploadedProofMedia, proofMediaUrl, UPLOAD_URL_TTL_S, VIEW_URL_TTL_S } from "./media";
export {
  TIP_MEDIA_URL_TTL_S,
  createTipUpload,
  isTipMediaKeyOwnedBy,
  newTipMediaKey,
  signTipMedia,
  verifyUploadedTipMedia,
  type SignedTipMedia,
} from "./tipMedia";
export { runCron, cronIdle, cleanupProofMedia, cleanupTipMedia, verifyCronSecret, CRON_JOBS, type CronReport, type RunCronOptions } from "./cron";
export { PublicReadLimiter, publicReadLimiter, type PublicReadDecision } from "./publicRateLimit";
export { createWebPushSender, flushPushNow, getPushSender, shouldFlushPushAfter, vapidFromEnv, type VapidConfig } from "./push";
export { appBaseUrl, signUnsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from "./unsubscribe";
export {
  FACEBOOK_USERINFO_URL,
  ZALO_AUTHORIZATION_URL,
  ZALO_TOKEN_URL,
  ZALO_USERINFO_URL,
  createZaloTokenFetch,
  facebookProfile,
  facebookProviderOptions,
  fetchZaloProfile,
  loginMethodForProvider,
  loginProviderFlags,
  zaloProfile,
  zaloProvider,
  type SocialProfile,
  type ZaloProfile,
} from "./auth/providers";
export {
  DEFAULT_SMS_BODY,
  createConsoleSms,
  createHttpSms,
  getSmsProvider,
  phoneKeysFor,
  phoneSecretFromEnv,
  renderSmsBody,
  smsFromEnv,
  type HttpSmsConfig,
} from "./sms";
