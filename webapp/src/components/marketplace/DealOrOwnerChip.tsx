// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * The second chip of a goods page's headline on a listing the board shows, as the app's `_headline` decides it
 * (listing_page.dart): to the listing's seller their own pill (ListingStatusPill, `if (_isMine)`), to everyone else where
 * the deal stands when it is not open («محجوز», `!_isMine`). The page is one cached page for every visitor, so the
 * server draws the visitor's chip and the seller's is decided in the browser as «إعلانك» and «مراسلة» are: by the same
 * question and the same one read (`askNowAndOnReturn` shares `/me/listings/{id}` with every place on the page that asks
 * it at once), after hydration and again each time the tab comes back into view.
 *
 * Like OwnAdvertBanner it does not read the sign-in mark itself: `askIfMine` sends nothing without it, so a guest is
 * asked nothing and keeps the visitor's chip. Its helper is reached inside the effect, never at render, so a page drawn
 * on the server never touches it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { askNowAndOnReturn } from "@/components/HiddenFromOwner";
import { ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

export function DealOrOwnerChip({ owned, deal, owner }: { owned: Owned; deal: ReactNode; owner: ReactNode }) {
  return <Asked key={`${ownerReadPath(owned)} ${Object.values(owned).join("")}`} owned={owned} deal={deal} owner={owner} />;
}

function Asked({ owned, deal, owner }: { owned: Owned; deal: ReactNode; owner: ReactNode }) {
  const [mine, setMine] = useState(false);
  useEffect(() => askNowAndOnReturn(owned, setMine), [owned]);
  return <>{mine ? owner : deal}</>;
}
