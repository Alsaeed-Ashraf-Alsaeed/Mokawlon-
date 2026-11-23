// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The ways to reach somebody — «مراسلة», a call, WhatsApp — drawn for everybody but that somebody: an advert's own
 * publisher, or the contractor on their own profile (PRE-2, the owner's rule of 2 Nov 2026 and its answer the same
 * day; `@/lib/models/ownAdvert`). And on the profile, what makes no sense aimed at yourself — invite, save, report,
 * block — as the app already hides them there (PRE-2c). Several on one page share one read (`askIfMine`).
 *
 * The page is one cached page for every visitor (ISR), so who is looking is decided here, after hydration: a guest is
 * nobody's own and is asked nothing, and a signed-in visitor's browser asks one read (an advert's owner-only read, or
 * its own account for a profile; and again when the tab comes back into view, below), the contact going on the answer
 * that says it is theirs. Until the answer,
 * and on any other, the contact stays drawn: its owner sees it for one request's time, and a buyer never waits on it.
 * It is asked again for each sign-in in this tab: the asking half is mounted only while the mark is held, so a sign-out
 * takes its answer with it. A sign-in or out in ANOTHER tab is heard nowhere here — the mark's listeners are this tab's,
 * and the mark is `1` for every account — so the mark is read again, and the read asked again, each time the tab comes
 * back into view (rev11's P-b on PRE-2: a buyer in a tab the publisher had signed out of stayed hidden from them until a
 * reload). One owner-only read per return to the tab while signed in; nothing for a guest. Only the latest answer
 * counts: an earlier one landing after it is dropped.
 *
 * `owned` null draws the contact as before: a build for Firebase, or a page with no id on the new backend.
 *
 * `waits` is for what makes no sense on one's own item and must not be drawn for the moment before the answer — the heart
 * and a moderator's «إخفاء المحتوى» (the app's `_ownKnown`, the owner, 23 Nov 2026, pathwalk item 19: «nothing an owner
 * cannot use on his own item»): a signed-in visitor sees them only once the answer says the item is not theirs. A guest is
 * nobody's owner and is asked nothing, so a guest's are drawn at once (they draw nothing for a guest anyway); an answer that
 * says nothing either way (a refusal, no network) is «not theirs», as the app reads it.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ApiResult } from "@/lib/api/client";
import { askIfMine } from "@/lib/api/ownAdvert";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { drawsBesideOwner, isOwnersAnswer, ownerReadPath, type Owned } from "@/lib/models/ownAdvert";

/** What of the page's document these read: the tab coming back into view. */
type Tab = Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;

/** This tab's mark events, and the tab coming back into view, where another tab may have signed in or out. */
export function subscribeHere(listener: () => void, tab: Tab = document): () => void {
  const off = subscribeToMark(listener);
  tab.addEventListener("visibilitychange", listener);
  return () => {
    off();
    tab.removeEventListener("visibilitychange", listener);
  };
}

/** Asks now, and again each time the tab comes back into view; tells only the latest answer. Returns the stop. */
export function askNowAndOnReturn(owned: Owned, tell: (mine: boolean) => void, tab: Tab = document): () => void {
  return askAndReadOnReturn(owned, (r) => isOwnersAnswer(r, owned), tell, tab);
}

/** The same asking, with what is read from the answer chosen by the caller (PARITY-INVITE reads the visitor's role from
 *  the same `/me` answer, shared while it is in flight). */
export function askAndReadOnReturn<T>(
  owned: Owned, read: (r: ApiResult<unknown>) => T, tell: (value: T) => void, tab: Tab = document,
): () => void {
  let live = true;
  let latest = 0;
  const ask = () => {
    const n = ++latest;
    void askIfMine(owned).then((r) => {
      if (live && n === latest) tell(read(r));
    });
  };
  const back = () => {
    if (tab.visibilityState === "visible") ask();
  };
  ask();
  tab.addEventListener("visibilitychange", back);
  return () => {
    live = false;
    tab.removeEventListener("visibilitychange", back);
  };
}

export function HiddenFromOwner({ owned, waits = false, children }: { owned: Owned | null; waits?: boolean; children: React.ReactNode }) {
  const marked = useSyncExternalStore(subscribeHere, () => holdsSignIn(document.cookie), () => false);
  if (!owned || !marked) return <>{children}</>;
  return (
    <AskedOnce key={`${ownerReadPath(owned)} ${Object.values(owned).join("")}`} owned={owned} waits={waits}>
      {children}
    </AskedOnce>
  );
}

function AskedOnce({ owned, waits, children }: { owned: Owned; waits: boolean; children: React.ReactNode }) {
  // `null` until the first answer (`drawsBesideOwner`).
  const [mine, setMine] = useState<boolean | null>(null);
  useEffect(() => askNowAndOnReturn(owned, setMine), [owned]);
  return drawsBesideOwner(mine, waits) ? <>{children}</> : null;
}
