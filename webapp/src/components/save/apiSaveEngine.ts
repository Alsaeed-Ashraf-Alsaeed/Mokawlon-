// منصة مقاولون — the save toggle on the new backend (W-2u), as the app's API build saves (SavedApi over L1–L3): the
// list of a kind read when a toggle opens, a save PUT and an unsave DELETE by the API's own id, signed by the session's
// cookies. Nothing rings anyone: a save is the visitor's own list.
import { saveItem, savedIds, unsaveItem, type ApiSavedKind } from "@/lib/api/saved";
import type { SavedKind } from "@/lib/models/saved";
import type { SaveEngine } from "./saveEngine";

/** The site's four shortlists by the API's names for them (core's SAVED_KINDS). */
export const API_SAVED_KIND: Record<SavedKind, ApiSavedKind> = {
  saved: "contractor",
  savedRequests: "request",
  savedGoods: "listing",
  savedProperties: "property",
};

// The list is read each time a toggle opens and kept nowhere else: the toggle holds what it drew. Not shared between
// toggles, because a module outlives every client navigation the site makes — a sign-out and another account's
// sign-in among them (router.replace) — and the page it came back to would draw the last account's list (the W-2u
// review). Null for nobody signed in (L1's 401); a failed read is an empty list, as Firebase's failed read is unsaved.
const listOf = (kind: ApiSavedKind): Promise<Set<string> | null> =>
  savedIds(kind).then((r) => (r.ok ? new Set(r.data.ids) : r.status === 401 ? null : new Set<string>()));

export const apiSaveEngine: SaveEngine = {
  async open(kind, itemId) {
    if (!itemId) return null;
    const list = await listOf(API_SAVED_KIND[kind]);
    return list === null ? null : list.has(itemId);
  },

  async set(kind, itemId, on) {
    const k = API_SAVED_KIND[kind];
    const r = on ? await saveItem(k, itemId) : await unsaveItem(k, itemId);
    // L2's 409 `self`: the visitor's own profile, which the page cannot tell before asking (it knows no account id).
    if (!r.ok && r.status === 409 && r.error.reason === "self") return null;
    // L2's 404: the thing is gone, and nothing was saved.
    return r.ok ? on : !on;
  },
};
