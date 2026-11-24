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
 *  - `savedContractors`, a signed-in visitor's: ONE `GET /me/saved/contractor` (L1) for every heart on the page, after what the
 *    last visit pressed and the list did not take was sent again (`savedPending.ts`), read again when the page is shown again
 *    (`watchShown`, one watch for the page);
 *  - `viewerAccount`, the visitor's own account id, one `GET /me` (B1) for the page: no heart on one's own card.
 *
 * A GUEST HAS NO LIST (the owner, 24 Nov 2026: «the user can't save anything unless they are signed in»; saved_contractors.dart: with
 * nobody signed in the store holds nothing, loads nothing and writes nothing). The heart is drawn for a guest, as not saved, and a tap
 * says «سجل الدخول لاستخدام حسابك» (`saySignInToUse`) and saves nothing: no store here, no browser storage, no request. A list a guest
 * kept in this browser before that rule is left where it is, unread, as the app leaves its device's.
 *
 * Each copy is forgotten when the last heart of the page is gone, so the next page, or the next account signed in on this
 * browser, asks afresh and never draws the last one's list (the W-2u review's lesson, `apiSaveEngine`).
 */
import { saveItem, savedIds, unsaveItem } from "@/lib/api/saved";
import type { ApiResult } from "@/lib/api/client";
import { askMyAccountId } from "@/lib/api/ownAdvert";
import { CONTRACTOR_MARKS_KEY, SEND_TIMEOUT_MS, applyMarks, clearMark, currentMarks, inOrder, keepMark, knownFirst, lineEnd, resendMarks, withinTime, type Marks } from "@/lib/savedPending";
import { signInHands } from "@/lib/auth/signedInMark";
import { watchShown } from "@/components/nav/ReadsAgainWhenShown";
import { toast, type ToastOptions } from "@/components/ui/toastStore";

import { HEART_SAID, HEART_SAID_MS, HEART_TIP } from "@/lib/models/savedWords";

/** The app's tooltips and SnackBar, word for word, two seconds (save_contractor_button.dart): defined once, in `@/lib/models/savedWords`,
 *  where the property and listing toggles read them too. */
export { HEART_SAID, HEART_SAID_MS, HEART_TIP };

