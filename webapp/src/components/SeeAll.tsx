// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";

/** «عرض كل التقييمات (N)», «عرض كل الأعمال (N)»: the app's footer under a section, to the whole list (B2). */
export function SeeAll({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-accent hover:underline">
      {label}
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </Link>
  );
}
