/** Chữ và thứ tự hiển thị của tổng kết tháng / năm (D97). Dùng chung cho trang của tôi, thẻ công khai và ảnh OG. */
export type RecapHighlight = "verified" | "steady" | "helpful" | "sharer" | "explorer" | "progress" | "showed_up" | "warmup";

export type RecapNumbers = {
  year: number;
  month: number | null;
  monthLabel: string;
  milestonesDone: number;
  verified: number;
  tipsPosted: number;
  savesReceived: number;
  likesReceived: number;
  practicedWeeks: number;
  practiceCheckins: number;
  topSkill: { name: string; slug: string } | null;
  newSkillsStarted: number;
  highlight: RecapHighlight;
};

/** Một dòng vui cho mỗi khóa `highlight` — luôn tích cực, không so sánh với ai. `period` = "Tháng" | "Năm". */
export function highlightLine(key: RecapHighlight, yearly: boolean): string {
  const period = yearly ? "Năm" : "Tháng";
  switch (key) {
    case "verified":
      return "Có mốc được mọi người xác nhận. Đỉnh thật!";
    case "steady":
      return "Tuần nào cũng có mặt. Nhịp đều như trống.";
    case "helpful":
      return "Mẹo của bạn được người khác giữ lại.";
    case "sharer":
      return "Biết gì chia nấy. Cảm ơn bạn!";
    case "explorer":
      return "Dám thử cái mới. Tò mò là giỏi rồi.";
    case "progress":
      return "Sổ tay có thêm mốc mới.";
    case "showed_up":
      return "Có luyện là có tiến.";
    default:
      return `${period} khởi động. Chơi tiếp nhé!`;
  }
}

export type RecapStatKey = "milestonesDone" | "verified" | "practicedWeeks" | "practiceCheckins" | "tipsPosted" | "savesReceived" | "likesReceived" | "newSkillsStarted";

/** Nhãn 1–3 từ đi kèm con số (con số + icon mới là chính). */
export const STAT_LABEL: Record<RecapStatKey, string> = {
  milestonesDone: "mốc xong",
  verified: "được xác nhận",
  practicedWeeks: "tuần có luyện",
  practiceCheckins: "buổi luyện",
  tipsPosted: "mẹo đã đăng",
  savesReceived: "lượt lưu",
  likesReceived: "lượt thích",
  newSkillsStarted: "kỹ năng mới",
};

/** Các số khác 0, theo thứ tự ưu tiên — cho thẻ công khai và ảnh OG (tối đa `max` ô). */
export function topStats(d: RecapNumbers, max = 4): { key: RecapStatKey; value: number }[] {
  const order: RecapStatKey[] = ["milestonesDone", "verified", "practicedWeeks", "tipsPosted", "savesReceived", "likesReceived", "practiceCheckins", "newSkillsStarted"];
  return order
    .map((key) => ({ key, value: d[key] }))
    .filter((s) => s.value > 0)
    .slice(0, max);
}

export function recapPath(year: number, month: number | null): string {
  return month ? `/recap/${year}/${month}` : `/recap/${year}`;
}
