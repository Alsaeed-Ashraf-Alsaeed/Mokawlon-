// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The web heart's button, for all four shortlists, without the engine behind it: what `SaveToggleLive` draws for a signed-in visitor
 * once the engine has answered, and what `SaveToggle` draws for a guest, who saves nothing (the owner, 24 Nov 2026: «the user can't
 * save anything unless they are signed in»): drawn as not saved, and a tap says «سجل الدخول لاستخدام حسابك» (`saySignInToUse`). It
 * lives on its own so the gate in front of the lazy half can draw it without fetching the half.
 */
import { HEART_TIP, SAVE_TIP } from "@/lib/models/savedWords";
import type { SavedKind } from "@/lib/models/saved";

/** The tooltips, the app's: the heart's on a contractor, a property advert and a marketplace listing (save_contractor_button.dart,
 *  save_property_button.dart, save_listing_button.dart: one pair), and the project bookmark's (save_request_button.dart: «حفظ الطلب» and
 *  «إزالة من الطلبات المحفوظة»). One definition (`@/lib/models/savedWords`), also the heart's and the card bookmark's. */
const TITLE: Record<SavedKind, { on: string; off: string }> = {
  saved: HEART_TIP,
  savedProperties: HEART_TIP,
  savedGoods: HEART_TIP,
  savedRequests: SAVE_TIP,
};

/** The button alone, as the page draws it for a state: no engine, no read. */
export function SaveToggleButton({
  kind,
  saved,
  busy = false,
  onPress,
  className = "",
  compact = false,
}: {
  kind: SavedKind;
  saved: boolean;
  busy?: boolean;
  onPress: () => void;
  className?: string;
  /** Icon only, for a card corner rather than a detail page's button row. */
  compact?: boolean;
}) {
  const label = saved ? TITLE[kind].on : TITLE[kind].off;

  return (
    <button
      type="button"
      data-save-door=""
      onClick={onPress}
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
