/**
 * Ảnh / clip của "mẹo nhanh" (D82) ở tầng api: cấp URL upload, xác minh object sau upload, ký URL xem.
 * - Khóa object: `tips/img/<uuid>-<hmac>.<ext>`, `tips/clip/…`, `tips/poster/…` — không chứa dữ liệu cá nhân;
 *   HMAC(userId, loại) để server xác minh đúng người đã xin URL (không cần bảng tạm), giống video bằng chứng (D58).
 * - Giới hạn: ảnh / ảnh bìa theo app_config.tip_limits, clip theo app_config.media_limits (chung với bằng chứng).
 * - Xem: mẹo là nội dung CÔNG KHAI nên mọi người (kể cả khách) nhận URL GET đã ký của mẹo đang hiển thị.
 *   Bucket vẫn private; URL sống tối đa TIP_MEDIA_URL_TTL_S và được ký theo mốc giờ tròn để trình duyệt cache được.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@skillverse/db";
import {
  DomainError,
  assertCanUploadTipMedia,
  getConfig,
  getTipLimits,
  type FeedItem,
  type MediaLimits,
  type SavedItem,
  type SkillDetail,
  type TipLimits,
  type TipMediaRef,
  type TipView,
} from "@skillverse/domain";
import type { TipMediaInput, TipMediaKind, TipUploadKind } from "@skillverse/validation";
import type { SessionUser } from "./context";
import { recorderHint, UPLOAD_URL_TTL_S } from "./media";
import type { Storage } from "./storage";

/** Thời hạn URL xem media của mẹo (giây) — tham số kỹ thuật. URL còn hiệu lực ít nhất một nửa khoảng này. */
export const TIP_MEDIA_URL_TTL_S = 2 * 3600;
const SIGN_WINDOW_MS = (TIP_MEDIA_URL_TTL_S / 2) * 1000;

const PREFIX: Record<TipUploadKind, string> = { image: "tips/img", clip: "tips/clip", poster: "tips/poster" };
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};
const KEY_RE = /^(tips\/(?:img|clip|poster))\/([0-9a-f-]{36})-([0-9a-f]{24})\.([a-z0-9]{2,5})$/;

function keySig(userId: string, kind: TipUploadKind, id: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Thiếu AUTH_SECRET");
  return createHmac("sha256", secret).update(`tip-upload:${kind}:${userId}:${id}`).digest("hex").slice(0, 24);
}

/** Khóa mới cho một file của mẹo — không chứa id / handle người dùng. */
export function newTipMediaKey(userId: string, kind: TipUploadKind, contentType: string): string {
  const id = randomUUID();
  return `${PREFIX[kind]}/${id}-${keySig(userId, kind, id)}.${EXT[contentType] ?? "bin"}`;
}

/** Khóa có đúng loại và do chính `userId` xin URL upload? */
export function isTipMediaKeyOwnedBy(key: string, userId: string, kind: TipUploadKind): boolean {
  const m = KEY_RE.exec(key);
  if (!m || m[1] !== PREFIX[kind]) return false;
  const expected = Buffer.from(keySig(userId, kind, m[2]!));
  const got = Buffer.from(m[3]!);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

function invalid(message: string): never {
  throw new DomainError("BAD_REQUEST", message, "TIP_MEDIA_INVALID");
}

const baseType = (contentType: string) => contentType.split(";")[0]!.trim().toLowerCase();

type Rule = { types: string[]; maxMb: number; label: string };
function ruleFor(kind: TipUploadKind, limits: TipLimits, clip: MediaLimits): Rule {
  return kind === "clip"
    ? { types: clip.allowed_types, maxMb: clip.max_mb, label: "Clip" }
    : { types: limits.image_types, maxMb: limits.max_image_mb, label: "Ảnh" };
}

type Ctx = { db: PrismaClient; storage: Storage; user: SessionUser };

/** Giới hạn cho màn soạn mẹo (đọc từ app_config). */
export async function getTipComposerLimits(db: PrismaClient) {
  const [limits, clip] = await Promise.all([getTipLimits(db), getConfig<MediaLimits>(db, "media_limits")]);
  return {
    image: { maxMb: limits.max_image_mb, maxBytes: limits.max_image_mb * 1024 * 1024, allowedTypes: limits.image_types },
    clip: {
      maxMb: clip.max_mb,
      maxBytes: clip.max_mb * 1024 * 1024,
      maxSeconds: clip.max_seconds,
      allowedTypes: clip.allowed_types,
      /** Cùng gợi ý máy quay với proof.limits (D75) — UI không cần gọi hai truy vấn. */
      recorder: recorderHint(clip),
    },
    maxPerDay: limits.max_per_day,
    editWindowHours: limits.edit_window_hours,
  };
}

/**
 * tip.presignMedia: URL PUT có thời hạn. Kiểm tra quyền đăng (tuổi, xử phạt), tần suất, loại và dung lượng file.
 * Client PUT đúng header `Content-Type` rồi gửi `key` trong tip.create.
 */
export async function createTipUpload(ctx: Ctx, input: { kind: TipUploadKind; contentType: string; sizeBytes: number }) {
  const { limits, clip } = await assertCanUploadTipMedia(ctx.db, { userId: ctx.user.id });
  const rule = ruleFor(input.kind, limits, clip);
  const contentType = baseType(input.contentType);
  if (!rule.types.includes(contentType)) invalid(`${rule.label} phải thuộc loại: ${rule.types.join(", ")}.`);
  const maxBytes = rule.maxMb * 1024 * 1024;
  if (input.sizeBytes > maxBytes) invalid(`${rule.label} tối đa ${rule.maxMb} MB.`);
  const key = newTipMediaKey(ctx.user.id, input.kind, contentType);
  return {
    kind: input.kind,
    key,
    uploadUrl: await ctx.storage.presignPut(key, contentType, UPLOAD_URL_TTL_S),
    method: "PUT" as const,
    headers: { "Content-Type": contentType },
    expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_S * 1000),
    maxBytes,
    maxSeconds: input.kind === "clip" ? clip.max_seconds : null,
  };
}

