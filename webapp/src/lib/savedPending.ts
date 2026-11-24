// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A PRESS THE LIST HAS NOT TAKEN, KEPT TO BE SENT AGAIN (round 16's review of batch H, L2; round 17).
 *
 * The app's heart never puts itself back. `SavedIdStore.save` keeps the save on the device first, marks it as still to send
 * (`_pending`, `'$_key|pending'` in its preferences, per account), and a send that fails keeps the mark: «Taken — including a thing
 * gone or yourself, which SavedApi takes as done — the mark goes; anything else keeps it for the next sync», and what is still to
 * send goes first at the next sync. The SnackBar says «تمت الإضافة إلى المفضلة» either way.
 *
 * The site's list IS the server's (L1–L3), not a copy of the device's, so the nearest a browser comes is this: a press that is
 * neither taken nor taken as done is kept under the account's own key here, the heart stays as the press made it, the word is said,
 * and the next time the list is read (the next page of hearts, the next return to the tab, «المفضلة» opened) what is still to send
 * goes first, one after another, and the list that is drawn is the server's with those presses laid on it.
 *
 * Scoped by the account's id, as the app scopes by the account's phone: one account's press must never be sent as another's on a
 * shared browser. The id is asked (`askMyAccountId`, the page's one `GET /me` while it is in flight) only when a press has to be
 * KEPT or when this browser holds a mark; a visitor with nothing to resend costs no request. Where the account cannot be learned
 * either (no network at all), the press stays in the page's copy and is not kept past it: a limit of a browser, said in the report.
 *
 * Every access to the browser's storage is in a try: a private window or blocked site data keeps nothing, and a press is then the
 * page's alone.
 */
import { askMyAccountId } from "@/lib/api/ownAdvert";
import { browserStorage, isApiId } from "@/lib/browserStorage";
import { signInHands } from "@/lib/auth/signedInMark";

/**
 * The longest a send, or the asking of the account, may take: the app's `ApiClient.timeout`, twenty seconds (`api_client.dart`: `this.timeout =
 * const Duration(seconds: 20)`, and `issue(headers).timeout(timeout)` answers `ApiException(0, 'network')`, which `SavedIdStore._send` takes as a
 * send that did not land: it keeps the mark and the queue goes on). The site's door has no time limit of its own, so each send in the line is
 * bounded here: one that times out is `refused`, keeps its mark, and lets the line move on (the round 18 review's S1).
 */
export const SEND_TIMEOUT_MS = 20_000;

/** `work`'s answer, or `late` when it has not answered in `ms` (or failed): the timer is cleared as soon as it answers. */
export function withinTime<T>(work: Promise<T>, ms: number, late: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(late), ms);
    work.then(
      (answer) => { clearTimeout(timer); resolve(answer); },
      () => { clearTimeout(timer); resolve(late); },
    );
  });
}

/**
 * The list the contractor hearts' marks are kept under: the app's own name for the contractors' list in its API build (`savedContractors`
 * and `.api`, `SavedIdStore._base`), so a mark is at `savedContractors.api|<account id>|pending`, as the app's is at `'$_key|pending'`
 * (`_key` = `'$_base|$_owner'`). This is the SIGNED-IN visitor's key and never a guest's: a guest has no list (the owner, 24 Nov 2026:
 * «the user can't save anything unless they are signed in»), and the bare name, which was the guest's list before that rule, is left
 * where it is on a device that holds one, unread (`guestSavesNothing.test.ts`). Every key made from it names an account.
 */
export const CONTRACTOR_MARKS_KEY = "savedContractors.api";

/** What this account has pressed and the list has not taken: `true` a save, `false` an unsave, by the thing's id. */
export type Marks = Readonly<Record<string, boolean>>;

/** The app's `'$_key|pending'`, under the key of the list and the account whose it is. */
export const pendingKey = (listKey: string, account: string): string => `${listKey}|${account}|pending`;

/** What the marks ask of the world, so a test hands it stand-ins. */
export interface PendingDeps {
  store: Storage | null;
  /** The signed-in account's id, or null where nothing says it. */
  account: () => Promise<string | null>;
}

const live: PendingDeps = {
  get store() {
    return browserStorage();
  },
  // Bounded as a send is: a stalled network must not hold the line at the asking of whose press this is.
  account: () => withinTime(askMyAccountId(), SEND_TIMEOUT_MS, null),
};

