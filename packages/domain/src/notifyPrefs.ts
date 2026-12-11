/**
 * D89: tùy chọn nhận thông báo (email hoạt động, bản tin tuần, web push, giờ yên lặng).
 * Không có hàng `notification_prefs` = mọi thứ mặc định (bật hết, giờ yên lặng theo `push_rules.quiet_hours`).
 */
import type { Prisma } from "@skillverse/db";
import { recordEvent } from "./analytics";
import { withTx, type Db } from "./db";

/** Giờ yên lặng theo giờ Việt Nam (UTC+7, không đổi giờ mùa). start_hour = end_hour → không có giờ yên lặng. */
export type QuietHours = { start_hour: number; end_hour: number };

export type NotificationPrefsView = {
  emailActivity: boolean;
  emailDigest: boolean;
  pushEnabled: boolean;
  /** null = đang dùng mặc định của hệ thống (xem `defaultQuietHours`). */
  quietHours: { startHour: number; endHour: number } | null;
  /** Giờ yên lặng mặc định hiện hành (app_config.push_rules.quiet_hours) để UI hiển thị. */
  defaultQuietHours: { startHour: number; endHour: number };
  timezone: "Asia/Ho_Chi_Minh";
  /** Tài khoản có địa chỉ email không (tài khoản Zalo / Facebook thì không — UI ẩn công tắc email). Không bao giờ trả địa chỉ. */
  hasEmail: boolean;
};

export type UnsubscribeKind = "activity" | "digest";

const VN_OFFSET_MS = 7 * 3_600_000;
const HOUR_MS = 3_600_000;
const FALLBACK_QUIET: QuietHours = { start_hour: 22, end_hour: 7 };

const validHour = (h: unknown): h is number => typeof h === "number" && Number.isInteger(h) && h >= 0 && h <= 23;

/** Đọc giá trị jsonb thành QuietHours (null nếu sai dạng). */
export function parseQuietHours(v: unknown): QuietHours | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return validHour(o.start_hour) && validHour(o.end_hour) ? { start_hour: o.start_hour, end_hour: o.end_hour } : null;
}

/** Giờ (0–23) theo giờ Việt Nam của một thời điểm. */
export function vnHour(at: Date): number {
  return new Date(at.getTime() + VN_OFFSET_MS).getUTCHours();
}

/** `at` có nằm trong giờ yên lặng không (khoảng [start, end), được phép vắt qua nửa đêm). */
export function inQuietHours(at: Date, q: QuietHours): boolean {
  if (q.start_hour === q.end_hour) return false;
  const h = vnHour(at);
  return q.start_hour < q.end_hour ? h >= q.start_hour && h < q.end_hour : h >= q.start_hour || h < q.end_hour;
}

/** Thời điểm sớm nhất ≥ `at` nằm ngoài giờ yên lặng (chính `at` nếu đang ngoài giờ yên lặng). */
export function nextAllowedTime(at: Date, q: QuietHours): Date {
  if (!inQuietHours(at, q)) return at;
  const local = new Date(at.getTime() + VN_OFFSET_MS);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  let end = dayStart + q.end_hour * HOUR_MS;
  if (end <= local.getTime()) end += 24 * HOUR_MS;
  return new Date(end - VN_OFFSET_MS);
}

async function defaultQuiet(db: Db): Promise<QuietHours> {
  const row = await db.appConfig.findUnique({ where: { key: "push_rules" } });
  return parseQuietHours((row?.value as { quiet_hours?: unknown } | null)?.quiet_hours) ?? FALLBACK_QUIET;
}

const camel = (q: QuietHours) => ({ startHour: q.start_hour, endHour: q.end_hour });

/** user.notificationPrefs — tùy chọn của chính người dùng. */
export async function getNotificationPrefs(db: Db, p: { userId: string }): Promise<NotificationPrefsView> {
  const [row, dq, user] = await Promise.all([
    db.notificationPrefs.findUnique({ where: { userId: p.userId } }),
    defaultQuiet(db),
    db.user.findUnique({ where: { id: p.userId }, select: { email: true } }),
  ]);
  const own = parseQuietHours(row?.quietHours);
  return {
    emailActivity: row?.emailActivity ?? true,
    emailDigest: row?.emailDigest ?? true,
    pushEnabled: row?.pushEnabled ?? true,
    quietHours: own ? camel(own) : null,
    defaultQuietHours: camel(dq),
    timezone: "Asia/Ho_Chi_Minh",
    hasEmail: Boolean(user?.email),
  };
}

