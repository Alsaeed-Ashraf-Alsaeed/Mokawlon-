// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import type { IdeaTileView } from "@/lib/models/ideaView";
import { safeImageUrl } from "@/lib/safe";
import { VerifiedBadge } from "@/components/ContractorCard";

/**
 * One photograph in a gallery. It takes an `IdeaTileView` (10), which both databases map
 * into — never the Firestore photo, which carries its maker's phone.
 *
 * The item arrives with the app's staggered entrance; the tile inside rises on hover (the
 * `translate` property, so it never meets the entrance's transform), the photograph eases
 * in under its frame and an arrow comes up in its corner. Transform and opacity only.
 */
export function IdeaTile({ photo, index = 0 }: { photo: IdeaTileView; index?: number }) {
  return (
    <li className="rise-in" style={{ "--i": index % 6 } as React.CSSProperties}>
      <CardLink
        href={photo.href}
        className="tile group block h-full rounded-[var(--radius-panel)] bg-card transition-[translate,box-shadow,border-color] duration-medium ease-[var(--ease-emphasized)] motion-safe:hover:-translate-y-1"
      >
        <div className="relative overflow-hidden">
          <Image
            src={safeImageUrl(photo.imageUrl)}
            alt={photo.title || "صورة عمل"}
            width={480}
            height={480}
            className="aspect-square w-full bg-tint object-cover transition-transform duration-slow ease-[var(--ease-emphasized)] group-hover:scale-[1.06]"
          />
          <span
            aria-hidden="true"
            className="absolute bottom-3 start-3 grid size-9 translate-y-1 place-items-center rounded-full bg-white/90 text-accent opacity-0 shadow-raised transition-[opacity,translate] duration-medium group-hover:translate-y-0 group-hover:opacity-100"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </span>
        </div>
        <div className="p-4">
          {photo.title && (
            <p className="truncate text-sm font-bold">{photo.title}</p>
          )}
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-ink-faint">
            {photo.maker}
            {photo.verified && <VerifiedBadge />}
          </p>
        </div>
      </CardLink>
    </li>
  );
}
