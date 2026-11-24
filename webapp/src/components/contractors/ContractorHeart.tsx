// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { EASE, MEDIUM, FAST, seconds } from "@/lib/motion";
import { useHydrated } from "@/lib/useHydrated";
import { saySignInToUse } from "@/components/save/signInToUse";
import {
  HEART_TIP,
  heartState,
  pressHeart,
  savedContractors,
  sendContractor,
  viewerAccount,
  type IdsStore,
  type Sent,
  type ViewerStore,
} from "./savedContractors";

/**
 * The heart on a contractor: the app's `SaveContractorButton` (mobile-app/lib/ui/widgets/request/save_contractor_button.dart)
 * on the directory's card (contractor_card.dart), the home's strip (rated_workers_carousel.dart) and the contractor's own page
 * (each_worker_page.dart): its tooltips and its confirmation word for word, a filled heart in the app's red once saved.
 *
 *  - WHO SEES IT: everybody, a guest too, who sees it drawn as not saved (the app: «A guest sees the heart, drawn as not saved, and a
 *    tap saves nothing and says «سجل الدخول لاستخدام حسابك»»; the owner, 24 Nov 2026: «the user can't save anything unless they are
 *    signed in»); a moderator as anybody. NOT on the visitor's own card or profile («saving yourself to your own shortlist is
 *    nonsense»: `viewerIsContractor`), nor for a row with no account id of its own («a row with none offers no heart»), nor on a
 *    Firebase build (a card there is addressed by a phone, which names nothing the API serves).
 *  - WHAT A PRESS DOES: for a guest, says «سجل الدخول لاستخدام حسابك» and nothing else (no list, no storage, no request). For a signed-in
 *    visitor the heart changes at once, and is sent (PUT or DELETE /me/saved/contractor/:id);
 *    the heart STAYS as pressed, whatever the list answers, and the word shows for two seconds, as the app's SnackBar always
 *    does; a press the list did not take is kept in this browser, under the account's own key, and sent again at the next read
 *    (`savedPending.ts`, the app's `_pending`). The save tells the CONTRACTOR
 *    («أُضيف ملفك إلى المفضلة», once per saver, from the database's own trigger, never who) and nobody else.
 *  - ONE COPY PER PAGE (`savedContractors.ts`): every heart on a page reads the same list, so saving from the profile fills the
 *    card behind it, and one read serves them all — never one per card.
 *
 * It is a sibling of the card's link, never inside it (a button in a link is two targets in one), laid over the card's end
 * corner. Transform and opacity only, and a still heart under `prefers-reduced-motion`.
 */
export function ContractorHeart({ id, look = "card", onNoDoor }: {
  id: string;
  look?: "card" | "page";
  /** The page's gate (`SaveToggle`) draws the door's room; told `true` when this heart is gone for good because the profile is the visitor's own
   *  (the account read, or a press the list refused with 409 `self`), and `false` when it leaves or comes back: the room goes with the door. */
  onNoDoor?: (gone: boolean) => void;
}) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  // Not in the server's HTML, nor before hydration says who is looking: a signed-in visitor's browser must not draw a guest's heart first.
  const hydrated = useHydrated();
  if (builtSignIn !== "api" || !id) return null;
  if (marked) return <HeartLive id={id} look={look} store={savedContractors} send={sendContractor} viewer={viewerAccount} onNoDoor={onNoDoor} />;
  return hydrated ? <GuestHeart look={look} /> : null;
}

/** A guest's heart: drawn as not saved, and a tap says why nothing is saved (`signedInOrToast`) and does nothing else. */
export function GuestHeart({ look, say = saySignInToUse }: { look: "card" | "page"; say?: () => void }) {
  return <HeartButton saved={false} look={look} onPress={() => say()} />;
}

