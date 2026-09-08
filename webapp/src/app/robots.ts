// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mokawlon.com";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Nothing behind a login is worth crawling, and /admin must never be
        // discoverable. The server-side moderator check is what actually
        // protects it — this only keeps it out of the index.
        disallow: ["/admin", "/me", "/api", "/otp", "/login"],
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
