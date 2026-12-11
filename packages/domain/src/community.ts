/**
 * Mật độ cộng đồng (Giai đoạn 2): thành viên sáng lập (D84), gợi ý phản hồi cho người duyệt (D85),
 * quy tắc ngắn ngay tại chỗ đăng (D86). Mọi nội dung chữ đọc từ app_config — sửa không cần triển khai lại.
 */
import { RULES_CONTEXTS, type RulesContext } from "@skillverse/validation";
import { getConfig, type CommunityRules, type ReviewPresets } from "./config";
import type { Db } from "./db";
import { DomainError } from "./errors";
import { USER_SUMMARY_SELECT, type UserSummary } from "./userSummary";

export type { RulesContext };

function cleanLines(v: unknown, max: number): string[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => (typeof x === "string" && x.trim() ? [x.trim()] : [])).slice(0, max);
}

/** Gợi ý một chạm cho phiếu duyệt (`app_config.review_presets`): "một điểm tốt" và "một mẹo". */
export async function getReviewFeedbackPresets(db: Db): Promise<ReviewPresets> {
  const cfg = await getConfig<Partial<ReviewPresets>>(db, "review_presets");
  return { praise: cleanLines(cfg.praise, 12), tip: cleanLines(cfg.tip, 12) };
}

export type CommunityRulesView = {
  context: RulesContext;
  /** 3–5 dòng ngắn (tối đa 5). */
  rules: string[];
  /** Người xem đã đọc quy tắc lúc nào (null = chưa / là khách) → UI hiện đầy đủ một lần rồi thu gọn. */
  ackAt: Date | null;
};

/** Quy tắc cho một ngữ cảnh đăng (`app_config.community_rules`). Công khai; `ackAt` theo người xem. */
export async function getCommunityRules(
  db: Db,
  p: { context: RulesContext; viewerId?: string | null },
): Promise<CommunityRulesView> {
  if (!RULES_CONTEXTS.includes(p.context)) throw new DomainError("BAD_REQUEST", "Ngữ cảnh không hợp lệ.");
  const cfg = await getConfig<CommunityRules>(db, "community_rules");
  const viewer = p.viewerId
    ? await db.user.findFirst({ where: { id: p.viewerId, deletedAt: null }, select: { rulesAckAt: true } })
    : null;
  return { context: p.context, rules: cleanLines(cfg[p.context], 5), ackAt: viewer?.rulesAckAt ?? null };
}

/** Ghi nhận người dùng đã đọc quy tắc. Idempotent: lần đầu đặt mốc thời gian, các lần sau giữ nguyên. */
export async function ackRules(db: Db, p: { userId: string; now?: Date }): Promise<{ rulesAckAt: Date }> {
  const now = p.now ?? new Date();
  await db.user.updateMany({ where: { id: p.userId, deletedAt: null, rulesAckAt: null }, data: { rulesAckAt: now } });
  const u = await db.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { rulesAckAt: true } });
  if (!u?.rulesAckAt) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  return { rulesAckAt: u.rulesAckAt };
}

/**
 * Gắn / gỡ nhãn "Thành viên sáng lập" (chỉ biên tập viên). Nhãn dành cho tài khoản THẬT của đội ngũ và những người
 * dùng đầu tiên — gieo mật độ trung thực, không có tài khoản giả.
 */
export type FoundingMember = UserSummary & { userId: string; createdAt: Date };

/** admin.foundingMembers — những tài khoản đang mang nhãn "Thành viên sáng lập" (chỉ biên tập viên), theo handle. */
export async function listFoundingMembers(
  db: Db,
  p: { editorId: string; limit?: number },
): Promise<{ items: FoundingMember[]; total: number }> {
  const editor = await db.user.findUnique({ where: { id: p.editorId }, select: { isEditor: true, deletedAt: true } });
  if (!editor?.isEditor || editor.deletedAt) throw new DomainError("FORBIDDEN", "Chỉ biên tập viên được thực hiện.");
  const where = { isFounding: true, deletedAt: null };
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { handle: "asc" },
      take: Math.min(Math.max(p.limit ?? 200, 1), 500),
      select: { id: true, createdAt: true, ...USER_SUMMARY_SELECT },
    }),
    db.user.count({ where }),
  ]);
  return { items: rows.map(({ id, ...u }) => ({ ...u, userId: id })), total };
}

export async function setFounding(
  db: Db,
  p: { editorId: string; userId?: string; handle?: string; value: boolean },
): Promise<{ userId: string; handle: string; isFounding: boolean }> {
  const editor = await db.user.findUnique({ where: { id: p.editorId }, select: { isEditor: true, deletedAt: true } });
  if (!editor?.isEditor || editor.deletedAt) throw new DomainError("FORBIDDEN", "Chỉ biên tập viên được thực hiện.");
  if (!p.userId && !p.handle) throw new DomainError("BAD_REQUEST", "Thiếu người dùng.");
  const target = await db.user.findFirst({
    where: { ...(p.userId ? { id: p.userId } : { handle: p.handle }), deletedAt: null },
    select: { id: true },
  });
  if (!target) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  const u = await db.user.update({
    where: { id: target.id },
    data: { isFounding: p.value },
    select: { id: true, handle: true, isFounding: true },
  });
  return { userId: u.id, handle: u.handle, isFounding: u.isFounding };
}
