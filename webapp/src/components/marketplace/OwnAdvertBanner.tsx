// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * «إعلانك», to the advert's publisher only — the app's `OwnContentBanner.advert()` (own_content_banner.dart): the page
 * reads to them as it reads to everyone, so without it nothing says whose it is.
 *
 * Decided as `HiddenFromOwner` decides to take «مراسلة» away, by the same question and the same one read
 * (`askNowAndOnReturn` shares `/me/listings/{id}` with every place on the page that asks it at once): a guest is asked
 * nothing and sees nothing; a signed-in visitor sees it only on the answer that says the advert is theirs.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { askNowAndOnReturn, subscribeHere } from "@/components/HiddenFromOwner";
import { holdsSignIn } from "@/lib/auth/signedInMark";
import { ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

/** The app's words (kOwnAdvertBanner). */
export const OWN_ADVERT_BANNER = "إعلانك";

// Reached through a closure, not passed by name: the server's render never subscribes or asks, so a page drawn
// where HiddenFromOwner is stood in for (the tests that draw these pages) never reaches its other exports.
const subscribe = (listener: () => void) => subscribeHere(listener);

export function OwnAdvertBanner({ owned, className = "" }: { owned: Owned | null; className?: string }) {
  const marked = useSyncExternalStore(subscribe, () => holdsSignIn(document.cookie), () => false);
  if (!owned || !marked) return null;
  return <Asked key={`${ownerReadPath(owned)} ${Object.values(owned).join("")}`} owned={owned} className={className} />;
}

function Asked({ owned, className }: { owned: Owned; className: string }) {
  const [mine, setMine] = useState(false);
  useEffect(() => askNowAndOnReturn(owned, setMine), [owned]);
  if (!mine) return null;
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