/** The app's SnackBar after a press, as the site's toast: one place on the page for every confirmation, read out to a screen reader
 *  by the Toaster's live region. */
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
  /** The presses the list did not take (H-L2), sent again before the one read; what is still unsent comes back and is laid over the
   *  list the server answers, as the app's device list holds it until it is taken. Absent: none. */
  resend?: () => Promise<Marks>;
  /** The end of the line of sends as it stands when the read is about to go out (`lineEnd`): the read waits for it, as the app's `syncFromServer`
   *  awaits `_sending` before `fetchSaved`, so a press still out is on the server before the list is asked for. Absent: nothing to wait for. */
  line?: () => Promise<void>;
  /** The marks as they stand when the read ANSWERS, to lay over its list (`currentMarks`, under the page's account): the app checks `_pending` then. A
   *  press whose send timed out while the read waited keeps its mark only after the resend handed its own over, so those are not enough. Absent:
   *  the resend's. */
  marksNow?: () => Promise<Marks>;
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
  resend: () => resendMarks(CONTRACTOR_MARKS_KEY, (id, on) => sendRaw(id, on)),
  line: () => lineEnd(CONTRACTOR_MARKS_KEY),
  marksNow: () => currentMarks(CONTRACTOR_MARKS_KEY, knownFirst(() => viewerAccount.snapshot())),
  read: () => savedIds("contractor"),
  watch: liveWatch,
}): IdsStore {
  let ids: Ids = null;
  let inflight: Promise<void> | null = null;
  // What the visitor pressed while the read was out (emptied when the next read starts; a press with none out is only the copy's), laid over its answer as the unsent marks are: the answer may have been written before the
  // press was sent (the line of sends, `inOrder`, sends the press after a resend still out), and a heart must not go back to what the list said
  // at the moment (the app: `_edits` / `_editedAt`, «an unsave … made while the list was read, is not taken back in by the union»).
  let pressed: Record<string, boolean> = {};
  let stop: (() => void) | null = null;
  // Moves each time the copy is forgotten: an answer to a read begun before that is dropped.
  let epoch = 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const load = (): Promise<void> => {
    const mine = epoch;
    // Whose sign-in this read is for: an answer that comes after it has changed hands is not drawn (`signInHands`).
    const born = signInHands();
    // What the last visit pressed and the list did not take, sent again first (the app's «what is still to send goes first»), and laid
    // over the answer.
    if (!inflight) pressed = {};
    inflight ??= (deps.resend ? deps.resend().catch((): Marks => ({})) : Promise.resolve({} as Marks))
      // Then the presses already waiting in the line (a read that goes out first is answered before they land), and then the one read.
      .then(async (marks) => { await deps.line?.(); return { r: await deps.read(), marks }; })
      .then(async ({ r, marks }) => {
        if (mine !== epoch) return;
        if (r.ok) {
          // The marks as they stand now, then what was pressed since the read began, last (the app checks `_pending` when the answer comes).
          const held = deps.marksNow ? await deps.marksNow() : marks;
          if (mine !== epoch || signInHands() !== born) return;
          ids = applyMarks(r.data.ids, { ...held, ...pressed });
        } else if (r.status === 401) ids = null;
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
      if (inflight) pressed[id] = on;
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

/** The visitor's own account, as the page learns it: the id, or `null` while nothing says it. */
export interface ViewerStore {
  subscribe(listener: () => void): () => void;
  snapshot(): string | null;
  /** The list refused a save as the visitor's own profile (L2's 409 `self`): that id is theirs. */
  learn(id: string): void;
  reset(): void;
}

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
export const viewerAccount = viewerAccountStore();

/** What the list answered to a signed-in press: taken, refused as the visitor's own profile (409 `self`), or refused (a send that timed out is
 *  refused too). `dropped`: the press was queued under a sign-in that has since changed hands, so nothing was sent or kept for it. */
export type Sent = Answer | "dropped";
/** What one send came to. */
export type Answer = "taken" | "self" | "refused";

/**
 * What an answer to L2/L3 means to a press, as the app's `SavedApi` reads it: «A thing that is gone (404) or is yourself (409) keeps
 * the save on this device and mirrors nothing», so both are TAKEN (done), and anything else is kept for the next time. The site
 * tells one's own profile (`self`) from any other 409, which the app cannot (it hides the heart on one's own card): the heart
 * leaves there (`pressHeart`).
 */
export function sentOf(r: ApiResult<unknown>): Answer {
  if (r.ok || r.status === 404) return "taken";
  if (r.status === 409) return r.error.reason === "self" ? "self" : "taken";
  return "refused";
}

/** What a send asks of the API: L2 and L3 by the contractor's own id. */
export interface Senders { save: typeof saveItem; unsave: typeof unsaveItem }
const liveSenders: Senders = { save: saveItem, unsave: unsaveItem };

/** One press, sent and read (`sentOf`), nothing kept: what a resend uses, for the mark it is sending is already kept. */
export async function sendRaw(id: string, on: boolean, send: Senders = liveSenders, timeoutMs: number = SEND_TIMEOUT_MS): Promise<Answer> {
  // Bounded at the app's twenty seconds: a send that does not answer is refused (its mark is kept) and the line moves on (`SEND_TIMEOUT_MS`).
  return withinTime((on ? send.save("contractor", id) : send.unsave("contractor", id)).then(sentOf), timeoutMs, "refused");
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
  // In the one line of this list's sends, behind a resend of the same thing that is still out (`inOrder`, the app's `_enqueue`): the
  // press, and what it keeps or clears, is done before the next send reads the marks. Under the sign-in it was pressed under: if that has
  // changed hands when its turn comes (or while it was out) nothing is sent as, or kept for, whoever is signed in then (`signInHands`).
  const born = signInHands();
  return inOrder<Sent>(CONTRACTOR_MARKS_KEY, async () => {
    const out = await sendRaw(id, on, send);
    if (signInHands() !== born) return out === "refused" ? "dropped" : out;
    // Under the account the PAGE already holds (`viewerAccount`, read once at mount), so a press that failed for want of a network, or on an
    // ended session, is kept all the same: `GET /me` fails the same way, and asking it now would keep nothing (the review's S1).
    const scoped = knownFirst(() => viewerAccount.snapshot());
    if (out === "refused") await pending.keep(CONTRACTOR_MARKS_KEY, id, on, scoped);
    else await pending.clear(CONTRACTOR_MARKS_KEY, id, scoped);
    return out;
  }, "dropped", born);
}

/**
 * What a signed-in visitor's press does, in the app's order (`onPressed`, after `signedInOrToast` let it through; a guest's press never
 * gets here: it is said and dropped at the door, `saySignInToUse`): the heart changes at once and is sent; and the word is said, ALWAYS,
 * as the app's SnackBar is: the app never puts the heart back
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
    send: (id: string, on: boolean) => Promise<Sent>;
    viewer: ViewerStore;
    say?: (on: boolean) => void;
  },
): Promise<Sent> {
  store.set(id, on);
  const out = await send(id, on);
  // Queued under a sign-in that has since changed hands: nothing was sent for it, and the word is not said for a press that is not kept.
  if (out === "dropped") return out;
  if (out === "self") {
    store.set(id, !on);
    viewer.learn(id);
    return out;
  }
  say(on);
  return out;
}
