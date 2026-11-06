// منصة مقاولون — the view counters on Firebase (W-2x): their writes, moved here word for word from
// BumpPropertyViewsLive.tsx and BumpRequestViewsLive.tsx, behind the same checks in the same order — somebody signed
// in, then the tab's guard under the same keys. Signed-in viewers only — the rule is `counterMovesForward('views')`
// for a session, and an Admin write would count every crawler — and a property's owner not counted, read from its
// document rather than passed in (see BumpPropertyViews).
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc, increment, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { firstInTab } from "./firstInTab";
import type { ViewEngine } from "./viewEngine";

/** The signed-in account once Firebase has restored it, as the counters' session hook read it. */
const signedIn = (): Promise<User | null> =>
  new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user) => {
      off();
      resolve(user);
    });
  });

export const firebaseViewEngine: ViewEngine = {
  // One document read before the write, for signed-in viewers only.
  async property(propertyId) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone || !propertyId) return;
    if (!firstInTab(`propertyViewed:${propertyId}`)) return;
    const ref = doc(db, "properties", propertyId);
    try {
      const snap = await getDoc(ref);
      const owner = String(snap.data()?.ownerPhone ?? "");
      // The owner's own opens do not count. Digits only, as the previous
      // comparison did: the two sides come from different stores and one may
      // carry a `+`.
      if (owner.replace(/\D/g, "") === phone.replace(/\D/g, "")) return;
      await setDoc(ref, { views: increment(1) }, { merge: true });
    } catch {
      // A lost view is not worth an error surface, and not counting is the
      // safe direction when we cannot tell whose page this is.
    }
  },

  // `customerPhone|date`, the document's address (ownedItemId); a phone holds no `|`.
  async request(key) {
    const phone = (await signedIn())?.uid ?? null;
    const cut = key.indexOf("|");
    const customerPhone = cut > 0 ? key.slice(0, cut) : "";
    const date = cut > 0 ? key.slice(cut + 1) : "";
    if (!phone || !customerPhone || !date) return;
    if (!firstInTab(`viewed:${customerPhone}:${date}`)) return;
    // `set` + `merge` rather than `update`, matching the app — older documents
    // predate the `views` key.
    await setDoc(
      doc(db, "users", customerPhone, "askedServices", date),
      { views: increment(1) },
      { merge: true },
    ).catch(() => {
      // A lost view is not worth an error surface.
    });
  },
  // The site's Firebase build never counted a listing's or an announcement's view, and the new version only changes
  // the new backend's (owner, "new version only"): both are no-ops here, called by no Firebase page.
  async listing() {},
  async ad() {},
};
