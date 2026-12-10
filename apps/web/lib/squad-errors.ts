import { errorText, reasonOf } from "@/lib/trpc-error";

/** Câu ngắn, thân thiện cho từng mã lỗi của tổ đội (D109, D110). Lỗi tuổi / số điện thoại đã có sheet riêng. */
const SQUAD_ERRORS: Record<string, string> = {
  SQUAD_SKILL_TAKEN: "Bạn đã có tổ ở kỹ năng này rồi.",
  SQUAD_LIMIT: "Bạn đã ở đủ số tổ. Rời một tổ để vào tổ mới nhé.",
  SQUAD_FULL: "Tổ đã đủ người.",
  SQUAD_INVITE_INVALID: "Lời mời này không còn dùng được. Nhờ bạn gửi lại link mới nhé.",
  SQUAD_CHEER_LIMIT: "Hôm nay bạn cổ vũ đủ rồi. Mai tiếp nhé.",
  SQUAD_ALREADY_PRACTICED: "Bạn ấy đã luyện tuần này rồi.",
  FEATURE_DISABLED: "Tổ đội đang tạm tắt.",
};

/** Các mã đã có sheet dùng chung xử lý → không hiện thêm toast. */
const HANDLED = new Set(["AGE_REQUIRED", "AGE_RESTRICTED", "PHONE_REQUIRED"]);

export function squadErrorHandled(e: unknown): boolean {
  const r = reasonOf(e);
  return r !== null && HANDLED.has(r);
}

export function squadErrorText(e: unknown, fallback = "Chưa làm được. Thử lại nhé."): string {
  const r = reasonOf(e);
  return (r && SQUAD_ERRORS[r]) || errorText(e, fallback);
}
