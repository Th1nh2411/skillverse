import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Sprout } from "lucide-react";
import { squadInviteCode } from "@skillverse/validation";
import { CampArt } from "@/components/illustrations";
import { JoinView } from "@/components/squads/join-view";
import { ButtonLink } from "@/components/ui/button";
import { getFeatures } from "@/lib/server/features";
import { getViewer } from "@/lib/server/trpc";
import { loginHref } from "@/lib/safe-next";

/** Trang mời: khách mở được nhưng KHÔNG lập chỉ mục; tiêu đề không nêu tên tổ (URL chỉ có mã mời mờ, D109). */
export const metadata: Metadata = { title: "Lời mời vào tổ đội", robots: { index: false, follow: false } };

export default async function SquadJoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!squadInviteCode.safeParse(code).success || !(await getFeatures()).groups) notFound();
  const viewer = await getViewer();
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center px-5 py-10">
      {!viewer ? (
        <div className="flex flex-col items-center gap-4 text-center" data-invite="guest">
          <CampArt size={170} className="text-muted" />
          <h1 className="font-display text-display font-extrabold">Bạn được mời vào một tổ đội</h1>
          <p className="max-w-[30ch] text-body text-muted">Vài người bạn cùng luyện một kỹ năng và rủ nhau giữ nhịp mỗi tuần.</p>
          <ButtonLink href={loginHref(`/squads/join/${code}`)} className="w-full">
            Đăng nhập để xem
          </ButtonLink>
        </div>
      ) : viewer.ageBand === "u16" ? (
        <div className="flex flex-col items-center gap-4 text-center" data-invite="restricted">
          <Sprout size={40} className="text-teal" aria-hidden />
          <h1 className="font-display text-title font-extrabold">Tổ đội mở khi bạn đủ 16 tuổi</h1>
          <p className="max-w-[30ch] text-body text-muted">Bạn vẫn học, đánh dấu mốc và lưu thoải mái.</p>
          <ButtonLink href="/home" variant="secondary" className="w-full">
            Về trang chủ
          </ButtonLink>
        </div>
      ) : (
        <JoinView code={code} />
      )}
    </main>
  );
}
