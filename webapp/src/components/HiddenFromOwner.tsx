// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The ways to reach somebody — «مراسلة», a call, WhatsApp — drawn for everybody but that somebody: an advert's own
 * publisher, or the contractor on their own profile (PRE-2, the owner's rule of 2 Nov 2026 and its answer the same
 * day; `@/lib/models/ownAdvert`). And on the profile, what makes no sense aimed at yourself — invite, save, report,
 * block — as the app already hides them there (PRE-2c). Several on one page share one read (`askIfMine`).
 *
 * The page is one cached page for every visitor (ISR), so who is looking is decided here, after hydration: a guest is
 * nobody's own and is asked nothing, and a signed-in visitor's browser asks one read once (an advert's owner-only
 * read, or its own account for a profile), the contact going on the answer that says it is theirs. Until the answer,
 * and on any other, the contact stays drawn: its owner sees it for one request's time, and a buyer never waits on it.
 * It is asked again for each sign-in: the asking half is mounted only while the mark is held, so a sign-out takes its
 * answer with it.
 *
 * `owned` null draws the contact as before: a build for Firebase, or a page with no id on the new backend.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { askIfMine } from "@/lib/api/ownAdvert";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { isOwnersAnswer, ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

export function HiddenFromOwner({ owned, children }: { owned: Owned | null; children: React.ReactNode }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (!owned || !marked) return <>{children}</>;
  return (
    <AskedOnce key={`${ownerReadPath(owned)} ${Object.values(owned).join("")}`} owned={owned}>
      {children}
    </AskedOnce>
  );
}

function AskedOnce({ owned, children }: { owned: Owned; children: React.ReactNode }) {
  const [mine, setMine] = useState(false);
  useEffect(() => {
    let live = true;
    void askIfMine(owned).then((r) => {
      if (live) setMine(isOwnersAnswer(r, owned));
    });
    return () => {
      live = false;
    };
  }, [owned]);
  return mine ? null : <>{children}</>;
}
