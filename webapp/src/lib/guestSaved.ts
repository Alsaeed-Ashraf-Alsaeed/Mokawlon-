// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A guest's saved projects, kept in this browser as the app keeps them on the handset (`SavedIdStore`,
 * saved_contractors.dart: «Works for guests: the shortlist is device-local first, and a contractor browsing before
 * signing in is exactly who wants to keep a job for later» — save_request_button.dart). And a guest's hearted contractors,
 * the same way (save_contractor_button.dart: «Works for guests: the shortlist is device-local first, and a guest browsing
 * the directory is exactly the person most likely to want to keep a name before deciding to sign up»), under the key of
 * their own list.
 *
 * The app's store, at sign-in (`load(owner:)`): «An account with no scoped list yet inherits the device's unscoped one
 * once», and the guest's own list stays the device's, for the next guest. The app's account list is device-local first,
 * mirrored to the server; the site's IS the server's (L1–L3), so the account's inheriting it is the guest's ids saved
 * through L2 — once per account per browser, as the app's once per account per handset (the lead's decision of 19 Nov
 * 2026: «if it merges into the account, merge through the API»).
 *
 * Every access to the browser's storage is in a try: a private window, blocked site data or a full disk must never
 * break a board; without it a guest simply keeps nothing.
 */
import { saveItem } from "@/lib/api/saved";
import { askMyAccountId } from "@/lib/api/ownAdvert";

/** The app's preferences key for the projects shortlist (`savedRequests`, its API build's `.api`). */
export const GUEST_SAVED_KEY = "savedRequests.api";

/** The app's preferences key for the contractors shortlist (`savedContractorsStore`'s `savedContractors`, its API build's `.api`):
 *  the heart on a contractor works for a guest as the bookmark on a project does, and is kept in this browser the same way. */
export const GUEST_CONTRACTORS_KEY = "savedContractors.api";

/** The app's scoped key for an account's own list: here, the mark that this account has inherited on this browser. */
export const accountKey = (account: string, key: string = GUEST_SAVED_KEY): string => `${key}|${account}`;

/** One of the API's own ids — a uuid, the only shape L2 takes (saved_remote.dart's `isApiId`). */
export function isApiId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

/** The browser's storage, or none (no window, or a browser that refuses it). */
export function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The guest's saved ids (the projects', or another list's by `key`): the API's alone, each once; an unreadable or foreign
 *  list is none. */
export function readGuestSaved(store: Storage | null = browserStorage(), key: string = GUEST_SAVED_KEY): string[] {
  try {
    const raw = store?.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? [...new Set(parsed.filter(isApiId))] : [];
  } catch {
    return [];
  }
}

/** Kept, or not: a refused write costs this browser the save and nothing else. */
export function writeGuestSaved(ids: readonly string[], store: Storage | null = browserStorage(), key: string = GUEST_SAVED_KEY): void {
  try {
    store?.setItem(key, JSON.stringify([...new Set(ids.filter(isApiId))]));
  } catch {
    // Nothing else to do: the bookmark simply does not survive the tab.
  }
}

/** The list with `id` saved or unsaved. */
export function toggledGuest(ids: readonly string[], id: string, on: boolean): string[] {
  const rest = ids.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}

/** What the inheritance needs, stood in by the tests. `key` is the list's: the projects' when none. */
export interface Handover {
  store: Storage | null;
  account: () => Promise<{ ok: true; data: { id: string } } | { ok: false }>;
  save: (id: string) => Promise<{ ok: boolean }>;
  key?: string;
}

/** The signed-in account, by the page's one `GET /me` (`askMyAccountId`, which the cards' own-card check and a profile's own check
 *  share while it is in flight): a browser that holds a guest list pays NO second read of the account for its hand-over (round 16's
 *  review, H-L1: it asked `myAccount()` of its own, so a page with hearts sent two `/me`). */
const account: Handover["account"] = async () => {
  const id = await askMyAccountId();
  return id ? { ok: true, data: { id } } : { ok: false };
};

const live: Handover = {
  get store() {
    return browserStorage();
  },
  account,
  save: (id) => saveItem("request", id),
};

/** The contractors' list: the same inheritance, saved through L2 as `contractor`. */
const liveContractors: Handover = {
  get store() {
    return browserStorage();
  },
  account,
  save: (id) => saveItem("contractor", id),
  key: GUEST_CONTRACTORS_KEY,
};

// One hand-over at a time per list and per tab.
const handing = new Map<string, Promise<number>>();

/**
 * At sign-in, the signed-in account takes this browser's guest list, once: nothing is read when there is no guest list
 * (one account read when there is), nothing is sent again for an account that already took it here, and the guest's
 * list stays as it is for the next guest (the app's `load(owner:)`). A project gone since (L2's 404) is skipped. The
 * number taken, so a page drawn from the server's list knows to read it again. One hand-over at a time per tab.
 */
export function handGuestSavedOnce(deps: Handover = live): Promise<number> {
  return handOnce(deps);
}

/** The same, for the contractors the guest hearted: a contractor gone since (404) or the account's own profile (409
 *  `self`) is skipped, as the app's `SavedApi.save` takes both as done. */
export function handGuestContractorsOnce(deps: Handover = liveContractors): Promise<number> {
  return handOnce(deps);
}

function handOnce(deps: Handover): Promise<number> {
  const listKey = deps.key ?? GUEST_SAVED_KEY;
  const running = handing.get(listKey);
  if (running) return running;
  const run = (async () => {
    const guest = readGuestSaved(deps.store, listKey);
    if (guest.length === 0) return 0;
    const who = await deps.account();
    if (!who.ok) return 0;
    const mark = accountKey(who.data.id, listKey);
    try {
      if (deps.store?.getItem(mark) != null) return 0;
    } catch {
      return 0;
    }
    let taken = 0;
    for (const id of guest) {
      if ((await deps.save(id)).ok) taken += 1;
    }
    try {
      deps.store?.setItem(mark, JSON.stringify(guest));
    } catch {
      // Unmarked, the next sign-in offers the same ids again, which L2 takes as the same state.
    }
    return taken;
  })().finally(() => {
    handing.delete(listKey);
  });
  handing.set(listKey, run);
  return run;
}
