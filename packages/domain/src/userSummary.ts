/**
 * Tóm tắt người dùng dùng chung cho mọi nơi hiển thị tác giả / người dùng (feed, bình luận, hồ sơ, người học,
 * tin nhắn, trao đổi...). Thêm trường hiển thị mới ở ĐÂY để mọi view cùng có. Không bao giờ chứa email / id.
 * `isFounding` (D84): nhãn "Thành viên sáng lập" — tài khoản thật do biên tập viên gắn.
 */
import type { Prisma } from "@skillverse/db";

export const USER_SUMMARY_SELECT = {
  handle: true,
  displayName: true,
  avatarUrl: true,
  isFounding: true,
} satisfies Prisma.UserSelect;

export type UserSummary = {
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  /** "Thành viên sáng lập" (D84). */
  isFounding: boolean;
};
