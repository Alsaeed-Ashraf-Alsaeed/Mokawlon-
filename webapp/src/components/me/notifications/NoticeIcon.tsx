// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { noticeIcon, type NoticeGlyph } from "@/lib/models/notification";

/**
 * The inbox's own motion, in CSS, so it runs on the first paint with no script: each row's glyph pops in just after its row
 * rises (`Reveal`'s `--i`, inherited, so the glyph keeps its row's place in the stagger). Transform and opacity only, the
 * site's tokens, and nothing at all under `prefers-reduced-motion`: the glyph is drawn where it rests, never left waiting out a
 * delay. React hoists the sheet once per page (`href` + `precedence`). Area styles live in the area's components (BRIEF).
 */
export const NOTICE_MOTION_CSS = `
@keyframes mk-notice-pop { from { opacity: 0; transform: scale(.4) rotate(-14deg); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: no-preference) {
  .mk-notice-icon { animation: mk-notice-pop var(--duration-slow) var(--ease-pop) both; animation-delay: calc(min(var(--i, 0), var(--stagger-max)) * var(--stagger-step) + 140ms); }
}
`;

export function NoticeMotion() {
  return (
    <style href="mk-notice-motion" precedence="default">
      {NOTICE_MOTION_CSS}
    </style>
  );
}

/**
 * A notice type's glyph (notification_tile.dart `notificationTypeIcon`): the tile the app draws at the row's start, in the
 * type's colour (`--tone`, set by the row), stronger while unread. The pop is on the outer box and the hover's lift on the
 * inner one, so the animation's resting frame never pins the hover's transform.
 */
export function NoticeIcon({ type, read }: { type: string; read: boolean }) {
  const glyph = noticeIcon(type);
  return (
    <span aria-hidden="true" data-glyph={glyph} className="mk-notice-icon mt-0.5 grid size-10 shrink-0 place-items-center">
      <span className="relative grid size-full place-items-center rounded-[11px] transition-transform duration-medium ease-pop group-hover:-rotate-6 group-hover:scale-110 group-active:scale-95">
        <span className={`absolute inset-0 rounded-[inherit] bg-[var(--tone)] transition-opacity duration-slow ${read ? "opacity-[.08]" : "opacity-[.16]"}`} />
        <span className={`relative text-[var(--tone)] transition-opacity duration-slow ${read ? "opacity-60" : "opacity-100"}`}>
          <NoticeGlyphSvg glyph={glyph} />
        </span>
      </span>
    </span>
  );
}

