import { Award, ScanFace, ShieldCheck, Video } from "lucide-react";
import { InfoSheet } from "@/components/ui/sheet";
import { SelfMark, VerifiedMark } from "@/components/milestone-tick";

/**
 * "Nhờ xác nhận" là gì: tùy chọn, quay video để cộng đồng công nhận mốc → XP + huy hiệu thêu.
 * Luật duyệt giấu sau ⓘ (progressive disclosure).
 */
/**
 * `requiredAgree`: số người đồng ý cần để chốt — LUÔN lấy từ máy chủ (D85: `skill.detail().levels[].requiredAgree`,
 * `proof.status().requiredAgree`), giao diện không tự tính. null (chưa có dữ liệu) thì bỏ con số khỏi câu.
 */
export function MilestoneRulesInfo({ requiredAgree, reviewerTitle }: { requiredAgree: number | null; reviewerTitle: string | null }) {
  return (
    <InfoSheet title="Nhờ xác nhận" label="Nhờ xác nhận là gì">
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-2 rounded-ctl bg-surface px-3 py-2.5 text-meta font-semibold text-text">
        <span className="inline-flex items-center gap-2">
          <VerifiedMark size={22} />
          Đã xác nhận
        </span>
        <span className="inline-flex items-center gap-2">
          <SelfMark size={22} />
          Tự đánh dấu
        </span>
      </div>
      <ul className="flex flex-col gap-3 pt-1 text-text">
        <li className="flex items-start gap-3">
          <Award size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <span>Không bắt buộc. Được công nhận thì nhận XP và miếng huy hiệu thêu trên hồ sơ.</span>
        </li>
        <li className="flex items-start gap-3">
          <Video size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <span>Quay một video liên tục, không cắt ghép, thấy rõ bạn là người làm.</span>
        </li>
        <li className="flex items-start gap-3">
          <ShieldCheck size={20} className="mt-0.5 shrink-0 text-teal" aria-hidden />
          <span className="tabular">
            Người {reviewerTitle ? `đã xong mốc ${reviewerTitle}` : "giỏi hơn"} được chọn ngẫu nhiên, xem ẩn danh.
            {requiredAgree ? ` Cần ${requiredAgree} người đồng ý.` : ""}
          </span>
        </li>
        <li className="flex items-start gap-3">
          <ScanFace size={20} className="mt-0.5 shrink-0 text-muted" aria-hidden />
          <span>Tự đánh dấu ✓ chỉ để bạn theo dõi tiến độ của mình.</span>
        </li>
      </ul>
    </InfoSheet>
  );
}