/**
 * user.updateNotificationPrefs — chỉ đổi các trường được truyền. `quietHours: null` = quay về mặc định hệ thống.
 * Tắt một loại email ở đây cũng được ghi là `email_unsubscribe` (method = settings) để đo tỷ lệ hủy nhận.
 */
export async function updateNotificationPrefs(
  db: Db,
  p: {
    userId: string;
    emailActivity?: boolean;
    emailDigest?: boolean;
    pushEnabled?: boolean;
    quietHours?: { startHour: number; endHour: number } | null;
    now?: Date;
  },
): Promise<NotificationPrefsView> {
  const now = p.now ?? new Date();
  await withTx(db, async (tx) => {
    const before = await tx.notificationPrefs.findUnique({ where: { userId: p.userId } });
    const quiet =
      p.quietHours === undefined
        ? undefined
        : p.quietHours === null
          ? null
          : { start_hour: p.quietHours.startHour, end_hour: p.quietHours.endHour };
    const data = {
      ...(p.emailActivity !== undefined ? { emailActivity: p.emailActivity } : {}),
      ...(p.emailDigest !== undefined ? { emailDigest: p.emailDigest } : {}),
      ...(p.pushEnabled !== undefined ? { pushEnabled: p.pushEnabled } : {}),
      updatedAt: now,
    };
    // quietHours = null (về mặc định): cột jsonb được đặt NULL bằng câu SQL riêng ngay bên dưới.
    await tx.notificationPrefs.upsert({
      where: { userId: p.userId },
      update: { ...data, ...(quiet ? { quietHours: quiet as Prisma.InputJsonValue } : {}) },
      create: { userId: p.userId, ...data, ...(quiet ? { quietHours: quiet as Prisma.InputJsonValue } : {}) },
    });
    if (quiet === null) await tx.$executeRaw`UPDATE notification_prefs SET quiet_hours = NULL WHERE user_id = ${p.userId}::uuid`;
    for (const [kind, was, next] of [
      ["activity", before?.emailActivity ?? true, p.emailActivity],
      ["digest", before?.emailDigest ?? true, p.emailDigest],
    ] as const) {
      if (was && next === false) await recordEvent(tx, { name: "email_unsubscribe", userId: p.userId, props: { kind, method: "settings" }, now });
    }
  });
  return getNotificationPrefs(db, { userId: p.userId });
}

/**
 * Hủy (hoặc nhận lại) một loại email qua link trong email — không cần đăng nhập; người gọi (tầng api) đã xác minh
 * token ký. Idempotent: chỉ ghi `email_unsubscribe` khi thật sự chuyển từ bật sang tắt.
 */
export async function setEmailSubscription(
  db: Db,
  p: { userId: string; kind: UnsubscribeKind; subscribed: boolean; method: "one_click" | "page"; now?: Date },
): Promise<{ changed: boolean }> {
  const now = p.now ?? new Date();
  return withTx(db, async (tx) => {
    const user = await tx.user.findUnique({ where: { id: p.userId }, select: { id: true } });
    if (!user) return { changed: false };
    const before = await tx.notificationPrefs.findUnique({ where: { userId: p.userId } });
    const field = p.kind === "activity" ? "emailActivity" : "emailDigest";
    const was = before?.[field] ?? true;
    if (was === p.subscribed) return { changed: false };
    await tx.notificationPrefs.upsert({
      where: { userId: p.userId },
      update: { [field]: p.subscribed, updatedAt: now },
      create: { userId: p.userId, [field]: p.subscribed, updatedAt: now },
    });
    if (!p.subscribed) {
      await recordEvent(tx, { name: "email_unsubscribe", userId: p.userId, props: { kind: p.kind, method: p.method }, now });
    }
    return { changed: true };
  });
}

/** Giờ yên lặng hiệu lực của nhiều người một lúc (tùy chọn riêng, không có thì mặc định). */
export async function loadPushPrefs(
  db: Db,
  userIds: string[],
  fallback: QuietHours,
): Promise<Map<string, { pushEnabled: boolean; quiet: QuietHours }>> {
  const rows = userIds.length
    ? await db.notificationPrefs.findMany({ where: { userId: { in: userIds } }, select: { userId: true, pushEnabled: true, quietHours: true } })
    : [];
  const byId = new Map(rows.map((r) => [r.userId, r]));
  return new Map(
    userIds.map((id) => {
      const r = byId.get(id);
      return [id, { pushEnabled: r?.pushEnabled ?? true, quiet: parseQuietHours(r?.quietHours) ?? fallback }];
    }),
  );
}