/** The nineteen glyphs, inline for the reason `MeNavIcon` is: their paths weigh less than any package that could supply them. */
export function NoticeGlyphSvg({ glyph, size = 20 }: { glyph: NoticeGlyph; size?: number }) {
  const c = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  const STAR = "M12 3.8l2.45 4.97 5.48.8-3.96 3.86.93 5.46L12 16.31l-4.9 2.58.93-5.46-3.96-3.86 5.48-.8z";
  switch (glyph) {
    case "star_rounded":
      return (
        <svg {...c}>
          <path d={STAR} fill="currentColor" />
        </svg>
      );
    case "star_outline_rounded":
      return (
        <svg {...c}>
          <path d={STAR} />
        </svg>
      );
    case "mode_comment_outlined":
      return (
        <svg {...c}>
          <path d="M5.5 4h13A1.5 1.5 0 0 1 20 5.5V20l-4-4H5.5A1.5 1.5 0 0 1 4 14.5v-9A1.5 1.5 0 0 1 5.5 4z" />
        </svg>
      );
    case "assignment_outlined":
      return (
        <svg {...c}>
          <path d="M9 4.5H6.5a1.5 1.5 0 0 0-1.5 1.5v13.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H15" />
          <path d="M9.5 3h5a.5.5 0 0 1 .5.5v1.5a.5.5 0 0 1-.5.5h-5a.5.5 0 0 1-.5-.5V3.5a.5.5 0 0 1 .5-.5z" />
          <path d="M8.5 10.5h7M8.5 14h7M8.5 17.5h4" />
        </svg>
      );
    case "work_outline":
      return (
        <svg {...c}>
          <rect x="3" y="7.5" width="18" height="12.5" rx="1.8" />
          <path d="M9 7.5V5.8A1.3 1.3 0 0 1 10.3 4.5h3.4A1.3 1.3 0 0 1 15 5.8v1.7M3 12.5h18" />
        </svg>
      );
    case "shopping_bag_outlined":
      return (
        <svg {...c}>
          <path d="M5.8 7.5h12.4l.8 12a1.4 1.4 0 0 1-1.4 1.5H6.4A1.4 1.4 0 0 1 5 19.5z" />
          <path d="M9 10V7a3 3 0 0 1 6 0v3" />
        </svg>
      );
    case "how_to_reg_outlined":
      return (
        <svg {...c}>
          <circle cx="9.5" cy="8" r="3.5" />
          <path d="M3.5 20v-.8A5.2 5.2 0 0 1 8.7 14h1.8" />
          <path d="m14 17.2 2.2 2.3 4.3-4.5" />
        </svg>
      );
    case "update_outlined":
      return (
        <svg {...c}>
          <path d="M20 12a8 8 0 1 1-2.35-5.65" />
          <path d="M20.2 4.2v3.6h-3.6" />
          <path d="M12 8v4.3l2.8 1.7" />
        </svg>
      );
    case "phone_in_talk_outlined":
      return (
        <svg {...c}>
          <path d="M6.7 3.5h2.4l1.3 3.9-1.8 1.2a11.3 11.3 0 0 0 6.8 6.8l1.2-1.8 3.9 1.3v2.4a1.7 1.7 0 0 1-1.8 1.7A15.3 15.3 0 0 1 5 5.3a1.7 1.7 0 0 1 1.7-1.8z" />
          <path d="M14.5 3.8a5.7 5.7 0 0 1 5.7 5.7M14.5 7a2.5 2.5 0 0 1 2.5 2.5" />
        </svg>
      );
    case "forum_outlined":
      return (
        <svg {...c}>
          <path d="M5 4h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8l-4 3V5a1 1 0 0 1 1-1z" />
          <path d="M15 8h4a1 1 0 0 1 1 1v11l-4-3h-6a1 1 0 0 1-1-1v-4" />
        </svg>
      );
    case "campaign_outlined":
      return (
        <svg {...c}>
          <path d="M4 9h3.5L13 5.5v13L7.5 15H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z" />
          <path d="m7.5 15 1.3 4.2M17 12h3.5M16.6 7.6l2.6-1.6M16.6 16.4l2.6 1.6" />
        </svg>
      );
    case "home_work_outlined":
      return (
        <svg {...c}>
          <path d="M2.8 12.2 8 8l5.2 4.2V20H2.8z" />
          <path d="M6.5 20v-3.8h3V20" />
          <path d="M11 9V4h10v16h-7.8" />
          <path d="M15 8h.01M18 8h.01M18 12h.01M18 16h.01" strokeWidth={2.4} />
        </svg>
      );
    case "inventory_2_outlined":
      return (
        <svg {...c}>
          <rect x="3" y="4" width="18" height="4.5" rx="1" />
          <path d="M4.5 8.5V19a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V8.5" />
          <path d="M10 12.5h4" />
        </svg>
      );
    case "handshake_outlined":
      return (
        <svg {...c}>
          <path d="M2.5 11.5 6.2 8l3.3.6" />
          <path d="M21.5 11.5 17.8 8h-3.6l-3.9 3.2a1.4 1.4 0 0 0 1.9 2.1l1.9-1.4 4.6 4.3" />
          <path d="m6.2 8-3.7 3.5 6.7 6.6a1.3 1.3 0 0 0 1.9-1.9" />
          <path d="m11.1 16.3 1.3 1.3a1.3 1.3 0 0 0 1.9-1.9l-.6-.6" />
          <path d="m13.7 15.1.9.9a1.3 1.3 0 0 0 1.9-1.9l-2.3-2.3" />
        </svg>
      );
    case "task_alt_outlined":
      return (
        <svg {...c}>
          <path d="M21 12a9 9 0 1 1-4.3-7.7" />
          <path d="m8 11.8 3 3 9.6-9.6" />
        </svg>
      );
    case "highlight_off_outlined":
      return (
        <svg {...c}>
          <circle cx="12" cy="12" r="9" />
          <path d="m9 9 6 6M15 9l-6 6" />
        </svg>
      );
    case "admin_panel_settings_outlined":
      return (
        <svg {...c}>
          <path d="M12 3 19 6v5.4c0 4.4-2.9 8.3-7 9.6-4.1-1.3-7-5.2-7-9.6V6z" />
          <circle cx="12" cy="10" r="2.2" />
          <path d="M8.6 16.2a3.6 3.6 0 0 1 6.8 0" />
        </svg>
      );
    case "flag_outlined":
      return (
        <svg {...c}>
          <path d="M5.5 21V4" />
          <path d="M5.5 4.5h11.8l-2.3 4.2 2.3 4.3H5.5" />
        </svg>
      );
    // The generic notice's circle, and anything unnamed: an unknown type is a generic notice (`notificationTypeFromWire`).
    case "info_outline":
    default:
      return (
        <svg {...c}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5.5" />
          <path d="M12 7.6h.01" strokeWidth={2.6} />
        </svg>
      );
  }
}
