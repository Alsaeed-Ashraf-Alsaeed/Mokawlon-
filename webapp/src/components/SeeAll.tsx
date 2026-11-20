// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";

/** A «see all» link answers a 44px finger (A16, 20 Nov 2026: V14 measured the contractor page's «عرض كل التقييمات» 20px tall at
 *  390): its line keeps its look, and its hit area is a 44px band centred on it. That link and this one carry it. */
export const SEE_ALL_HIT = "relative before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-['']";

/** «عرض كل التقييمات (N)», «عرض كل الأعمال (N)»: the app's footer under a section, to the whole list (B2). */
export function SeeAll({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={`mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-accent hover:underline ${SEE_ALL_HIT}`}>
      {label}
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </Link>
  );
}
