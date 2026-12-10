import { notFound } from "next/navigation";
import { COMPANION_ACCESSORIES, COMPANION_MOODS, COMPANION_SPECIES } from "@skillverse/validation";
import { Companion, CompanionAvatar } from "@/components/game/companion/companion";

/** Bảng xem nhanh lớp trò chơi (chỉ dev): 6 loài × 5 bậc × 3 tâm trạng + phụ kiện. */
export default function GameKitPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto flex max-w-[720px] flex-col gap-6 px-3 py-6">
      <h1 className="font-display text-display font-extrabold">Bạn đồng hành</h1>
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
      <p className="sr-only">{COMPANION_MOODS.join(", ")}</p>
    </main>
  );
}
