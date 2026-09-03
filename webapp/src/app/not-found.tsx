import { AppLink as Link } from "@/components/nav/AppLink";

/**
 * The 404.
 *
 * Next's default is English prose inside an `<html lang="ar" dir="rtl">`
 * document — jarring on an Arabic site, and it offers nowhere to go. This one
 * offers the three places a lost visitor actually wants.
 */
export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 pb-20 pt-20 text-center">
      <p className="text-5xl font-bold text-accent">٤٠٤</p>
      <h1 className="mt-4 text-xl font-bold">الصفحة غير موجودة</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        قد يكون الرابط قديماً أو أن المحتوى حُذف.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Link
          href="/contractors"
          className="rounded-card bg-accent px-5 py-2.5 font-semibold text-white transition-opacity duration-fast hover:opacity-90"
        >
          تصفح المقاولين
        </Link>
        <Link
          href="/marketplace"
          className="rounded-card border border-accent px-5 py-2.5 font-semibold text-accent transition-colors duration-fast hover:bg-tint"
        >
          سوق المواد
        </Link>
        <Link
          href="/"
          className="rounded-card px-5 py-2.5 font-medium text-ink-muted transition-colors duration-fast hover:text-ink"
        >
          الرئيسية
        </Link>
      </div>
    </main>
  );
}
