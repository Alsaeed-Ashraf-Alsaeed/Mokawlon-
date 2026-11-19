// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { askNowAndOnReturn } from "@/components/HiddenFromOwner";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import type { Owned } from "@/lib/models/ownAdvert";

/** Where a profile's ratings card goes: the person's public ratings, read only; and, for the person themselves on their own
 *  page, their own ratings page, where they answer them (each_worker_page.dart: `onOpen: isViewingSelf ? RatingsPage …`). The page
 *  is one cached page for everybody, so who is looking is asked in the browser, as for the contact (HiddenFromOwner): a guest is
 *  asked nothing, a signed-in visitor one read, and again when the tab comes back into view. */
export const OWN_RATINGS_HREF = "/me/ratings";

export function OwnRatingsLink({
  owned, href, className, children,
}: {
  owned: Owned | null;
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  const [mine, setMine] = useState(false);
  useEffect(() => {
    if (!owned || !marked) {
      setMine(false);
      return;
    }
    return askNowAndOnReturn(owned, setMine);
  }, [owned, marked]);
  return (
    <Link href={mine ? OWN_RATINGS_HREF : href} className={className} data-own={mine ? "" : undefined}>
      {children}
    </Link>
  );
}
