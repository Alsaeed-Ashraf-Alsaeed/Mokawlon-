// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppLink as Link } from "@/components/nav/AppLink";

/**
 * The next page of a cursor-paged listing.
 *
 * A link, not a button, and deliberately: it is a real URL that a crawler can
 * follow, which is how the directory's deeper pages get indexed at all. The
 * rules under it — a hairline running out to each side — are what stop it
 * reading as one more card at the bottom of the grid.
 */
export function LoadMore({ href, label = "عرض المزيد" }: { href: string; label?: string }) {
  return (
    <div className="mt-12 flex items-center gap-5">
      <span aria-hidden="true" className="h-px flex-1 bg-line/70" />
      <Link href={href} className="btn btn-outline shrink-0">
        {label}
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </Link>
      <span aria-hidden="true" className="h-px flex-1 bg-line/70" />
    </div>
  );
}
