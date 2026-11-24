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
 * `readsEarly` is for what `waits` AND reads something of its own to draw (the heart: the visitor's saved list, one read) — the types say so
 * (`Holds`: `readsEarly` is allowed only with `waits`; the round 17 review's L7: alone it would draw a fragment where the box is meant, and
 * the bare case was an equivalent mutant only because no caller did it) — and only for a child that reads `OwnHeldContext` itself, which is
 * today `SaveToggleLive` alone and the three pages' `<SaveToggle>` its only child (the same review's R3-L4: held by `ownReadsEarly.test.ts`,
 * which names every reader of the context and every use of the prop). It is mounted
 * from the first frame under the page's «held» context (`OwnHeldContext`), so its read goes out BESIDE the owner-only read and not after it,
 * and only the DRAWING waits (round 16's review, INT-L2; the board's bookmark has done the same since batch P's S1, `OwnCardContext`'s
 * «waiting»). What it draws while held is nothing, by its own reading of the context, and the context is not an element: the box the
 * heart sits in (the project panel's) keeps no child and no margin while the answer is out (the round 17 review's L1). The provider is the
 * same element before and after the answer, so the answer does not mount the heart a second time and read the list again; a «yes»
 * takes the heart away altogether. The cost is one saved-list read on one's own advert, which the answer then hides.
 *
 * `owned` null draws the contact as before: a build for Firebase, or a page with no id on the new backend.
 *
 * `waits` is for what makes no sense on one's own item and must not be drawn for the moment before the answer — the heart, the
 * report menu and a moderator's «إخفاء المحتوى» on the property, goods and sponsored-advert pages, the bookmark and the
 * «إخفاء المحتوى» on a project (the app's `ownHeld`, `OwnHold`; the owner, 23 Nov 2026, pathwalk item 19: «nothing an owner
 * cannot use on his own item»): a signed-in visitor sees them once the answer says the item is not theirs, or once the silence
 * has lasted `OWN_HOLD_MS` (the app's `kOwnHoldFor`, 3 s: a dead or hanging network must not leave a stranger's advert without
 * its heart), and a late «yes» takes them away again. A guest is nobody's owner and is asked nothing, and no hold starts for
 * one: a guest's are drawn at once (the heart and the bookmark are drawn for a guest too, as not saved, the owner's ruling of 24 Nov 2026: a tap says «سجل الدخول لاستخدام حسابك»); an answer that says nothing either way (a refusal,
 * no network) is «not theirs», as the app reads it. «مراسلة» does NOT wait: it is a buyer's main action, so it is drawn at once and
 * hidden when the answer says it is theirs (the app lane, 23 Nov 2026).
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ApiResult } from "@/lib/api/client";
import { askIfMine } from "@/lib/api/ownAdvert";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { OwnHeldContext } from "@/components/ownHeld";
import { drawsBesideOwner, isOwnersAnswer, ownerReadPath, startOwnHold, type Owned } from "@/lib/models/ownAdvert";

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

/** What the page holds back from the owner while the answer is out: nothing, what `waits` for it, or what `waits` AND reads early (`readsEarly`
 *  only beside `waits`). */
export type Holds = { waits?: false; readsEarly?: never } | { waits: true; readsEarly?: boolean };

export function HiddenFromOwner({
  owned, children, ...holds
}: { owned: Owned | null; children: React.ReactNode } & Holds) {
  const waits = holds.waits === true;
  const readsEarly = holds.readsEarly === true;
  const marked = useSyncExternalStore(subscribeHere, () => holdsSignIn(document.cookie), () => false);
  if (!owned || !marked) return <>{children}</>;
  return (
    <AskedOnce key={`${ownerReadPath(owned)} ${Object.values(owned).join("")}`} owned={owned} waits={waits} readsEarly={readsEarly}>
      {children}
    </AskedOnce>
  );
}

function AskedOnce({ owned, waits, readsEarly, children }: { owned: Owned; waits: boolean; readsEarly: boolean; children: React.ReactNode }) {
  // `null` until the first answer (`drawsBesideOwner`).
  const [mine, setMine] = useState<boolean | null>(null);
  // The silence has lasted `OWN_HOLD_MS` with no answer (the app's `OwnHold`). Only what `waits` has a hold, and the answer ends
  // it: the effect's own stop is the app's `releaseOwnHold`, run when the answer comes in or the page goes.
  const [holdOver, setHoldOver] = useState(false);
  useEffect(() => askNowAndOnReturn(owned, setMine), [owned]);
  const asking = mine === null;
  useEffect(() => (waits && asking ? startOwnHold(() => setHoldOver(true)) : undefined), [waits, asking]);
  const draws = drawsBesideOwner(mine, waits, holdOver);
  if (!readsEarly) return draws ? <>{children}</> : null;
  // Mounted while the answer is out, told it is held: it draws nothing under the context, and the context adds no element.
  if (mine === true) return null;
  return <OwnHeldContext.Provider value={!draws}>{children}</OwnHeldContext.Provider>;
}
