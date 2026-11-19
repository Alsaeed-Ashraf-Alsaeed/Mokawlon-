// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * «إعلانك», to the advert's publisher only — the app's `OwnContentBanner.advert()` (own_content_banner.dart): the page
 * reads to them as it reads to everyone, so without it nothing says whose it is.
 *
 * Decided as `HiddenFromOwner` decides to take «مراسلة» away, by the same question and the same one read
 * (`askNowAndOnReturn` shares `/me/listings/{id}` with every place on the page that asks it at once), asked after
 * hydration and again each time the tab comes back into view. It does not read the sign-in mark itself: `askIfMine`
 * sends nothing without it, so a guest is asked nothing and sees nothing, and a sign-in made in another tab is heard on
 * the return. A signed-in visitor sees it only on the answer that says the advert is theirs.
 *
 * Its helper is reached inside the effect, never at render, so a page drawn on the server — or in a test that stands in
 * for HiddenFromOwner — never touches it.
 */
import { useEffect, useState } from "react";
import { askNowAndOnReturn } from "@/components/HiddenFromOwner";
import { ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

/** The app's words (kOwnAdvertBanner). */
export const OWN_ADVERT_BANNER = "إعلانك";

export function OwnAdvertBanner({ owned, className = "" }: { owned: Owned | null; className?: string }) {
  if (!owned) return null;
  return <Asked key={`${ownerReadPath(owned)} ${Object.values(owned).join("")}`} owned={owned} className={className} />;
}

function Asked({ owned, className }: { owned: Owned; className: string }) {
  const [mine, setMine] = useState(false);
  useEffect(() => askNowAndOnReturn(owned, setMine), [owned]);
  return mine ? <OwnAdvertBannerBox className={className} /> : null;
}

/**
 * «إعلانك» in its box, the one the app draws (`OwnContentBanner.advert()`): what `OwnAdvertBanner` draws on the answer
 * that says the advert is theirs, and what the owner's own page of an advert off the board draws on the server, from the
 * read that drew the page, asking nothing. One box, so the two can never drift apart.
 */
export function OwnAdvertBannerBox({ className = "" }: { className?: string }) {
  return (
    <p
      data-own-advert
      className={`rise-in flex items-center gap-2 rounded-2xl border border-accent/15 bg-accent-soft px-4 py-2.5 text-sm font-bold text-accent ${className}`}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
        <path d="M12 3l7 3v6c0 4.4-3 8-7 9-4-1-7-4.6-7-9V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
      {OWN_ADVERT_BANNER}
    </p>
  );
}
