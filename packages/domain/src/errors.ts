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
  | "TIP_MEDIA_INVALID";

export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
    public readonly reason: DomainErrorReason | null = null,
  ) {
    super(message);
    this.name = "DomainError";
  }
}
