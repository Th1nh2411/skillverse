/** Lỗi nghiệp vụ có mã ổn định để packages/api map sang mã tRPC và UI hiển thị thông điệp tiếng Việt. */
export type DomainErrorCode =
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "CONFLICT"
  | "PRECONDITION_FAILED"
  | "BAD_REQUEST"
  | "TOO_MANY_REQUESTS";

/**
 * Mã máy ổn định (tùy chọn) để UI rẽ nhánh mà không so chuỗi thông điệp. api đưa ra ở `error.data.reason`.
 * - AGE_REQUIRED: chưa khai năm sinh → UI hỏi năm sinh rồi thử lại.
 * - AGE_RESTRICTED: dưới 16 tuổi → không đăng nội dung công khai.
 * - AGE_ALREADY_SET: đã khai nhóm tuổi, không đổi được.
 * - RECIPIENT_UNAVAILABLE: người nhận không nhận tin nhắn / đề nghị (vd. dưới 16 tuổi).
 * - RATE_LIMITED: vượt giới hạn tần suất.
 * - FEEDBACK_REQUIRED: phiếu "chưa đạt" thiếu mẹo / nhận xét (D85) → UI mở ô "một mẹo".
 * - TIP_DAILY_LIMIT: đã đăng đủ số mẹo trong ngày (D82).
 * - TIP_EDIT_WINDOW_CLOSED: quá thời hạn sửa mẹo.
 * - TIP_UNSAFE_TEXT: mẹo chứa thẻ HTML hoặc liên kết không an toàn.
 * - TIP_MEDIA_INVALID: file ảnh / clip của mẹo không hợp lệ (sai người, sai loại, quá lớn, chưa tải xong, đã dùng).
 * - FEATURE_DISABLED: tính năng đang tắt ở app_config.features (D108).
 * - PHONE_REQUIRED: cờ phone_verification bật và tài khoản chưa xác thực số điện thoại → UI mở luồng xác thực rồi thử lại (D111).
 * - PHONE_INVALID / PHONE_ALREADY_VERIFIED / PHONE_TAKEN / PHONE_CODE_INVALID / PHONE_CODE_EXPIRED /
 *   PHONE_TOO_MANY_ATTEMPTS / SMS_FAILED: các nhánh của luồng xác thực số điện thoại.
 * - SQUAD_LIMIT (đã ở đủ số tổ) / SQUAD_SKILL_TAKEN (đã có tổ ở kỹ năng này) / SQUAD_FULL / SQUAD_INVITE_INVALID /
 *   SQUAD_CHEER_LIMIT (hết lượt cổ vũ / nhắc đồng đội này hôm nay) / SQUAD_ALREADY_PRACTICED (nhắc người đã luyện tuần này).
 */
export type DomainErrorReason =
  | "AGE_REQUIRED"
  | "AGE_RESTRICTED"
  | "AGE_ALREADY_SET"
  | "RECIPIENT_UNAVAILABLE"
  | "RATE_LIMITED"
  | "FEEDBACK_REQUIRED"
  | "TIP_DAILY_LIMIT"
  | "TIP_EDIT_WINDOW_CLOSED"
  | "TIP_UNSAFE_TEXT"
  | "TIP_MEDIA_INVALID"
  | "FEATURE_DISABLED"
  | "PHONE_REQUIRED"
  | "PHONE_INVALID"
  | "PHONE_ALREADY_VERIFIED"
  | "PHONE_TAKEN"
  | "PHONE_CODE_INVALID"
  | "PHONE_CODE_EXPIRED"
  | "PHONE_TOO_MANY_ATTEMPTS"
  | "SMS_FAILED"
  | "SQUAD_LIMIT"
  | "SQUAD_SKILL_TAKEN"
  | "SQUAD_FULL"
  | "SQUAD_INVITE_INVALID"
  | "SQUAD_CHEER_LIMIT"
  | "SQUAD_ALREADY_PRACTICED";

/** Số liệu máy đọc được kèm lỗi (vd. `{ attemptsLeft: 3 }`) — api đưa ra ở `error.data.details`. Không chứa dữ liệu cá nhân. */
export type DomainErrorDetails = Record<string, string | number | boolean | null>;

export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
    public readonly reason: DomainErrorReason | null = null,
    public readonly details: DomainErrorDetails | null = null,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
