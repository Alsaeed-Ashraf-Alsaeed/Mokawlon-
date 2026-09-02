import type { Metadata, Viewport } from "next";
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
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mokawlon.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: {
    default: "مقاولون | اعثر على مقاول موثوق",
    template: "%s | مقاولون",
  },
  description:
    "منصة تجمع أصحاب المشاريع بالمقاولين الموثوقين: تصفح المقاولين، اطلب عروض أسعار، وقارن بينها.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "ar_SA",
    siteName: "مقاولون",
    url: SITE,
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
      <body className="antialiased">{children}</body>
    </html>
  );
}
