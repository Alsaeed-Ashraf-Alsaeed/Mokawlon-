// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
    <main className="relative isolate flex min-h-[calc(100dvh-var(--header-h))] items-center overflow-hidden bg-[linear-gradient(180deg,var(--color-surface)_0%,var(--color-ground)_70%)]">
      {/* The landing hero's light, painted once: the aurora, a dot field that fades out from the middle, a grain. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="aurora opacity-70" />
        <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,#000_25%,transparent_72%)]" />
        <div className="grain-layer absolute inset-0" />
      </div>

      <Container className="relative py-20 text-center">
        {/* One wave on arrival, as the landing hero's copy enters. */}
        <div className="stagger-in flex flex-col items-center">
        {/* The wave brings the numeral in; the float is on the span inside, so the two animations never share one
            element (each sets `animation`, and the later rule would cancel the other). */}
        <p className="text-[clamp(5.5rem,3.5rem+9vw,10rem)] font-extrabold leading-none tracking-tight">
          <span className="text-gradient animate-float-y inline-block drop-shadow-[0_18px_40px_rgba(48,101,67,0.18)]">٤٠٤</span>
        </p>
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

        <nav aria-label="روابط سريعة" className="glass mt-12 rounded-2xl px-6 py-3.5 sm:rounded-full">
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
            {[
              { href: "/requests", label: "طلبات المشاريع" },
              { href: "/marketplace", label: "سوق المواد" },
              { href: "/trades", label: "التخصصات" },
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
        </div>
      </Container>
    </main>
  );
}
