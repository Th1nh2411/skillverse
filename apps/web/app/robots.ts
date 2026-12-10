import type { MetadataRoute } from "next";

const BASE = (process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Trang kỹ năng, danh mục, khám phá và trang chia sẻ được lập chỉ mục; mọi màn riêng tư thì không. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/home", "/discover", "/skills/", "/share/"],
        disallow: [
          "/api/",
          "/login",
          "/onboarding",
          "/profile",
          "/notifications",
          "/messages",
          "/proof/",
          "/proofs/",
          "/review",
          "/admin",
          "/swaps",
          "/proposals",
          "/challenges",
          "/dev/",
          "/skills/propose",
          "/skills/*/suggest",
          "/u/",
          "/level-up/",
        ],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
