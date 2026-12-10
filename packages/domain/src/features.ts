/**
 * Cờ tính năng (D108) — `app_config.features`. Mọi thứ của Giai đoạn 4 nằm sau cờ và MẶC ĐỊNH TẮT; DB cũ chưa có
 * dòng cấu hình cũng coi như tắt hết (không ném lỗi) để tắt cờ = đúng hành vi trước đây.
 */
import { Prisma } from "@skillverse/db";
import type { EditableFeature } from "@skillverse/validation";
import type { Db } from "./db";
import { DomainError } from "./errors";

export type StoredFeatures = Record<EditableFeature, boolean>;

const OFF: StoredFeatures = { groups: false, phone_verification: false };

export async function getStoredFeatures(db: Db): Promise<StoredFeatures> {
  const row = await db.appConfig.findUnique({ where: { key: "features" } });
  const v = (row?.value ?? {}) as Record<string, unknown>;
  return { groups: v.groups === true, phone_verification: v.phone_verification === true };
}

export async function isFeatureOn(db: Db, key: EditableFeature): Promise<boolean> {
  return (await getStoredFeatures(db))[key];
}

/** Tính năng đang tắt → PRECONDITION_FAILED + reason FEATURE_DISABLED. */
export async function assertFeature(db: Db, key: EditableFeature): Promise<void> {
  if (!(await isFeatureOn(db, key))) {
    throw new DomainError("PRECONDITION_FAILED", "Tính năng này chưa mở.", "FEATURE_DISABLED");
  }
}

/** admin.setFeature — chỉ biên tập viên. Gộp vào JSON hiện có bằng một câu lệnh nguyên tử. */
export async function setFeature(
  db: Db,
  p: { editorId: string; key: EditableFeature; value: boolean },
): Promise<StoredFeatures> {
  const editor = await db.user.findUnique({ where: { id: p.editorId }, select: { isEditor: true, deletedAt: true } });
  if (!editor?.isEditor || editor.deletedAt) throw new DomainError("FORBIDDEN", "Chỉ biên tập viên được thực hiện.");
  if (!(p.key in OFF)) throw new DomainError("BAD_REQUEST", "Cờ tính năng không hợp lệ.");
  const patch = JSON.stringify({ [p.key]: p.value });
  await db.$executeRaw(Prisma.sql`
    INSERT INTO app_config (key, value) VALUES ('features', ${JSON.stringify({ ...OFF, [p.key]: p.value })}::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = app_config.value || ${patch}::jsonb`);
  return getStoredFeatures(db);
}
