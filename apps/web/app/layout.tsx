import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { SwRegister } from "@/components/sw-register";
import { THEME_COLOR, THEME_COOKIE, themeFrom } from "@/lib/theme";
import { Baloo_2, Be_Vietnam_Pro, Playpen_Sans } from "next/font/google";
import { Providers } from "@/components/providers";
import { getViewer } from "@/lib/server/trpc";
import { googleClientId, googleEnabled } from "@/auth";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-be-vietnam",
  display: "swap",
});

/** Font tiêu đề: Baloo 2 (tròn, vui, biến thiên 400–800; chỉ dùng 600–800); có subset vietnamese, đã kiểm dấu chồng. */
const baloo = Baloo_2({
  subsets: ["latin", "vietnamese"],
  variable: "--font-baloo",
  display: "swap",
});

/** Chữ viết tay CHỈ cho điểm nhấn (ghi chú mẹo, nhãn phấn, lời bạn đồng hành). Không dùng cho nội dung hay nút. */
const playpen = Playpen_Sans({
  subsets: ["latin", "vietnamese"],
  variable: "--font-playpen",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000"),
  title: { default: "SkillVerse", template: "%s · SkillVerse" },
  description: "Học kỹ năng mới, khoe từng mốc, kết bạn cùng sở thích.",
  applicationName: "SkillVerse",
  appleWebApp: { capable: true, title: "SkillVerse", statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }], apple: "/icons/apple-touch-icon.png" },
};

export async function generateViewport(): Promise<Viewport> {
  const theme = themeFrom((await cookies()).get(THEME_COOKIE)?.value);
  return { themeColor: THEME_COLOR[theme], width: "device-width", initialScale: 1, viewportFit: "cover" };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = themeFrom((await cookies()).get(THEME_COOKIE)?.value);
  const user = await getViewer().catch(() => null);
  const viewer = {
    signedIn: Boolean(user),
    onboarded: Boolean(user?.onboarded),
    ageBand: user?.ageBand ?? null,
    // Client id công khai của Google Identity Services (One Tap); null → không nạp script nào của Google.
    googleClientId,
    googleEnabled,
  };
  return (
    <html lang="vi" data-theme={theme} className={`${beVietnam.variable} ${baloo.variable} ${playpen.variable}`}>
      <body className="min-h-dvh">
        <Providers viewer={viewer}>{children}</Providers>
        <SwRegister />
      </body>
    </html>
  );
}
