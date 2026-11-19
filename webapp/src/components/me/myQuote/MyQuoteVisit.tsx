// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import type { Application } from "@/lib/models/application";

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
