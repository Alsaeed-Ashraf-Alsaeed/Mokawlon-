// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata, Viewport } from "next";
import { organizationJsonLd, webSiteJsonLd } from "@/lib/seo";
import { jsonLdScript } from "@/lib/safe";
import { RouteProgress } from "@/components/nav/RouteProgress";
import { PageTransition } from "@/components/nav/PageTransition";
import { SiteHeader } from "@/components/SiteHeader";
import { SignInEnded } from "@/components/auth/SignInEnded";
import { DealTasksBanner } from "@/components/deals/DealTasksBanner";
import { SiteFooter } from "@/components/SiteFooter";
import { SbcSeal } from "@/components/SbcSeal";
import { Toaster } from "@/components/ui/Toaster";
import "./globals.css";

/**
 * No webfont, deliberately.
 *
 * `pubspec.yaml` declares two Arabic faces — `font.ttf` (Reem Kufi) and
 * `font1.ttf` (Katibeh) — and it is tempting to load them here "to match the
 * app". They are dead assets: the only two `fontFamily` references anywhere in
 * `mobile-app/lib` are the empty string, and neither the theme nor any widget
 * ever names a family. Every screen in the shipped app therefore renders in the
 * platform's own Arabic font — Roboto/Noto on Android, .SF Arabic on iOS.
 *
 * So loading Reem Kufi would *change* the appearance rather than reproduce it,
 * which is the opposite of the goal. The stack below is the browser equivalent
 * of "whatever this platform uses for Arabic", which is what the app does.
 */
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mokawlon.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: {
    default: "مقاولون | عقارات للبيع والإيجار ومقاولون موثوقون",
    template: "%s | مقاولون",
  },
  description:
    "اعرض عقارك أو ابحث عن شقة وفيلا وأرض للبيع والإيجار في السعودية بإعلانات مرخّصة، واطلب عروض أسعار من مقاولين موثوقين في مدينتك.",
  // No `alternates.canonical` and no `openGraph.url` here. Both are inherited
  // by every page that does not set its own, so a root value made 24 pages —
  // all of /me, all of /admin, /login, /join — declare the homepage as their
  // canonical and share as the homepage URL. A page saying "do not index me,
  // and my canonical is the homepage" is a contradiction; `metadataBase` above
  // is what makes a per-page relative canonical resolve, which is all that was
  // wanted.
  openGraph: {
    type: "website",
    locale: "ar_SA",
    siteName: "مقاولون",
    // A static PNG rather than a generated one. The `opengraph-image` route
    // this replaces could not be built at all: Satori does not implement the
    // GSUB lookups Arabic shaping needs, so it threw on every heading it was
    // given. The result was a site that shared as a blank rectangle.
    images: [{ url: "/brand/og.png", width: 1200, height: 630, alt: "مقاولون" }],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/brand/og.png"],
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#306543",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // `lang` and `dir` sit on <html> so CSS logical properties, text selection and
  // the browser's own UI all resolve right-to-left. The Flutter app sets
  // `locale` on MaterialApp for the same reason; getting this wrong mirrors the
  // entire layout.
  return (
    <html lang="ar" dir="rtl">
      {/* A column that is at least the viewport tall, with the content area
          growing: without it the footer sits wherever the content ends and a
          short page — a contractor with no bio, an empty result set — shows a
          band of dead space beneath it. */}
      <body className="flex min-h-dvh flex-col antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(organizationJsonLd()) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdScript(webSiteJsonLd()) }}
        />
        {/* Skip link: the header is sticky and the nav is the first thing in
            the tab order, so a keyboard user needs a way past it. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:z-[80] focus:m-3 focus:rounded-full focus:bg-accent focus:px-5 focus:py-2.5 focus:font-semibold focus:text-white focus:shadow-float"
        >
          تخطي إلى المحتوى
        </a>
        {/* Above the header so it survives the page content being replaced. */}
        <RouteProgress />
        <SiteHeader />
        <DealTasksBanner />
        {/* The one sentence for a sign-in the API ended in place, under the header on every page (W-2z's F3). */}
        <SignInEnded />
        {/* `tabIndex={-1}` so the skip link actually moves focus — without it
            the browser scrolls to the anchor and leaves focus in the nav, so the
            next Tab returns to the header the link exists to escape.
            `scroll-mt` clears the sticky header, which otherwise paints over
            whatever the link jumped to. `overflow-x-clip`: the page's entrance slides
            it 40px (`.page-enter`), and in a right-to-left page that overflow is
            scrollable, so a phone laid out 430px wide at 390 for the entrance
            (A14, measured). `clip`, not `hidden`: it makes no scroll container, so
            every sticky bar inside the page still sticks. */}
        <div
          id="main"
          tabIndex={-1}
          className="flex-1 scroll-mt-[var(--header-h)] overflow-x-clip outline-none"
        >
          <PageTransition>{children}</PageTransition>
        </div>
        <SiteFooter />
        {/* Where `toast()` from `@/components/ui/toastStore` appears, on every page. */}
        <Toaster />
        {/* The Saudi Business Center's «متجر موثّق» seal, which the owner must show (13 October 2026):
            fixed bottom-left, as the centre's embed places it, on every page but the two
            SBC_SEAL_HIDDEN_ON names; the footer keeps the end of each page clear of it. */}
        <SbcSeal />
      </body>
    </html>
  );
}
