// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";

/**
 * `/login` is a client component, and a client component cannot export
 * metadata — so without this layout it silently inherited the root's
 * `index, follow` while robots.txt said the opposite.
 *
 * A sign-in page competing with the directory for crawl budget is pure waste,
 * and an indexed one is a phishing target that ranks.
 */
export const metadata: Metadata = {
  title: "تسجيل الدخول",
  robots: { index: false, follow: false },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
