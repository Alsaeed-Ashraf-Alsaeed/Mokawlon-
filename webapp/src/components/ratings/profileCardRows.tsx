// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { ReactNode } from "react";
import type { ProfileCards } from "@/lib/data/ratingsPages";
import { ListingCard } from "@/components/ListingCard";
import { PropertyCard } from "@/components/PropertyCard";
import { RequestCard } from "@/components/RequestCard";

/** A page of a person's list as their boards draw it: `<li>`s for the list, staggered from the first of the page. Drawn on the
 *  server, by a profile's page (ProfileLists) and by the contractor's lists' server function (ContractorLists). */
export function profileCardRows(read: ProfileCards): ReactNode {
  switch (read.list) {
    case "properties":
      return read.cards.map((c, i) => <PropertyCard key={c.href} property={c} index={i} showAvailable />);
    case "listings":
      return read.cards.map((c, i) => <ListingCard key={c.href} listing={c} index={i} showAvailable />);
    case "projects":
      return read.cards.map((c, i) => <RequestCard key={c.href} request={c} index={i} />);
  }
}