async function verifyObject(ctx: Ctx, key: string, kind: TipUploadKind, rule: Rule): Promise<void> {
  if (!isTipMediaKeyOwnedBy(key, ctx.user.id, kind)) invalid("File không hợp lệ. Hãy tải lên lại.");
  const head = await ctx.storage.head(key);
  if (!head) invalid("Chưa tải file lên xong.");
  const contentType = baseType(head.contentType ?? "");
  if (head.size <= 0 || head.size > rule.maxMb * 1024 * 1024 || !rule.types.includes(contentType)) {
    await ctx.storage.delete(key).catch(() => undefined);
    invalid(`${rule.label} phải thuộc loại ${rule.types.join(", ")} và tối đa ${rule.maxMb} MB.`);
  }
}

/**
 * Trước tip.create: khóa thuộc đúng người và đúng loại, object đã tồn tại và nằm trong giới hạn (object sai bị xóa),
 * clip không dài quá media_limits.max_seconds (theo thời lượng client đo, như bằng chứng).
 */
export async function verifyUploadedTipMedia(ctx: Ctx, media: TipMediaInput): Promise<{ kind: TipMediaKind; key: string; posterKey: string | null }> {
  const [limits, clip] = await Promise.all([getTipLimits(ctx.db), getConfig<MediaLimits>(ctx.db, "media_limits")]);
  await verifyObject(ctx, media.key, media.kind, ruleFor(media.kind, limits, clip));
  if (media.kind === "clip" && media.durationS !== undefined && media.durationS > clip.max_seconds) {
    await ctx.storage.delete(media.key).catch(() => undefined);
    invalid(`Clip tối đa ${clip.max_seconds} giây.`);
  }
  if (media.posterKey) await verifyObject(ctx, media.posterKey, "poster", ruleFor("poster", limits, clip));
  return { kind: media.kind, key: media.key, posterKey: media.posterKey ?? null };
}

// ---------------------------------------------------------------------------
// Ký URL xem
// ---------------------------------------------------------------------------

export type SignedTipMedia = { kind: TipMediaKind; url: string; posterUrl: string | null; expiresAt: Date };

function signingDate(now = Date.now()): Date {
  return new Date(Math.floor(now / SIGN_WINDOW_MS) * SIGN_WINDOW_MS);
}

function signKey(storage: Storage, key: string, at: Date): Promise<string> {
  return storage.presignGet(key, TIP_MEDIA_URL_TTL_S, { signingDate: at });
}

export async function signTipMedia(storage: Storage, media: TipMediaRef | null): Promise<SignedTipMedia | null> {
  if (!media) return null;
  const at = signingDate();
  const [url, posterUrl] = await Promise.all([signKey(storage, media.key, at), media.posterKey ? signKey(storage, media.posterKey, at) : null]);
  return { kind: media.kind, url, posterUrl, expiresAt: new Date(at.getTime() + TIP_MEDIA_URL_TTL_S * 1000) };
}

/** Mẹo trả cho client: khóa object được thay bằng URL ký. */
export async function signTip(storage: Storage, tip: TipView) {
  return { ...tip, media: await signTipMedia(storage, tip.media) };
}

export async function signTipList(storage: Storage, r: { items: TipView[]; nextCursor: string | null }) {
  return { items: await Promise.all(r.items.map((t) => signTip(storage, t))), nextCursor: r.nextCursor };
}

/** Feed (home.feed / feed.public): ký media của item kind = "tip"; item khác giữ nguyên (`tip: null`). */
export async function signFeed(storage: Storage, r: { items: FeedItem[]; nextCursor: string | null }) {
  const items = await Promise.all(
    r.items.map(async (it) => ({ ...it, tip: it.tip ? { ...it.tip, media: await signTipMedia(storage, it.tip.media) } : null })),
  );
  return { items, nextCursor: r.nextCursor };
}

/** save.list: ảnh thu nhỏ của mẹo đã lưu (ảnh, hoặc ảnh bìa của clip; clip không có ảnh bìa → url null). */
export async function signSaved(storage: Storage, r: { items: SavedItem[]; nextCursor: string | null }) {
  const at = signingDate();
  const items = await Promise.all(
    r.items.map(async (it) => {
      if (it.targetType !== "post") return it;
      const tip = it.post.tip;
      const thumb = tip?.thumb ? { kind: tip.thumb.kind, url: tip.thumb.key ? await signKey(storage, tip.thumb.key, at) : null } : null;
      return { ...it, post: { ...it.post, tip: tip ? { ...tip, thumb } : null } };
    }),
  );
  return { items, nextCursor: r.nextCursor };
}

export async function signSkillDetail(storage: Storage, d: SkillDetail) {
  return { ...d, topTips: await Promise.all(d.topTips.map((t) => signTip(storage, t))) };
}
