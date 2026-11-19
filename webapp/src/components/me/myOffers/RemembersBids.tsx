// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect } from "react";
import { rememberOffers, type PricedOffer } from "@/components/quote/bidHistory";

/**
 * Hands the page of «عروضي» just drawn to the quote sheet's «عروضك السابقة» (components/quote/bidHistory.ts): the
 * first page starts the list again, a later one adds to it, as the app's «عروضي» pages into `myOffers`. Draws nothing,
 * reads nothing.
 */
export function RemembersBids({ offers, first }: { offers: PricedOffer[]; first: boolean }) {
  useEffect(() => {
    rememberOffers(offers, first);
  }, [offers, first]);
  return null;
}
