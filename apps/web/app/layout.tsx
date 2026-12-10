import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { SwRegister } from "@/components/sw-register";
import { THEME_COLOR, THEME_COOKIE, themeFrom } from "@/lib/theme";
import { Alegreya_SC, Be_Vietnam_Pro, Grenze, Mansalva } from "next/font/google";
import { Providers } from "@/components/providers";
import { getViewer } from "@/lib/server/trpc";
import { getFeatures } from "@/lib/server/features";
import { googleClientId, googleEnabled } from "@/auth";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-be-vietnam",
  display: "swap",
});

/** Font tiêu đề: Grenze (nét khắc kiểu RPG; 800 cho h1 / hero, 600 cho h2 / h3 và tên dòng); có subset vietnamese. */
const grenze = Grenze({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "800"],
  variable: "--font-grenze",
  display: "swap",
});

/** Nhãn kiểu danh hiệu (chữ hoa nhỏ): CHỈ cho nghề trên thẻ nhân vật, tên huy hiệu / mốc trên áo khoác, tên vùng trên bản đồ. */
const alegreyaSc = Alegreya_SC({
  subsets: ["latin", "vietnamese"],
  weight: ["700", "800"],
  variable: "--font-alegreya-sc",
  display: "swap",
  preload: false,
});

/** Chữ viết tay CHỈ cho điểm nhấn (ghi chú mẹo, nhãn phấn, lời bạn đồng hành). Không dùng cho nội dung hay nút. */
const mansalva = Mansalva({
  subsets: ["latin", "vietnamese"],
  weight: "400",
  variable: "--font-mansalva",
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
  // Cờ tính năng (D108) đọc một lần cho cả cây; cờ tắt → không phần nào của tính năng đó được vẽ.
  const [user, features] = await Promise.all([getViewer().catch(() => null), getFeatures()]);
  const viewer = {
    signedIn: Boolean(user),
    onboarded: Boolean(user?.onboarded),
    ageBand: user?.ageBand ?? null,
    // Client id công khai của Google Identity Services (One Tap); null → không nạp script nào của Google.
    googleClientId,
    googleEnabled,
  };
  return (
    <html lang="vi" data-theme={theme} className={`${beVietnam.variable} ${grenze.variable} ${alegreyaSc.variable} ${mansalva.variable}`}>
      <body className="min-h-dvh">
        <Providers viewer={viewer} features={features}>{children}</Providers>
        <SwRegister />
      </body>
    </html>
  );
}
