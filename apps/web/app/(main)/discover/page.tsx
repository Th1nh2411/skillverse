import type { Metadata } from "next";
import { DiscoverView } from "./discover-view";

export const metadata: Metadata = {
  title: "Khám phá kỹ năng",
  description: "Tìm một kỹ năng vui để thử: nhóm lửa, tung hứng, thắt nút, rubik. Mỗi kỹ năng chỉ vài mốc nhỏ.",
  alternates: { canonical: "/discover" },
};

export default function DiscoverPage() {
  return <DiscoverView />;
}