/**
 * The account as the PAGE already holds it, asked of the world only when the page holds none (the round 17 review's S1). A press that
 * fails for want of a network, or on an ended session, cannot learn the account afterwards (`GET /me` fails the same way), but the page that
 * drew the heart read it once, at mount, and the app keeps its mark under the phone it already knows whatever the failure.
 */
export function knownFirst(known: () => string | null, deps: PendingDeps = live): PendingDeps {
  return {
    get store() {
      return deps.store;
    },
    account: async () => known() ?? deps.account(),
  };
}

/** This account's marks for a list; an unreadable or foreign value is none. */
export function readMarks(store: Storage | null, listKey: string, account: string): Marks {
  try {
    const raw = store?.getItem(pendingKey(listKey, account));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [id, saving] of Object.entries(parsed)) if (isApiId(id) && typeof saving === "boolean") out[id] = saving;
    return out;
  } catch {
    return {};
  }
}

/** Kept, or not: a refused write costs this browser the mark and nothing else. */
export function writeMarks(store: Storage | null, listKey: string, account: string, marks: Marks): void {
  try {
    if (Object.keys(marks).length === 0) store?.removeItem(pendingKey(listKey, account));
    else store?.setItem(pendingKey(listKey, account), JSON.stringify(marks));
  } catch {
    // Nothing else to do: the press simply does not survive the page.
  }
}

/** Whether this browser holds ANY account's marks for a list: a scan of the keys, never a request. */
export function holdsMarks(store: Storage | null, listKey: string): boolean {
  try {
    if (!store || typeof store.key !== "function") return false;
    const prefix = `${listKey}|`;
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(prefix) && k.endsWith("|pending") && (store.getItem(k) ?? "{}") !== "{}") return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Every unsent press this browser holds for these lists, of EVERY account, forgotten: what a sign-out leaves behind otherwise is the contractor
 * ids somebody tried to save, kept in a browser the next person uses (the round 17 review's L6; the offer drafts go the same way,
 * `forgetOnSignOut`). It is the person's own leaving that does it, not a session the API ended (that person is signed in again as the same
 * account, and their press is sent then, as the app's mark is). Never throws.
 */
export function forgetAllMarks(listKeys: readonly string[], store: Storage | null = browserStorage()): void {
  try {
    if (!store || typeof store.key !== "function") return;
    const gone: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.endsWith("|pending") && listKeys.some((list) => k.startsWith(`${list}|`))) gone.push(k);
    }
    for (const k of gone) store.removeItem(k);
  } catch {
    // A browser that refuses its storage keeps nothing to forget.
  }
}

/** The list the server answered, with the presses it has not taken laid over it: a save is in, an unsave is out. */
export function applyMarks(ids: readonly string[], marks: Marks): Set<string> {
  const next = new Set(ids);
  for (const [id, saving] of Object.entries(marks)) {
    if (saving) next.add(id);
    else next.delete(id);
  }
  return next;
}

/** A press the list did not take: kept for the next read, under the account's own key. Never throws. */
export async function keepMark(listKey: string, id: string, saving: boolean, deps: PendingDeps = live): Promise<void> {
  try {
    if (!deps.store || !isApiId(id)) return;
    const account = await deps.account();
    if (!account) return;
    writeMarks(deps.store, listKey, account, { ...readMarks(deps.store, listKey, account), [id]: saving });
  } catch {
    // Not kept: the press is the page's alone.
  }
}

/** A press the list took: an older mark of the same thing is out of date and goes (the later press is the one that counts). Asks
 *  nothing when this browser holds no mark. Never throws. */
export async function clearMark(listKey: string, id: string, deps: PendingDeps = live): Promise<void> {
  try {
    if (!deps.store || !holdsMarks(deps.store, listKey)) return;
    const account = await deps.account();
    if (!account) return;
    const marks = { ...readMarks(deps.store, listKey, account) };
    if (!(id in marks)) return;
    delete marks[id];
    writeMarks(deps.store, listKey, account, marks);
  } catch {
    // Left as it was: the next send of it is the same state.
  }
}

/** One line of sends for each list: the end of the last one queued, which never rejects. */
const lines = new Map<string, Promise<void>>();

