// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";

/**
 * Nothing under `/me` may be indexed.
 *
 * Set on the layout rather than page by page for two reasons: it covers routes
 * added later without anyone remembering, and several of these pages have no
 * metadata export of their own — without this they inherit the root's
 * `index, follow`, which directly contradicts robots.txt.
 *
 * The real protection is the server-side session check that 307s an anonymous
 * request before any markup is sent. This is the layer that stops a *signed-in*
 * crawl, or a shared link, putting somebody's inbox in an index.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function MeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
