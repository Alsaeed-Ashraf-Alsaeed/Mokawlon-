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
 * Signed-out visitors see nothing rather than a heart that scolds them; the
 * app's device-local guest shortlist has no web equivalent to promise.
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
import { HEART_SAID, HEART_SAID_MS, HEART_TIP, SAVED_SAID, SAVED_SAID_MS, SAVE_TIP } from "@/lib/models/savedWords";
import type { SavedKind } from "@/lib/models/saved";

export type { SavedKind } from "@/lib/models/saved";

/** The tooltips, the app's: the heart's on a contractor, a property advert and a marketplace listing (save_contractor_button.dart,
 *  save_property_button.dart, save_listing_button.dart: one pair), and the project bookmark's (save_request_button.dart: «حفظ الطلب» and
 *  «إزالة من الطلبات المحفوظة»). One definition (`@/lib/models/savedWords`), also the heart's and the card bookmark's. */
const TITLE: Record<SavedKind, { on: string; off: string }> = {
  saved: HEART_TIP,
  savedProperties: HEART_TIP,
  savedGoods: HEART_TIP,
  savedRequests: SAVE_TIP,
};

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
}: {
  kind: SavedKind;
  /** Already in the shape that shortlist keys by — see the table above. */
  itemId: string;
  className?: string;
  /** Icon only, for a card corner rather than a detail page's button row. */
  compact?: boolean;
}) {
  // Null until the engine answers, and for nobody or for the visitor's own profile, which is no shortlist entry.
  const [saved, setSaved] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const held = useContext(OwnHeldContext);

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
      // The press was kept (the list took it, or Firebase wrote it): say so, in the app's words.
      if (now === on) sayPressed(kind, on);
    } finally {
      setBusy(false);
    }
  }

  const label = saved ? TITLE[kind].on : TITLE[kind].off;

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={saved}
      aria-label={label}
      title={label}
      className={
        className ||
        (compact
          ? `grid size-9 place-items-center rounded-full border backdrop-blur transition-colors duration-fast ${
              saved
                ? "border-red-200 bg-red-50 text-red-600"
                : "border-line bg-card/90 text-ink-faint hover:text-accent"
            }`
          : `btn flex-1 border text-sm ${
              saved
                ? "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                : "border-line bg-card text-ink-muted hover:border-accent/40 hover:text-accent"
            }`)
      }
    >
      <svg
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill={saved ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.6l.8.8.8-.8A4.7 4.7 0 0 1 19.4 13z" />
      </svg>
      {!compact && (saved ? "محفوظ" : "حفظ")}
    </button>
  );
}
