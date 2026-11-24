// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE HEART ON A CONTRACTOR: the words, the page's copies of what is saved, and what a press does. No React in it, so a test
 * drives every line; `ContractorHeart.tsx` only draws.
 *
 * The app's `SaveContractorButton` (mobile-app/lib/ui/widgets/request/save_contractor_button.dart) listens to ONE store
 * (`SavedContractors.instance`), so «saving from the profile updates the card behind it, and unsaving from the shortlist
 * screen updates every other copy of that contractor on screen at once». The site's hearts do the same through one copy
 * per page, never one read per card:
 *
 *  - `savedContractors`, a signed-in visitor's: ONE `GET /me/saved/contractor` (L1) for every heart on the page (after the
 *    guest list this browser holds joined the account, `handGuestContractorsOnce`, as the app's store inherits the device's
 *    list at sign-in), read again when the page is shown again (`watchShown`, one watch for the page);
 *  - `guestContractors`, a guest's: read from this browser's storage, with no request at all (the app: «Works for guests: the
 *    shortlist is device-local first»);
 *  - `viewerAccount`, the visitor's own account id, one `GET /me` (B1) for the page: no heart on one's own card.
 *
 * Each copy is forgotten when the last heart of the page is gone, so the next page, or the next account signed in on this
 * browser, asks afresh and never draws the last one's list (the W-2u review's lesson, `apiSaveEngine`).
 */
import { saveItem, savedIds, unsaveItem } from "@/lib/api/saved";
import type { ApiResult } from "@/lib/api/client";
import { askMyAccountId } from "@/lib/api/ownAdvert";
import { browserStorage } from "@/lib/browserStorage";
import {
  GUEST_CONTRACTORS_KEY,
  handGuestContractorsOnce,
  readGuestSaved,
  toggledGuest,
  writeGuestSaved,
} from "@/lib/guestSaved";
import { applyMarks, clearMark, keepMark, knownFirst, resendMarks, type Marks } from "@/lib/savedPending";
import { watchShown } from "@/components/nav/ReadsAgainWhenShown";
import { toast, type ToastOptions } from "@/components/ui/toastStore";

import { HEART_SAID, HEART_SAID_MS, HEART_TIP } from "@/lib/models/savedWords";

/** The app's tooltips and SnackBar, word for word, two seconds (save_contractor_button.dart): defined once, in `@/lib/models/savedWords`,
 *  where the property and listing toggles read them too. */
export { HEART_SAID, HEART_SAID_MS, HEART_TIP };

/** The app's SnackBar after a press the list took (or a guest's, kept in this browser), as the site's toast: one place on the
 *  page for every confirmation, read out to a screen reader by the Toaster's live region. */
export function sayHeart(on: boolean, say: (message: string, options?: ToastOptions) => unknown = toast): void {
  say(on ? HEART_SAID.on : HEART_SAID.off, { tone: on ? "success" : "info", duration: HEART_SAID_MS });
}

export type Ids = ReadonlySet<string> | null;

/**
 * What a heart draws for contractor `id`: `true` saved, `false` not saved, `null` nothing. Nothing until the list is read (a
 * heart drawn empty and then filled would say «not saved» about a saved one), and nothing on the visitor's own card, which
 * loses it when the account arrives (the app's `viewerIsContractor`, drawn from `viewerOf`'s SELECTED account).
 */
export function heartState(ids: Ids, viewerId: string | null, id: string): boolean | null {
  if (ids === null || viewerId === id) return null;
  return ids.has(id);
}

/** Whether the saved list's row for `id` has left: the list is known and no longer holds it. */
export const dropped = (ids: Ids, id: string): boolean => ids !== null && !ids.has(id);

/** What a heart reads and writes: a page's one copy of the saved ids. `null` until read, and for a visitor the API does not know. */
export interface IdsStore {
  subscribe(listener: () => void): () => void;
  snapshot(): Ids;
  /** The visitor's own press, kept in the copy at once so every heart of the same contractor on the page agrees. */
  set(id: string, on: boolean): void;
  /** Tests only: forget the copy. */
  reset(): void;
}

/** What the signed-in store asks of the world, so a test hands it stand-ins. */
export interface SignedInDeps {
  /** The guest list's hand-over to the account, before the one read (its count is not needed here). */
  hand: () => Promise<number>;
  /** The presses the list did not take (H-L2), sent again after the hand-over and before the one read; what is still unsent comes
   *  back and is laid over the list the server answers, as the app's device list holds it until it is taken. Absent: none. */
  resend?: () => Promise<Marks>;
  read: () => ReturnType<typeof savedIds>;
  /** Calls `again` each time the page is shown again; returns the stop. */
  watch: (again: () => void) => () => void;
}

const liveWatch = (again: () => void): (() => void) =>
  typeof document === "undefined" || typeof window === "undefined" ? () => {} : watchShown(again, document, window);

