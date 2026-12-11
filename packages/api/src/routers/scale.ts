/**
 * Giai đoạn 4 (D108–D115) — mọi thứ ở đây nằm sau cờ `app_config.features` và MẶC ĐỊNH TẮT:
 * cờ tính năng cho UI, tổ đội 2–5 người theo kỹ năng, xác thực số điện thoại ở lần đăng công khai đầu tiên.
 * Cờ tắt → thủ tục squad.* / phone.start / phone.verify trả PRECONDITION_FAILED (`data.reason = FEATURE_DISABLED`).
 */
import { TRPCError } from "@trpc/server";
import {
  archiveSquad,
  createSquad,
  DomainError,
  getPhoneStatus,
  getSquad,
  getSquadInvitePreview,
  getStoredFeatures,
  joinSquad,
  leaveSquad,
  listMySquads,
  renameSquad,
  rotateSquadInvite,
  sendSquadCheer,
  startPhoneVerification,
  verifyPhoneCode,
  type PhoneKeys,
} from "@skillverse/domain";
import {
  phoneStartInput,
  phoneVerifyInput,
  squadCheerInput,
  squadCreateInput,
  squadGetInput,
  squadIdInput,
  squadJoinInput,
  squadRenameInput,
  type FeatureFlags,
} from "@skillverse/validation";
import { loginProviderFlags } from "../auth/providers";
import type { Context } from "../context";
import { getSmsProvider, phoneKeysFor, phoneSecretFromEnv } from "../sms";
import { protectedProcedure, publicProcedure, router } from "../trpc";

export const appInfoRouter = router({
  /**
   * CÔNG KHAI. Cờ hiệu lực cho UI: { groups, phone_verification, zalo_login, facebook_login }.
   * `groups` / `phone_verification` do biên tập viên bật (admin.setFeature); hai cờ đăng nhập tự bật khi server có đủ
   * khóa AUTH_ZALO_* / AUTH_FACEBOOK_*.
   */
  features: publicProcedure.query(async ({ ctx }): Promise<FeatureFlags> => {
    const [stored, login] = [await getStoredFeatures(ctx.db), loginProviderFlags()];
    return { ...stored, zalo_login: login.zalo, facebook_login: login.facebook };
  }),
});

export const squadRouter = router({
  /**
   * Tạo tổ cho một kỹ năng; người tạo là chủ tổ. Trả { id, inviteCode }.
   * Lỗi: FORBIDDEN AGE_REQUIRED / AGE_RESTRICTED / PHONE_REQUIRED (hoặc đang bị xử phạt), CONFLICT SQUAD_SKILL_TAKEN
   * (đã có tổ ở kỹ năng này) / SQUAD_LIMIT (đã ở đủ số tổ).
   */
  create: protectedProcedure
    .input(squadCreateInput)
    .mutation(({ ctx, input }) => createSquad(ctx.db, { userId: ctx.user.id, skillId: input.skillId, name: input.name })),

  /**
   * Xem trước tổ theo mã mời (trước khi bấm "Vào tổ"): { id, name, skill, memberCount, maxMembers, full, alreadyMember,
   * members: tóm tắt hồ sơ }. Mã sai / đã đổi / tổ đã lưu trữ → NOT_FOUND (SQUAD_INVITE_INVALID).
   */
  invitePreview: protectedProcedure
    .input(squadJoinInput)
    .query(({ ctx, input }) => getSquadInvitePreview(ctx.db, { userId: ctx.user.id, inviteCode: input.inviteCode })),

  /**
   * Vào tổ bằng mã mời. Trả { squadId, alreadyMember }. Lỗi như `create`, thêm NOT_FOUND SQUAD_INVITE_INVALID và
   * CONFLICT SQUAD_FULL.
   */
  join: protectedProcedure
    .input(squadJoinInput)
    .mutation(({ ctx, input }) => joinSquad(ctx.db, { userId: ctx.user.id, inviteCode: input.inviteCode })),

  /** Rời tổ. Chủ tổ rời → chuyển quyền cho người vào sớm nhất; không còn ai → tổ tự lưu trữ. Trả { left, ownerTransferred, archived }. */
  leave: protectedProcedure
    .input(squadIdInput)
    .mutation(({ ctx, input }) => leaveSquad(ctx.db, { userId: ctx.user.id, squadId: input.squadId })),

  /** Đổi tên tổ (chỉ chủ tổ). Trả { id, name }. */
  rename: protectedProcedure
    .input(squadRenameInput)
    .mutation(({ ctx, input }) => renameSquad(ctx.db, { userId: ctx.user.id, squadId: input.squadId, name: input.name })),

  /** Lưu trữ tổ (chỉ chủ tổ) — tổ biến mất với mọi thành viên. Trả { archived: true }. */
  archive: protectedProcedure
    .input(squadIdInput)
    .mutation(({ ctx, input }) => archiveSquad(ctx.db, { userId: ctx.user.id, squadId: input.squadId })),

  /** Đổi mã mời (chỉ chủ tổ) — liên kết cũ hết hiệu lực ngay. Trả { inviteCode }. */
  rotateInvite: protectedProcedure
    .input(squadIdInput)
    .mutation(({ ctx, input }) => rotateSquadInvite(ctx.db, { userId: ctx.user.id, squadId: input.squadId })),

  /**
   * Các tổ tôi đang ở: { items: [{ id, name, skill, role, memberCount, maxMembers, weeklyGoal, members }], maxSquads, canJoinMore }.
   * `members` = xem trước tối đa 5 người: tóm tắt hồ sơ + { role, isMe, companion { species, stage } | null, practicedThisWeek }.
   * `weeklyGoal` = { weekStart, practiced, total, active, complete } — "cả tổ đều có luyện tuần này", không xếp hạng.
   */
  mine: protectedProcedure.query(({ ctx }) => listMySquads(ctx.db, { userId: ctx.user.id })),

  /**
   * Chi tiết một tổ — CHỈ thành viên (người ngoài → NOT_FOUND). Trả { id, name, skill, role, inviteCode, maxMembers,
   * createdAt, members[], weeklyGoal, activity[] }:
   * - members[]: tóm tắt hồ sơ + { userId, role, joinedAt, isMe, companion { species, stage } | null, practicedThisWeek,
   *   milestone { level, verifiedLevel, title }, canCheer, canNudge };
   * - activity[]: mốc tự đánh dấu / mốc được xác thực / mẹo của thành viên trong kỹ năng này, 14 ngày gần nhất:
   *   { type: tick | verified | tip, user, level, title, tipId, at }.
   */
  get: protectedProcedure.input(squadGetInput).query(({ ctx, input }) => getSquad(ctx.db, { userId: ctx.user.id, squadId: input.id })),

  /**
   * Cổ vũ (`cheer`) hoặc nhắc nhẹ (`nudge`) một đồng đội. Trả { ok, kind, remainingToday }.
   * Người nhận có một thông báo gộp `squad_cheer` / `squad_nudge` (refType "squad", refId = id tổ) + web push.
   * Lỗi: TOO_MANY_REQUESTS SQUAD_CHEER_LIMIT (hết lượt hôm nay), PRECONDITION_FAILED SQUAD_ALREADY_PRACTICED
   * (nhắc người đã luyện tuần này).
   */
  cheer: protectedProcedure.input(squadCheerInput).mutation(({ ctx, input }) =>
    sendSquadCheer(ctx.db, { userId: ctx.user.id, squadId: input.squadId, toUserId: input.toUserId, kind: input.kind }),
  ),
});

