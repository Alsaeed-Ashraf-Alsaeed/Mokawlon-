import type { Metadata, Viewport } from "next";
import { Reem_Kufi, Katibeh } from "next/font/google";
import "./globals.css";

/**
 * The app ships two Arabic faces as `font.ttf` and `font1.ttf`. Reading their
 * TTF name tables identifies them as Reem Kufi and Katibeh, both of which are
 * Google Fonts — so they are loaded here through `next/font` rather than
 * self-hosted. Same faces, but subset to Arabic and self-hosted at build time
 * by Next, which removes the render-blocking request to Google.
 */
const reemKufi = Reem_Kufi({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});

const katibeh = Katibeh({
  subsets: ["arabic", "latin"],
  weight: "400",
  variable: "--font-display",
  display: "swap",
});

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
  // `lang` and `dir` sit on <html> so that CSS logical properties, text
  // selection and the browser's own UI all resolve right-to-left. The Flutter
  // app sets `locale` on MaterialApp for the same reason; this is the web's
  // equivalent, and getting it wrong mirrors the whole layout.
  return (
    <html lang="ar" dir="rtl" className={`${reemKufi.variable} ${katibeh.variable}`}>
      <body className="font-[family-name:var(--font-body)] antialiased">
        {children}
      </body>
    </html>
  );
}
