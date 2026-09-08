// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";

/**
 * The 404.
 *
 * Next's default is English prose inside an `<html lang="ar" dir="rtl">`
 * document — jarring on an Arabic site, and it offers nowhere to go. This one
 * offers the places a lost visitor actually wants, and it fills the viewport
 * rather than sitting as a small paragraph under the header: a 404 that looks
 * like a half-loaded page is read as a broken site.
 */
export default function NotFound() {
  return (
    <main className="relative isolate flex min-h-[calc(100dvh-var(--header-h))] items-center overflow-hidden bg-ground">
      <div aria-hidden="true" className="aurora opacity-60" />
      <div aria-hidden="true" className="grid-lines absolute inset-0 -z-10 opacity-60" />

      <Container className="relative py-20 text-center">
        <p className="text-display font-extrabold leading-none text-accent/25">٤٠٤</p>
        <h1 className="mt-6 text-balance text-h1 font-extrabold">الصفحة غير موجودة</h1>
        <p className="mx-auto mt-4 max-w-md text-lede text-pretty text-ink-muted">
          قد يكون الرابط قديماً، أو أن المحتوى حُذف أو انتهت صلاحية إعلانه.
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/properties" className="btn btn-primary">
            تصفح العقارات
          </Link>
          <Link href="/contractors" className="btn btn-outline">
            دليل المقاولين
          </Link>
          <Link href="/" className="btn btn-quiet">
            الصفحة الرئيسية
          </Link>
        </div>

        <nav aria-label="روابط سريعة" className="mt-12 border-t border-line/70 pt-8">
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
            {[
              { href: "/requests", label: "طلبات المشاريع" },
              { href: "/marketplace", label: "سوق المواد" },
              { href: "/trades", label: "التخصصات" },
              { href: "/cost-estimator", label: "حاسبة التكلفة" },
              { href: "/support", label: "الدعم" },
            ].map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  spinner={false}
                  className="link-rule text-ink-muted transition-colors hover:text-accent"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
    </main>
  );
}