function phoneKeys(ctx: Context): PhoneKeys {
  const secret = ctx.phoneSecret ?? phoneSecretFromEnv();
  if (!secret) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Chưa cấu hình khóa mã hóa số điện thoại." });
  return phoneKeysFor(secret);
}

export const phoneRouter = router({
  /**
   * Trạng thái xác thực số điện thoại của tôi: { required (cờ đang bật), verified, verifiedAt, maskedPhone
   * ("•••• ••• 123" — KHÔNG BAO GIỜ trả số đầy đủ), pending: { maskedPhone, expiresAt, resendAt, attemptsLeft } | null }.
   */
  status: protectedProcedure.query(({ ctx }) => getPhoneStatus(ctx.db, { userId: ctx.user.id, keys: phoneKeys(ctx) })),

  /**
   * Gửi mã 6 số tới một số di động Việt Nam (nhận 0912…, 84912…, +84912…). Trả { maskedPhone, expiresAt, resendAt }.
   * Lỗi: BAD_REQUEST (số không hợp lệ — lỗi Zod), CONFLICT PHONE_ALREADY_VERIFIED, TOO_MANY_REQUESTS RATE_LIMITED,
   * PRECONDITION_FAILED SMS_FAILED (chưa gửi được / chưa cấu hình nhà cung cấp) hoặc FEATURE_DISABLED.
   */
  start: protectedProcedure.input(phoneStartInput).mutation(({ ctx, input }) => {
    const sms = ctx.sms === undefined ? getSmsProvider() : ctx.sms;
    if (!sms) throw new DomainError("PRECONDITION_FAILED", "Chưa gửi được mã. Thử lại sau nhé.", "SMS_FAILED");
    return startPhoneVerification(ctx.db, { userId: ctx.user.id, phone: input.phone, ip: ctx.ip ?? null, keys: phoneKeys(ctx), sms });
  }),

  /**
   * Nhập mã. Trả { verified: true, maskedPhone, verifiedAt }. Lỗi: BAD_REQUEST PHONE_CODE_INVALID (message có số lần
   * còn lại) / PHONE_CODE_EXPIRED, TOO_MANY_REQUESTS PHONE_TOO_MANY_ATTEMPTS / RATE_LIMITED, CONFLICT PHONE_TAKEN (số đã
   * thuộc tài khoản khác — chỉ báo sau khi nhập đúng mã).
   */
  verify: protectedProcedure
    .input(phoneVerifyInput)
    .mutation(({ ctx, input }) => verifyPhoneCode(ctx.db, { userId: ctx.user.id, code: input.code, keys: phoneKeys(ctx) })),
});
