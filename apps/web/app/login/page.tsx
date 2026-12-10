import type { Metadata } from "next";
import { devLoginEnabled } from "@skillverse/api";
import { facebookEnabled, googleClientId, googleEnabled, zaloEnabled } from "@/auth";
import { FieldNotebookArt } from "@/components/illustrations";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Đăng nhập", robots: { index: false, follow: false } };

const DEV_HANDLES = [
  { handle: "minhhoang", name: "Minh Hoàng" },
  { handle: "bientap", name: "Biên tập viên" },
  { handle: "nguoimoi", name: "Người mới" },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const sent = sp.sent === "1" || sp.type === "email";
  const error = Boolean(sp.error);
  const dev = devLoginEnabled();
  const next = safeNext(sp.next);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col px-5 pb-[max(env(safe-area-inset-bottom),24px)] pt-[6vh]">
      <div className="flex flex-col items-start gap-5">
        <FieldNotebookArt size={168} className="-ml-2 text-muted" />
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-hero font-extrabold leading-[1.18] tracking-[-0.01em]">
            <span translate="no">SkillVerse</span>
          </h1>
          <p className="text-body text-muted">Học cái mới, khoe từng mốc.</p>
        </div>
      </div>

      <LoginForm
        next={next}
        sent={sent}
        error={error}
        googleEnabled={googleEnabled}
        facebookEnabled={facebookEnabled}
        zaloEnabled={zaloEnabled}
        googleClientId={googleClientId}
        devHandles={dev ? DEV_HANDLES : []}
      />
    </main>
  );
}
