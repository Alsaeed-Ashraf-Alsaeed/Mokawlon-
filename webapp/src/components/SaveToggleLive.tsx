// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The web heart, for all four shortlists.
 *
 * `SavePropertyToggleLive` covered `savedProperties` and nothing else, so a
 * visitor could bookmark a listing but not a contractor, a project or a
 * marketplace item — while `/me/saved` had headings for all four and rendered
 * two of them as bare counts. This is the same component generalised over the
 * collection, because the four differ only in where the document goes and how
 * its id is built:
 *
 * | shortlist         | id                    | why                            |
 * |-------------------|-----------------------|--------------------------------|
 * | `saved`           | the contractor's phone| a phone is unique on its own   |
 * | `savedProperties` | the listing id        | top-level collection           |
 * | `savedGoods`      | `sellerPhone|date`    | unique only within its seller  |
 * | `savedRequests`   | `customerPhone|date`  | unique only within its customer|
 *
 * Every one of them is `allow read/create/update/delete: if isOwner(phone)` and
 * carries nothing but a timestamp — the id is the content. A shortlist says who
 * somebody is considering hiring, so none of them is world-readable.
 *
 * A signed-out visitor is not asked anything here (`SaveToggle` draws the button for them, as not saved, and its tap says «سجل الدخول
 * لاستخدام حسابك»): the app's guest saves nothing (the owner, 24 Nov 2026), so there is no list of theirs to read or keep.
 * This half is the signed-in visitor's alone. In a Firebase build a signed-out visitor still sees nothing.
 *
 * On the new backend (W-2u) every one of the four is keyed by the API's own id
 * of the thing, and the toggle asks the build's engine (`save/saveChoice.ts`):
 * Firebase's makes the reads and writes this file made, the API's sends L1–L3.
 * Since W-2v the property page draws this toggle too, and
 * `SavePropertyToggleLive` is gone: it wrote the same document.
 */
import { useContext, useEffect, useState } from "react";
import { loadSaveEngine } from "./save/saveChoice";
import { OwnHeldContext } from "./ownHeld";
import { toast, type ToastOptions } from "@/components/ui/toastStore";
import { HEART_SAID, HEART_SAID_MS, SAVED_SAID, SAVED_SAID_MS } from "@/lib/models/savedWords";
import type { SavedKind } from "@/lib/models/saved";
import { SaveToggleButton } from "./SaveToggleButton";

export type { SavedKind } from "@/lib/models/saved";

/** The SnackBar after a press, the app's: «تمت الإضافة إلى المفضلة» / «تمت الإزالة من المفضلة» for the three hearts, «حُفظ الطلب — تجده في
 *  «الطلبات المحفوظة»» / «أُزيل الطلب من المحفوظة» for the project's bookmark, two seconds. */
const SAID: Record<SavedKind, { on: string; off: string; ms: number }> = {
  saved: { ...HEART_SAID, ms: HEART_SAID_MS },
  savedProperties: { ...HEART_SAID, ms: HEART_SAID_MS },
  savedGoods: { ...HEART_SAID, ms: HEART_SAID_MS },
  savedRequests: { ...SAVED_SAID, ms: SAVED_SAID_MS },
};

/** What the toggle says after a press the list took, as the site's toast: one place on the page for every confirmation, read out to a
 *  screen reader by the Toaster's live region. A press the list refused puts the toggle back and says nothing, so the word never
 *  contradicts what the toggle shows. */
export function sayPressed(
  kind: SavedKind, on: boolean, say: (message: string, options?: ToastOptions) => unknown = toast,
): void {
  const words = SAID[kind];
  say(on ? words.on : words.off, { tone: on ? "success" : "info", duration: words.ms });
}

export function SaveToggleLive({
  kind,
  itemId,
  className = "",
  compact = false,
  onNoDoor,
}: {
  kind: SavedKind;
  /** Already in the shape that shortlist keys by — see the table above. */
  itemId: string;
  className?: string;
  /** Icon only, for a card corner rather than a detail page's button row. */
  compact?: boolean;
  /** Told `true` when the door is gone for good (the list refused a press as the visitor's own item), and `false` when this half leaves the
   *  page: the gate in front of it draws the door's room, and takes it away with the door (the round 17 review of batch G, R4-L2). */
  onNoDoor?: (gone: boolean) => void;
}) {
  // Null until the engine answers, and for nobody or for the visitor's own profile, which is no shortlist entry.
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const held = useContext(OwnHeldContext);

  // The room the gate holds is the door's, not this half's: when this half leaves (a sign-out swaps in the guest's door), the room is wanted again.
  useEffect(() => () => onNoDoor?.(false), [onNoDoor]);

  useEffect(() => {
    if (!itemId) return;
    let cancelled = false;
    void loadSaveEngine()
      .then((engine) => engine.open(kind, itemId))
      .then((on) => {
        if (!cancelled) setSaved(on);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, itemId]);

  // Held: the page's owner-only read has not answered (`HiddenFromOwner readsEarly`). The list above is already being read, and nothing is
  // drawn until the answer says this is not the visitor's own item, so an owner never sees it and the box it sits in stays empty.
  if (saved === null || held) return null;

  async function toggle() {
    setBusy(true);
    try {
      const on = !saved;
      const now = await (await loadSaveEngine()).set(kind, itemId, on);
      setSaved(now);
      // The list refused it as the visitor's own item: nothing is drawn for good, so the room goes too.
      if (now === null) onNoDoor?.(true);
      // The press was kept (the list took it, or Firebase wrote it): say so, in the app's words.
      if (now === on) sayPressed(kind, on);
    } finally {
      setBusy(false);
    }
  }

  return <SaveToggleButton kind={kind} saved={saved} busy={busy} onPress={toggle} className={className} compact={compact} />;
}