/**
 * A signed-in visitor's saved contractors: ONE read for the page, however many hearts ask; again when the page is shown again,
 * keeping what it had until the answer (a read that fails keeps the copy; L1's 401 takes it away, as nobody is signed in).
 */
export function signedInContractors(deps: SignedInDeps = {
  hand: () => handGuestContractorsOnce(),
  resend: () => resendMarks(GUEST_CONTRACTORS_KEY, (id, on) => sendRaw(id, on)),
  read: () => savedIds("contractor"),
  watch: liveWatch,
}): IdsStore {
  let ids: Ids = null;
  let inflight: Promise<void> | null = null;
  let stop: (() => void) | null = null;
  // Moves each time the copy is forgotten: an answer to a read begun before that is dropped.
  let epoch = 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const load = (): Promise<void> => {
    const mine = epoch;
    // A guest who has just signed in: their hearts join the account's first, once, so the one read holds them. Then what the last
    // visit pressed and the list did not take, sent again (the app's «what is still to send goes first»), and laid over the answer.
    inflight ??= deps.hand()
      .catch(() => 0)
      .then(() => (deps.resend ? deps.resend().catch((): Marks => ({})) : ({} as Marks)))
      .then((marks) => deps.read().then((r) => ({ r, marks })))
      .then(({ r, marks }) => {
        if (mine !== epoch) return;
        if (r.ok) ids = applyMarks(r.data.ids, marks);
        else if (r.status === 401) ids = null;
      })
      .catch(() => {})
      .finally(() => {
        if (mine === epoch) inflight = null;
        if (mine === epoch) emit();
      });
    return inflight;
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      // Read again whenever the page is shown again — back on the tab, or restored from the back-forward cache — by the same
      // watch as the page's own read: one read per return, however many hearts.
      stop ??= deps.watch(() => void load());
      if (ids === null) void load();
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        stop?.();
        stop = null;
        ids = null;
        inflight = null;
        epoch += 1;
      };
    },
    snapshot: () => ids,
    set(id, on) {
      const next = new Set(ids ?? []);
      if (on) next.add(id);
      else next.delete(id);
      ids = next;
      emit();
    },
    reset() {
      ids = null;
      inflight = null;
      epoch += 1;
      stop?.();
      stop = null;
    },
  };
}

/** What the guest store asks of the browser. */
export interface GuestDeps {
  read: () => string[];
  write: (ids: string[]) => void;
  /** Hears another tab's save; returns the stop. */
  hear: (changed: () => void) => () => void;
}

const liveGuest: GuestDeps = {
  read: () => readGuestSaved(browserStorage(), GUEST_CONTRACTORS_KEY),
  write: (ids) => writeGuestSaved(ids, browserStorage(), GUEST_CONTRACTORS_KEY),
  hear: (changed) => {
    if (typeof window === "undefined") return () => {};
    const heard = (e: StorageEvent) => {
      if (e.key === GUEST_CONTRACTORS_KEY) changed();
    };
    window.addEventListener("storage", heard);
    return () => window.removeEventListener("storage", heard);
  },
};

/**
 * A guest's hearted contractors, in this browser: read from storage when the first heart asks, never from the network;
 * another tab's save is heard through the browser's `storage` event. `null` on the server and until read, so a heart is never
 * drawn empty and then filled.
 */
export function guestContractorsStore(deps: GuestDeps = liveGuest): IdsStore {
  let ids: Ids = null;
  let stop: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    subscribe(listener) {
      listeners.add(listener);
      if (ids === null) {
        ids = new Set(deps.read());
        stop = deps.hear(() => {
          ids = new Set(deps.read());
          emit();
        });
        queueMicrotask(emit);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        stop?.();
        stop = null;
        ids = null;
      };
    },
    snapshot: () => ids,
    set(id, on) {
      const next = toggledGuest([...(ids ?? deps.read())], id, on);
      deps.write(next);
      ids = new Set(next);
      emit();
    },
    reset() {
      stop?.();
      stop = null;
      ids = null;
    },
  };
}

/** The visitor's own account, as the page learns it: the id, or `null` while nothing says it. */
export interface ViewerStore {
  subscribe(listener: () => void): () => void;
  snapshot(): string | null;
  /** The list refused a save as the visitor's own profile (L2's 409 `self`): that id is theirs. */
  learn(id: string): void;
  reset(): void;
}

/** The nobody of a guest's page: no account to compare, so no card is anybody's own. */
export const NOBODY: ViewerStore = {
  subscribe: () => () => {},
  snapshot: () => null,
  learn: () => {},
  reset: () => {},
};

/**
 * The signed-in visitor's own account id, for the heart to leave itself off their own card (the app's `viewerIsContractor`,
 * viewer_is.dart: «a card drawn before the account has loaded must lose its heart when the account arrives»). One `GET /me`
 * for the page, which a profile's own check shares while it is in flight (`askIfMine`), and again when the page is shown again.
 * An answer that says nothing (a refusal, no network) is «not theirs».
 */