/**
 * The end of the line as it stands NOW: what a read of the list waits for before it asks, as the app's `syncFromServer` does
 * (`final Future<void>? sending = _sending; if (sending != null) await sending;`, then `fetchSaved`): a read that goes out while a press is
 * still waiting is answered before the press lands, and draws the heart as it was before it (the round 18 review's B1). Presses queued
 * after this moment are not waited for: the page lays them over the answer (`pressed`).
 */
export function lineEnd(listKey: string): Promise<void> {
  return lines.get(listKey) ?? Promise.resolve();
}

/**
 * Runs `task` after every send queued before it for this list, and tells its answer: ONE LINE for the presses and the resends of a list, as
 * the app's `_enqueue` is one line for both (`SavedIdStore`: «Sends [id]'s still-to-send change after every send queued before it»). Without
 * it a resend of a save that is still out and the visitor's own unsave of the same thing reach the server in either order, and a PUT that
 * lands after the DELETE saves the thing again, undoing the visitor's unsave (the round 17 review's L5). A task that fails does not stop the
 * line. The line is bounded by what its tasks are: a send times out at `SEND_TIMEOUT_MS`, as the app's does, so one that never answers holds
 * the ones behind it for twenty seconds, not for ever.
 *
 * `born` is whose sign-in the task was queued under (`signInHands`, the app's `_generation`): once that has moved (the person left, or another
 * account signed in on this tab) the task does nothing and answers `ifDropped`, so a press made as one account is never sent as the next.
 */
export function inOrder<T>(listKey: string, task: () => Promise<T>, ifDropped: T, born: number = signInHands()): Promise<T> {
  const run = (lines.get(listKey) ?? Promise.resolve()).then(() => (signInHands() === born ? task() : ifDropped));
  lines.set(listKey, run.then(() => undefined, () => undefined));
  return run;
}

/**
 * This account's marks as they stand NOW, for the list a read has just answered to be laid over with: the app checks `_pending` when the answer
 * comes (`_pending[id] != false`), not as it stood when the read began (the round 18 review's R2-B1: a press whose send timed out while the read
 * waited for the line keeps its mark only after the resend had handed its own over). Asks nothing when this browser holds no mark; the account is
 * the page's (`knownFirst`), so a visitor with a mark and a page that knows whose it is costs no request. Never throws.
 */
export async function currentMarks(listKey: string, deps: PendingDeps = live): Promise<Marks> {
  try {
    if (!deps.store || !holdsMarks(deps.store, listKey)) return {};
    const account = await deps.account();
    return account ? readMarks(deps.store, listKey, account) : {};
  } catch {
    return {};
  }
}

/**
 * What is still to send, sent, one after another, in the order pressed (the app's `_enqueue`: a save and its undo at once could reach
 * the server in either order), in the same line as the visitor's own presses (`inOrder`). What is sent is read when its turn comes (the
 * app's `_send`: «what is sent is read when its turn comes, so a later edit is the one sent»): a press made meanwhile has changed the
 * mark, or taken it away, and the mark that is there then is the one that counts. `send` answers whether the list took it: `"taken"`
 * (including a thing gone, which the app takes as done) and `"self"` drop the mark, `"refused"` keeps it. The marks still held come back,
 * to be laid over the list the server answers. Nothing is asked when this browser holds none. Never throws.
 */
export async function resendMarks(
  listKey: string,
  send: (id: string, saving: boolean) => Promise<"taken" | "self" | "refused">,
  deps: PendingDeps = live,
): Promise<Marks> {
  try {
    if (!deps.store || !holdsMarks(deps.store, listKey)) return {};
    const account = await deps.account();
    if (!account) return {};
    const store = deps.store;
    // Whose sign-in these marks are sent under: if it changes hands while they wait, they are not sent as the next account.
    const born = signInHands();
    for (const id of Object.keys(readMarks(store, listKey, account))) {
      await inOrder(listKey, async () => {
        // Read at its turn: a press taken since has cleared this mark, and one refused since has put its own value in its place.
        const saving = readMarks(store, listKey, account)[id];
        if (saving === undefined) return;
        if ((await send(id, saving)) === "refused") return;
        if (signInHands() !== born) return;
        // Read again before dropping it: a press made while this one was out is a newer mark, and stays.
        const now = { ...readMarks(store, listKey, account) };
        if (now[id] !== saving) return;
        delete now[id];
        writeMarks(store, listKey, account, now);
      }, undefined, born);
    }
    return signInHands() === born ? readMarks(store, listKey, account) : {};
  } catch {
    return {};
  }
}
