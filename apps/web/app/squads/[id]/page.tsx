import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SquadDetail } from "@/components/squads/squad-detail";
import { getFeatures } from "@/lib/server/features";
import { getServerCaller } from "@/lib/server/trpc";

export const metadata: Metadata = { title: "Tổ đội", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * /squads/[id] — chỉ thành viên. Người ngoài, tổ đã cất, id sai hoặc cờ tắt → cùng một màn "không tìm thấy"
 * (không lộ tổ có tồn tại hay không). Thông báo đẩy mở `/squads/<id>?src=push`: tham số chỉ để đo, trang không dùng tới.
 */
export default async function SquadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id) || !(await getFeatures()).groups) notFound();
  const api = await getServerCaller();
  const squad = await api.squad.get({ id }).catch(() => null);
  if (!squad) notFound();
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col pb-10">
      <SquadDetail initial={squad} />
    </main>
  );
}