export function viewerAccountStore(
  deps: { ask: () => Promise<string | null>; watch: (again: () => void) => () => void } = { ask: () => askMyAccountId(), watch: liveWatch },
): ViewerStore {
  let id: string | null = null;
  let asked = false;
  let stop: (() => void) | null = null;
  let epoch = 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const ask = () => {
    const mine = epoch;
    void deps.ask().then((answer) => {
      if (mine !== epoch || answer === id) return;
      id = answer;
      emit();
    }).catch(() => {});
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      stop ??= deps.watch(ask);
      if (!asked) {
        asked = true;
        ask();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        stop?.();
        stop = null;
        id = null;
        asked = false;
        epoch += 1;
      };
    },
    snapshot: () => id,
    learn(own) {
      if (id === own) return;
      id = own;
      emit();
    },
    reset() {
      stop?.();
      stop = null;
      id = null;
      asked = false;
      epoch += 1;
    },
  };
}

export const savedContractors = signedInContractors();
export const guestContractors = guestContractorsStore();
export const viewerAccount = viewerAccountStore();

/** What the list answered to a signed-in press: taken, refused as the visitor's own profile (409 `self`), or refused. */
export type Sent = "taken" | "self" | "refused";

/**
 * What an answer to L2/L3 means to a press, as the app's `SavedApi` reads it: «A thing that is gone (404) or is yourself (409) keeps
 * the save on this device and mirrors nothing», so both are TAKEN (done), and anything else is kept for the next time. The site
 * tells one's own profile (`self`) from any other 409, which the app cannot (it hides the heart on one's own card): the heart
 * leaves there (`pressHeart`).
 */
export function sentOf(r: ApiResult<unknown>): Sent {
  if (r.ok || r.status === 404) return "taken";
  if (r.status === 409) return r.error.reason === "self" ? "self" : "taken";
  return "refused";
}

/** What a send asks of the API: L2 and L3 by the contractor's own id. */
export interface Senders { save: typeof saveItem; unsave: typeof unsaveItem }
const liveSenders: Senders = { save: saveItem, unsave: unsaveItem };

/** One press, sent and read (`sentOf`), nothing kept: what a resend uses, for the mark it is sending is already kept. */
export async function sendRaw(id: string, on: boolean, send: Senders = liveSenders): Promise<Sent> {
  return sentOf(on ? await send.save("contractor", id) : await send.unsave("contractor", id));
}

/**
 * A signed-in visitor's press, sent to L2/L3 by the contractor's own id, and what the list did not take KEPT (H-L2): the app marks a
 * press as still to send and keeps the mark when the send fails; here it is kept under the account's own key (`@/lib/savedPending`)
 * and sent again at the next read of the list. A press the list took drops an older mark of the same contractor. The word is
 * `pressHeart`'s, said whatever the list answered.
 */
export async function sendContractor(
  id: string, on: boolean, send: Senders = liveSenders,
  pending: { keep: typeof keepMark; clear: typeof clearMark } = { keep: keepMark, clear: clearMark },
): Promise<Sent> {
  const out = await sendRaw(id, on, send);
  // Under the account the PAGE already holds (`viewerAccount`, read once at mount), so a press that failed for want of a network, or on an
  // ended session, is kept all the same: `GET /me` fails the same way, and asking it now would keep nothing (the review's S1).
  const scoped = knownFirst(() => viewerAccount.snapshot());
  if (out === "refused") await pending.keep(GUEST_CONTRACTORS_KEY, id, on, scoped);
  else await pending.clear(GUEST_CONTRACTORS_KEY, id, scoped);
  return out;
}

/**
 * What a press does, in the app's order (`onPressed`): the heart changes at once; the signed-in visitor's is sent (a guest's
 * is this browser's alone: nothing to send); and the word is said, ALWAYS, as the app's SnackBar is: the app never puts the heart back
 * (its `SavedIdStore` keeps the save on the device and sends it again), so a press the list did not take is kept
 * (`sendContractor`) and the heart stays as pressed. The one exception is a press refused as the visitor's own profile (409 `self`),
 * which the site can tell and the app cannot: nothing is kept for it, the heart leaves with the page's account learned, and nothing is
 * said.
 */
export async function pressHeart(
  id: string,
  on: boolean,
  { store, send, viewer, say = sayHeart }: {
    store: IdsStore;
    send: ((id: string, on: boolean) => Promise<Sent>) | null;
    viewer: ViewerStore;
    say?: (on: boolean) => void;
  },
): Promise<Sent> {
  store.set(id, on);
  const out: Sent = send ? await send(id, on) : "taken";
  if (out === "self") {
    store.set(id, !on);
    viewer.learn(id);
    return out;
  }
  say(on);
  return out;
}
