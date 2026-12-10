import { notFound } from "next/navigation";
import { COMPANION_ACCESSORIES, COMPANION_MOODS, COMPANION_SPECIES } from "@skillverse/validation";
import { Companion, CompanionAvatar } from "@/components/game/companion/companion";
import { CompanionChooser } from "@/components/game/companion/chooser";
import { CompanionSpot } from "@/components/game/companion/spot";
import { PatchJacket } from "@/components/game/jacket/patch-jacket";

/** Bảng xem nhanh lớp trò chơi (chỉ dev): 6 loài × 5 bậc × 3 tâm trạng + phụ kiện. */
export default function GameKitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto flex max-w-[720px] flex-col gap-6 px-3 py-6">
      <h1 className="font-display text-display font-extrabold">Bạn đồng hành</h1>
      <section className="mx-auto w-full max-w-[350px]">
        <CompanionChooser stage={1} submitLabel="Tiếp tục" skipLabel="Để sau" onDone={async () => { "use server"; }} />
      </section>
      <section className="mx-auto flex w-full max-w-[350px] items-end gap-6">
        <CompanionSpot companion={null} />
        <CompanionSpot companion={{ species: "soc", stage: 4, mood: "resting", name: "Hạt Dẻ" }} bubble />
      </section>
      <section className="mx-auto w-full max-w-[350px] rounded-hero border border-border bg-surface bg-dotgrid p-3">
        <PatchJacket handle="nguoimoi" own initial={{ items: [], nextCursor: null, totals: { skills: 0, patches: 0, verified: 0 } }} />
      </section>
      {COMPANION_SPECIES.map((s) => (
        <section key={s} className="flex flex-col gap-1">
          <div className="grid grid-cols-5">
            {[1, 2, 3, 4, 5].map((st) => (
              <Companion key={st} species={s} stage={st} size={76} />
            ))}
          </div>
          <div className="grid grid-cols-5 items-end">
            <Companion species={s} stage={5} mood="celebrating" size={76} />
            <Companion species={s} stage={3} mood="resting" size={76} />
            <Companion species={s} stage={5} accessories={COMPANION_ACCESSORIES} size={76} />
            <Companion species={s} stage={2} accessories={COMPANION_ACCESSORIES} size={76} />
            <span className="flex items-center gap-1">
              {[1, 3, 5].map((st) => (
                <CompanionAvatar key={st} species={s} stage={st} size={28} />
              ))}
            </span>
          </div>
        </section>
      ))}
      <h2 className="font-display text-title">Đủ phụ kiện, bậc 5 và bậc 1</h2>
      <div className="grid grid-cols-1 gap-y-2 min-[700px]:grid-cols-3">
        {COMPANION_SPECIES.map((s) => (
          <div key={s} className="flex items-end">
            <Companion species={s} stage={5} accessories={COMPANION_ACCESSORIES} size={128} still />
            <Companion species={s} stage={1} accessories={COMPANION_ACCESSORIES} size={96} still />
          </div>
        ))}
      </div>
      <h2 className="font-display text-title">Kiểm dấu chồng</h2>
      <div id="specimen" className="flex w-[320px] flex-col gap-3">
        {["Xong mốc Bịt mắt", "Lửa bằng que", "Huýt sáo bằng lá"].map((t) => (
          <div key={t} className="flex flex-col gap-2">
            <p className="w-[190px] font-display text-hero font-extrabold">{t}</p>
            <p className="w-[150px] font-display text-display font-extrabold">{t}</p>
            <p className="w-[120px] font-display text-title font-semibold">{t}</p>
            <p className="w-[120px] font-label text-title font-extrabold">{t}</p>
            <p className="w-[90px] font-label text-body font-bold">{t}</p>
          </div>
        ))}
      </div>
      <p className="sr-only">{COMPANION_MOODS.join(", ")}</p>
    </main>
  );
}
