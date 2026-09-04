import { AppLink as Link } from "@/components/nav/AppLink";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-line/70 py-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-sm">
        <p className="text-ink-faint">مقاولون — مؤسسة ضحى القمة للمقاولات</p>
        <nav aria-label="روابط" className="flex flex-wrap gap-4">
          <Link href="/support" className="text-ink-muted hover:text-accent">
            الدعم
          </Link>
          <Link href="/terms" className="text-ink-muted hover:text-accent">
            الشروط والأحكام
          </Link>
          <Link href="/privacy" className="text-ink-muted hover:text-accent">
            سياسة الخصوصية
          </Link>
          <Link href="/trades" className="text-ink-muted hover:text-accent">
            التخصصات
          </Link>
          <Link href="/cost-estimator" className="text-ink-muted hover:text-accent">
            حاسبة التكلفة
          </Link>
        </nav>
      </div>
    </footer>
  );
}
