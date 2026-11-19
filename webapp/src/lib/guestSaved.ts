// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A guest's saved projects, kept in this browser as the app keeps them on the handset (`SavedIdStore`,
 * saved_contractors.dart: «Works for guests: the shortlist is device-local first, and a contractor browsing before
 * signing in is exactly who wants to keep a job for later» — save_request_button.dart).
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
import { myAccount } from "@/lib/api/reviewReplies";

/** The app's preferences key for the projects shortlist (`savedRequests`, its API build's `.api`). */
export const GUEST_SAVED_KEY = "savedRequests.api";

/** The app's scoped key for an account's own list: here, the mark that this account has inherited on this browser. */
export const accountKey = (account: string): string => `${GUEST_SAVED_KEY}|${account}`;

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

/** The guest's saved ids: the API's alone, each once; an unreadable or foreign list is none. */
export function readGuestSaved(store: Storage | null = browserStorage()): string[] {
  try {
    const raw = store?.getItem(GUEST_SAVED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? [...new Set(parsed.filter(isApiId))] : [];
  } catch {
    return [];
  }
}

/** Kept, or not: a refused write costs this browser the save and nothing else. */
export function writeGuestSaved(ids: readonly string[], store: Storage | null = browserStorage()): void {
  try {
    store?.setItem(GUEST_SAVED_KEY, JSON.stringify([...new Set(ids.filter(isApiId))]));
  } catch {
    // Nothing else to do: the bookmark simply does not survive the tab.
  }
}

/** The list with `id` saved or unsaved. */
export function toggledGuest(ids: readonly string[], id: string, on: boolean): string[] {
  const rest = ids.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}

/** What the inheritance needs, stood in by the tests. */
export interface Handover {
  store: Storage | null;
  account: () => Promise<{ ok: true; data: { id: string } } | { ok: false }>;
  save: (id: string) => Promise<{ ok: boolean }>;
}

const live: Handover = {
  get store() {
    return browserStorage();
  },
  account: async () => {
    const r = await myAccount();
    return r.ok ? { ok: true, data: { id: r.data.id } } : { ok: false };
  },
  save: (id) => saveItem("request", id),
};

let handing: Promise<number> | null = null;

/**
 * At sign-in, the signed-in account takes this browser's guest list, once: nothing is read when there is no guest list
 * (one account read when there is), nothing is sent again for an account that already took it here, and the guest's
 * list stays as it is for the next guest (the app's `load(owner:)`). A project gone since (L2's 404) is skipped. The
 * number taken, so a page drawn from the server's list knows to read it again. One hand-over at a time per tab.
 */
export function handGuestSavedOnce(deps: Handover = live): Promise<number> {
  handing ??= (async () => {
    const guest = readGuestSaved(deps.store);
    if (guest.length === 0) return 0;
    const who = await deps.account();
    if (!who.ok) return 0;
    const key = accountKey(who.data.id);
    try {
      if (deps.store?.getItem(key) != null) return 0;
    } catch {
      return 0;
    }
    let taken = 0;
    for (const id of guest) {
      if ((await deps.save(id)).ok) taken += 1;
    }
    try {
      deps.store?.setItem(key, JSON.stringify(guest));
    } catch {
      // Unmarked, the next sign-in offers the same ids again, which L2 takes as the same state.
    }
    return taken;
  })().finally(() => {
    handing = null;
  });
  return handing;
}
