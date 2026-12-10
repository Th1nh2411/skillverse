/**
 * Nhóm tuổi (D78). Chỉ lưu NHÓM (`users.age_band`), không bao giờ lưu năm sinh.
 * Người dưới 16 tuổi hoặc chưa khai tuổi không đăng nội dung CÔNG KHAI (bằng chứng video, bài viết, bình luận,
 * tin nhắn, đề xuất, đề nghị trao đổi) — vẫn xem, tự đánh dấu mốc, lưu, thả cảm xúc, báo cáo được.
 * Người dưới 16 tuổi không xuất hiện trong danh sách người dùng và không nhận tin nhắn.
 */
import type { Prisma } from "@skillverse/db";
import type { AgeBand } from "@skillverse/validation";
import { withTx, type Db } from "./db";
import { DomainError } from "./errors";

export type { AgeBand };

/** Tuổi tối thiểu để đăng công khai và tuổi trưởng thành — ranh giới của các nhóm trong CHECK users.age_band. */
const PUBLIC_MIN_AGE = 16;
const ADULT_AGE = 18;

/** Nhóm tuổi theo tuổi sẽ tròn trong năm hiện tại (chỉ biết năm sinh). */
export function computeAgeBand(birthYear: number, currentYear: number): AgeBand {
  const age = currentYear - birthYear;
  if (age >= ADULT_AGE) return "18p";
  if (age >= PUBLIC_MIN_AGE) return "16_17";
  return "u16";
}

/** Năm hiện tại theo giờ Việt Nam. */
export function currentYearVn(now: Date): number {
  return new Date(now.getTime() + 7 * 3_600_000).getUTCFullYear();
}

export function toAgeBand(v: string | null | undefined): AgeBand | null {
  return v === "u16" || v === "16_17" || v === "18p" ? v : null;
}

/** Điều kiện Prisma: KHÔNG thuộc nhóm dưới 16 (NULL = chưa khai vẫn được liệt kê). */
export const NOT_UNDER_16: Prisma.UserWhereInput = { OR: [{ ageBand: null }, { ageBand: { not: "u16" } }] };

/** Chặn đăng nội dung công khai theo nhóm tuổi. FORBIDDEN + reason AGE_REQUIRED (chưa khai) / AGE_RESTRICTED (dưới 16). */
export function assertAgeAllowsPublic(band: string | null | undefined): void {
  if (band == null) {
    throw new DomainError("FORBIDDEN", "Cho SkillVerse biết năm sinh của bạn trước khi đăng nội dung công khai.", "AGE_REQUIRED");
  }
  if (band === "u16") {
    throw new DomainError(
      "FORBIDDEN",
      "Bạn chưa đủ 16 tuổi nên chưa đăng nội dung công khai được. Bạn vẫn xem, tự đánh dấu mốc và lưu thoải mái.",
      "AGE_RESTRICTED",
    );
  }
}

/** Nạp nhóm tuổi của người dùng rồi kiểm tra quyền đăng công khai. */
export async function assertCanPublish(db: Db, userId: string): Promise<void> {
  const u = await db.user.findFirst({ where: { id: userId, deletedAt: null }, select: { ageBand: true } });
  if (!u) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
  assertAgeAllowsPublic(u.ageBand);
}

/** Người nhận tin nhắn / đề nghị phải không thuộc nhóm dưới 16. */
export async function assertCanReceiveContact(db: Db, userId: string): Promise<void> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { ageBand: true } });
  if (u?.ageBand === "u16") {
    throw new DomainError("FORBIDDEN", "Người này hiện không nhận tin nhắn.", "RECIPIENT_UNAVAILABLE");
  }
}

/**
 * Khai năm sinh MỘT LẦN: tính nhóm tuổi từ năm hiện tại và chỉ lưu nhóm. Đã khai → CONFLICT (AGE_ALREADY_SET)
 * để không lách giới hạn bằng cách khai lại.
 */
export async function setBirthYear(
  db: Db,
  p: { userId: string; year: number; now?: Date },
): Promise<{ ageBand: AgeBand; canPostPublic: boolean }> {
  const now = p.now ?? new Date();
  const currentYear = currentYearVn(now);
  if (!Number.isInteger(p.year) || p.year > currentYear || p.year < currentYear - 120) {
    throw new DomainError("BAD_REQUEST", "Năm sinh không hợp lệ.");
  }
  const band = computeAgeBand(p.year, currentYear);
  return withTx(db, async (tx) => {
    const r = await tx.user.updateMany({
      where: { id: p.userId, deletedAt: null, ageBand: null },
      data: { ageBand: band, ageConfirmedAt: now },
    });
    if (r.count === 0) {
      const u = await tx.user.findFirst({ where: { id: p.userId, deletedAt: null }, select: { ageBand: true } });
      if (!u) throw new DomainError("NOT_FOUND", "Không tìm thấy người dùng.");
      throw new DomainError("CONFLICT", "Bạn đã khai năm sinh rồi.", "AGE_ALREADY_SET");
    }
    return { ageBand: band, canPostPublic: band !== "u16" };
  });
}
