// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The icons «عروضي» draws, one per Material icon the app's my_offers_page.dart and offer_updates.dart name, as inline
 * strokes in `currentColor` (no icon font, nothing to fetch). Pure markup: a server card and a client chip draw the same.
 */

/** The app's icon each name stands for, in the comment beside it. */
export type OfferIconName =
  | "chat" // Icons.chat_bubble_outline
  | "star" // Icons.star_rounded
  | "chevron" // Icons.chevron_left
  | "place" // Icons.place_outlined
  | "person" // Icons.person_outline
  | "schedule" // Icons.schedule
  | "materials" // Icons.inventory_2_outlined
  | "visitFirst" // Icons.location_searching
  | "priceChange" // Icons.price_change_outlined
  | "handshake" // Icons.handshake_outlined
  | "declined" // Icons.do_not_disturb_on_outlined
  | "event" // Icons.event_outlined
  | "eventAvailable" // Icons.event_available_outlined
  | "eventBusy" // Icons.event_busy_outlined
  | "sort" // Icons.swap_vert
  | "check" // Icons.check
  | "offer" // Icons.local_offer_outlined
  | "stages"; // Icons.list_alt_outlined

const CALENDAR = (
  <>
    <rect x="3" y="4.5" width="18" height="17" rx="2.5" />
    <path d="M16 2.5v4M8 2.5v4M3 10h18" />
  </>
);

const PATHS: Record<OfferIconName, React.ReactNode> = {
  chat: <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />,
  star: (
    <path
      fill="currentColor"
      stroke="none"
      d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"
    />
  ),
  chevron: <path d="m15 18-6-6 6-6" />,
  place: (
    <>
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  person: (
    <>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </>
  ),
  schedule: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 6.5V12l3.6 2.1" />
    </>
  ),
  materials: (
    <>
      <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
      <path d="M12 22V12M3.3 7l7.7 4.73a2 2 0 0 0 2 0L20.7 7" />
    </>
  ),
  visitFirst: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M2 12h3M19 12h3M12 2v3M12 19v3" />
    </>
  ),
  priceChange: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2.5" />
      <path d="M12 8.5v7M14.2 10.1c-.4-.7-1.2-1.1-2.2-1.1-1.3 0-2.2.7-2.2 1.6 0 2.1 4.5 1 4.5 3.2 0 .9-1 1.6-2.3 1.6-1 0-1.9-.4-2.3-1.1" />
    </>
  ),
  handshake: (
    <>
      <path d="m11 17 2 2a1 1 0 1 0 3-3" />
      <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" />
      <path d="m21 3 1 11h-2M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8" />
    </>
  ),
  declined: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M8 12h8" />
    </>
  ),
  event: CALENDAR,
  eventAvailable: (
    <>
      {CALENDAR}
      <path d="m9 15.5 2 2 4-4" />
    </>
  ),
  eventBusy: (
    <>
      {CALENDAR}
      <path d="m14 13.5-4 4m0-4 4 4" />
    </>
  ),
  sort: <path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16" />,
  check: <path d="M20 6 9 17l-5-5" />,
  offer: (
    <>
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
      <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
    </>
  ),
  stages: <path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13" />,
};

export function OfferIcon({ name, className = "size-4", strokeWidth = 1.9 }: { name: OfferIconName; className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}
