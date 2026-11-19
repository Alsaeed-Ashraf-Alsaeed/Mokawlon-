// منصة مقاولون — المعاينة on a project that takes no more offers: the contractor's own visit card, as the app draws it
// under their quote whatever the project's state (applications_section.dart: `_mine!.isActionableAt(DateTime.now()) &&
// !_visitsOver(_mine!)`). The site drew its card only inside the offer form, and the form only while the project is
// open, so a contractor hired on a project under way could not propose a visit, or answer the customer's, in a browser,
// though the server takes one on any live quote (D17, 0262's application_visit). And `MyQuoteVisit`, the same card in
// «عرضي على هذا المشروع»'s path, where the app moved the contractor's quote (243870b0), drawn from the page's own read.
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import type { ApiResult } from "@/lib/api/client";
import { applicationFromMine, myQuote } from "@/lib/api/quotes";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { isActionableAt, visitsOver, type Application } from "@/lib/models/application";

/** The project states this card is asked on: those that take no offers and can still hold a visit to arrange. A
 *  finished project holds none (`visitsOver`), so its page asks nothing. */
export const VISIT_AFTER_OFFERS = ["inProgress", "closed"] as const;
export type AfterOffers = (typeof VISIT_AFTER_OFFERS)[number];

/** Past the browser's cache: the answer changes the moment a visit is proposed or answered. */
const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/** The caller's quote, if a visit may be arranged on it now (the app's rule), from D12's answer; null for none. */
export function visitableQuote(r: ApiResult<Record<string, unknown>>, project: string, now: number = Date.now()): Application | null {
  if (!r.ok || !r.data) return null;
  const a = applicationFromMine(r.data);
  return isActionableAt(a, now) && !visitsOver(a, project) ? a : null;
}

/**
 * D12, read for this card: the quote to draw, null for none (no quote of the caller's, a project not theirs to quote,
 * a quote past arranging, signed out), or undefined for a read that failed — which leaves the card as it was drawn.
 */
export async function askVisitable(
  requestId: string,
  project: string,
  read: (p: string, f: typeof fetch) => Promise<ApiResult<Record<string, unknown>>> = myQuote,
): Promise<Application | null | undefined> {
  const r = await read(requestId, fresh);
  if (r.ok || r.status === 404 || r.status === 401) return visitableQuote(r, project);
  return undefined;
}

function Asked({ requestId, status }: { requestId: string; status: AfterOffers }) {
  const [quote, setQuote] = useState<Application | null>(null);
  // Bumped by the card once its write is answered: the quote is read again, as the app reloads after a visit.
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    let live = true;
    askVisitable(requestId, status).then(
      (q) => {
        if (live && q !== undefined) setQuote(q);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [requestId, status, asks]);
  if (!quote) return null;
  // The new backend knows the caller: no number in hand, and whose proposal it is comes with the quote.
  return (
    <SiteVisitCard offer={quote} myPhone="" customerPhone="" serviceDate={requestId} onWritten={() => setAsks((n) => n + 1)} />
  );
}

/** The card, decided in the browser after hydration as the schedule's door is: a guest is asked nothing. */
export function MyOfferVisit({ requestId, status }: { requestId: string; status: AfterOffers }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  return marked ? <Asked key={requestId} requestId={requestId} status={status} /> : null;
}

/**
 * The visit's card in «عرضي على هذا المشروع»'s path (the app's quote_journey.dart: the card in the visit's step), for a
 * quote the page has already read on the server (D12) — nothing asked in the browser. Drawn where the page's rule says
 * (`visitShown`: a live quote — an offer never expires, 16 Nov 2026 — until the project's work has ended); a write
 * answered, taken or refused, draws the page again from the server (the card's own router.refresh()).
 */
export function MyQuoteVisit({ requestId, offer }: { requestId: string; offer: Application }) {
  // The new backend knows the caller: no number in hand, and whose proposal it is comes with the quote.
  return <SiteVisitCard offer={offer} myPhone="" customerPhone="" serviceDate={requestId} />;
}