/** The heart over the stores a signed-in visitor has. Exported for the tests, which hand it stand-ins. */
export function HeartLive({ id, look, store, send, viewer, onNoDoor }: {
  id: string;
  look: "card" | "page";
  store: IdsStore;
  send: (id: string, on: boolean) => Promise<Sent>;
  viewer: ViewerStore;
  onNoDoor?: (gone: boolean) => void;
}) {
  const ids = useSyncExternalStore(store.subscribe, store.snapshot, () => null);
  const me = useSyncExternalStore(viewer.subscribe, viewer.snapshot, () => null);
  const [busy, setBusy] = useState(false);

  // The profile is the visitor's own (`viewerIsContractor`): the heart is gone for good, and the room the page's gate holds for it goes too.
  const own = me === id;
  useEffect(() => {
    onNoDoor?.(own);
    return () => onNoDoor?.(false);
  }, [own, onNoDoor]);

  // Nothing until the list is read, and none on the visitor's own card (`heartState`).
  const saved = heartState(ids, me, id);
  if (saved === null) return null;

  async function press() {
    if (busy) return;
    setBusy(true);
    try {
      await pressHeart(id, !saved, { store, send, viewer });
    } finally {
      setBusy(false);
    }
  }

  return <HeartButton saved={saved} busy={busy} look={look} onPress={press} />;
}

/** The button alone, as the page draws it for a state: no store, no read. */
export function HeartButton({ saved, busy = false, look, onPress }: {
  saved: boolean;
  busy?: boolean;
  look: "card" | "page";
  onPress?: () => void;
}) {
  const reduced = useReducedMotion();
  const tip = saved ? HEART_TIP.on : HEART_TIP.off;
  const card = look === "card";

  const button = (
    <motion.button
      type="button"
      data-save-door=""
      onClick={onPress}
      disabled={busy}
      aria-pressed={saved}
      aria-label={tip}
      title={tip}
      whileTap={reduced ? undefined : { scale: 0.86 }}
      className={
        card
          ? `relative grid size-8 place-items-center rounded-full transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-accent ${
              saved ? "bg-[#D1435B]/10 text-[#D1435B]" : "text-ink-faint hover:bg-card hover:text-[#D1435B]"
            }`
          : `btn relative flex-1 border text-sm ${
              saved
                ? "border-[#D1435B]/30 bg-[#D1435B]/10 text-[#D1435B] hover:bg-[#D1435B]/15"
                : "border-line bg-card text-ink-muted hover:border-[#D1435B]/40 hover:text-[#D1435B]"
            }`
      }
    >
      {/* Saved now: a ring bursts out of the heart as it fills (transform and opacity; none under reduced motion, and none
          for a contractor already saved when the page was drawn). */}
      <AnimatePresence initial={false}>
        {saved && !reduced && (
          <motion.span
            key="burst"
            aria-hidden="true"
            data-burst=""
            initial={card ? { scale: 0.55, opacity: 0.75 } : { scale: 0.96, opacity: 0.7 }}
            animate={card ? { scale: 1.7, opacity: 0 } : { scale: 1.12, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(MEDIUM + FAST), ease: EASE.enter }}
            className="pointer-events-none absolute inset-0 rounded-[inherit] border-2 border-[#D1435B]"
          />
        )}
      </AnimatePresence>
      <motion.svg
        key={saved ? "on" : "off"}
        initial={reduced ? false : { scale: 0.6, opacity: 0.4 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: seconds(MEDIUM), ease: EASE.pop }}
        aria-hidden="true"
        width={card ? 18 : 16}
        height={card ? 18 : 16}
        viewBox="0 0 24 24"
        fill={saved ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 20.3 4.6 13a4.7 4.7 0 0 1 6.6-6.6l.8.8.8-.8A4.7 4.7 0 0 1 19.4 13z" />
      </motion.svg>
      {!card && (saved ? "محفوظ" : "حفظ")}
    </motion.button>
  );

  // On a card, the corner over the card's end, beside the name (which makes room for it once it is drawn: `data-save`). It
  // rises with the card when the card's link is hovered or focused (`.lift`, in the card's `group/ctr`), so the two move as one.
  return card ? (
    <div
      data-save=""
      className="absolute end-2.5 top-2.5 z-30 transition-transform duration-medium ease-out group-has-[a:hover]/ctr:-translate-y-1 group-has-[a:focus]/ctr:-translate-y-1 motion-reduce:transition-none motion-reduce:group-has-[a:hover]/ctr:translate-y-0 motion-reduce:group-has-[a:focus]/ctr:translate-y-0"
    >
      {button}
    </div>
  ) : (
    button
  );
}
