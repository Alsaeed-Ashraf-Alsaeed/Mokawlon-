// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The owner's line on an advert's page, sponsored_ad_page.dart's `_ownerNote`: which state the advert is in, «the thing
 * its author actually came to check», in `_ownerStatusLine`'s words (`ownerAdLine`).
 *
 * Two ways onto the page. Its owner's own page of an advert off the board is drawn for them alone, so the server draws
 * the line there (`ownAdDetail`). A LIVE advert's page is one cached page for every visitor (ISR), so who is looking is
 * decided after hydration, the way HiddenFromOwner decides it and with its asking: a guest is asked nothing and sees
 * nothing; a signed-in visitor's browser asks the advert's owner-only read (`askIfMine`, one read shared with the
 * page's HiddenFromOwner while in flight), again each time the tab comes back into view, and only the owner's 200 draws
 * the line — in «مراسلة»'s place, which HiddenFromOwner takes away on the same answer, as the app's note sits where the
 * contact buttons would be. No read on the server, and nothing about the owner in the cached page.
 *
 * «إعلانك» comes the same two ways (the app's `if (_isMine || _mineOnServer) const OwnContentBanner.advert()`, first on
 * the page): on a live advert's page B's OwnAdvertBanner asks for it with the same read; on the owner's own page the
 * server draws it (`OwnAdBanner`) from the read that drew the page, so that page asks nothing in the browser. And so does
 * «N مشاهدة» (`_facts`: `_isMine && ad.views > 0`): from that read on the owner's own page, from the shared one on a live
 * page (`LiveAdViews`). And «حذف» (`_canDelete`): AdOwnerDelete on the own page, `LiveAdDelete` on a live one. Every
 * piece on a live page asks through `askIfMine`, so they all wait on one read.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { AdOwnerDelete } from "@/components/AdOwnerDelete";
import { askAndReadOnReturn, askNowAndOnReturn } from "@/components/HiddenFromOwner";
import { OWN_ADVERT_BANNER } from "@/components/marketplace/OwnAdvertBanner";
import { ViewsChip } from "@/components/me/ViewsChip";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { ownerLineOfRead, viewsOfRead } from "@/lib/models/adDetail";

/** «إعلانك» on the owner's own page of an advert off the board: OwnAdvertBanner's box and words, drawn without asking. */
export function OwnAdBanner({ className = "" }: { className?: string }) {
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

/** The line in its box: an info mark, then the words. */
export function AdOwnerLineBox({ line, className = "" }: { line: string; className?: string }) {
  return (
    <p
      data-owner-line=""
      className={`flex items-start gap-2 rounded-xl border border-line bg-ground px-4 py-3 text-sm leading-relaxed text-ink-muted ${className}`}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0 text-ink-faint">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
      </svg>
      <span className="min-w-0">{line}</span>
    </p>
  );
}

/** A live advert's page: the line, to its owner alone, once their browser hears the advert is theirs. */
export function LiveAdOwnerLine({ adId }: { adId: string }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  // Mounted only while the mark is held, so a sign-out in this tab takes the answer with it and a sign-in asks afresh;
  // one in another tab is heard on the return to this one, when the read is asked again and a signed-out one is refused.
  return marked ? <AskedForTheOwner key={adId} adId={adId} /> : null;
}

function AskedForTheOwner({ adId }: { adId: string }) {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => askAndReadOnReturn({ adId }, (r) => ownerLineOfRead(r), setLine), [adId]);
  // It arrives after first paint: it rises in where «مراسلة» was, transform and opacity only.
  return line ? <AdOwnerLineBox line={line} className="rise-in mt-8" /> : null;
}

/** The owner's count, first among the advert's facts as the app's `_facts` puts it: ViewsChip on the facts' line. */
export function AdViewsFact({ views, className = "" }: { views: number; className?: string }) {
  if (!(views > 0)) return null;
  return (
    <span data-owner-views="" className={`inline-flex self-center ${className}`}>
      <ViewsChip views={views} />
    </span>
  );
}

/** A live advert's page: the count, to its owner alone, from the owner-only read the line and «إعلانك» ask. */
export function LiveAdViews({ adId }: { adId: string }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  return marked ? <ViewsAsked key={adId} adId={adId} /> : null;
}

function ViewsAsked({ adId }: { adId: string }) {
  const [views, setViews] = useState(0);
  useEffect(() => askAndReadOnReturn({ adId }, (r) => viewsOfRead(r), setViews), [adId]);
  return <AdViewsFact views={views} className="rise-in" />;
}

/** A live advert's page: «حذف», to its owner alone, on the answer that draws «إعلانك» (`isOwnersAnswer`). */
export function LiveAdDelete({ adId }: { adId: string }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  return marked ? <DeleteAsked key={adId} adId={adId} /> : null;
}

function DeleteAsked({ adId }: { adId: string }) {
  const [mine, setMine] = useState(false);
  useEffect(() => askNowAndOnReturn({ adId }, setMine), [adId]);
  return mine ? <AdOwnerDelete adId={adId} className="rise-in" /> : null;
}
