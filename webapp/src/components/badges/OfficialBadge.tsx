// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";

/**
 * The three marks an official check gives a person or an advert (the owner, 19 Nov 2026, first-hand), as the app's
 * `OfficialMark` (mobile-app/lib/ui/widgets/badges/official_badge.dart) names them: «نفاذ» for an account verified through
 * النفاذ الوطني, «فال» for a broker whose FAL licence is current, and الهيئة العامة للعقار's mark beside an advert's ad
 * licence number. `label` is the word beside the badge, `meaning` what a screen reader says of it.
 *
 * The logos are the organisations' own, as the owner supplied them (ccd8e23e), copied byte for byte from the app's
 * assets/images/official/ into public/official/: none is drawn here by hand. A badge says no number, in any attribute:
 * a FAL number is no viewer's (the owner, 13 and 18 Nov 2026).
 */
export const OFFICIAL_MARKS = {
  nafath: { label: "نفاذ", meaning: "موثّق عبر النفاذ الوطني", asset: "/official/nafath.png" },
  fal: { label: "فال", meaning: "مرخّص من فال", asset: "/official/fal.png" },
  rega: { label: "الهيئة العامة للعقار", meaning: "ترخيص إعلان من الهيئة العامة للعقار", asset: "/official/rega.png" },
} as const;

export type OfficialMark = keyof typeof OFFICIAL_MARKS;

/** The badge's side when none is given: the Dart's `20.r` at the 400-wide design. */
export const OFFICIAL_BADGE_SIDE = 20;

/** The logo's disc, a share of the side: the Dart's `side * 0.58`, where the rosette's tick was. */
export const OFFICIAL_LOGO_SHARE = 0.58;

/** Material's `Icons.verified` rosette (24-unit box), without its tick: the white disc and the logo take the tick's place. */
const ROSETTE =
  "M23 12l-2.44-2.79.34-3.69-3.61-.82L15.4 1.5 12 2.96 8.6 1.5 6.71 4.69 3.1 5.5l.34 3.7L1 12l2.44 2.79-.34 3.7 " +
  "3.61.82L8.6 22.5l3.4-1.47 3.4 1.46 1.89-3.19 3.61-.82-.34-3.69L23 12z";

/**
 * The badge's own motion, in CSS so it runs on the first paint with no script (the ratings pages' pattern): the seal pops
 * in once — scale and opacity on the site's pop curve — and the word fades in beside it; on a fine pointer a soft sheen
 * crosses the seal while it is hovered. Transform and opacity only. Under reduced motion nothing moves: the global rule
 * collapses the durations, and this sheet takes the delays and the sheen away too. React hoists it once per page.
 */
export const OFFICIAL_BADGE_CSS = `
@keyframes mk-official-pop { from { opacity: 0; transform: scale(.55); } to { opacity: 1; transform: none; } }
@keyframes mk-official-word { from { opacity: 0; } to { opacity: 1; } }
.mk-official-seal { animation: mk-official-pop var(--duration-slow) var(--ease-pop) both; animation-delay: 90ms; }
.mk-official-word { animation: mk-official-word var(--duration-medium) var(--ease-enter) both; animation-delay: 200ms; }
.mk-official-sheen { transform: translate3d(-120%, 0, 0); opacity: 0; }
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .mk-official:hover .mk-official-sheen { opacity: 1; animation: sheen 900ms var(--ease-enter) 1 both; }
  :dir(rtl) .mk-official:hover .mk-official-sheen { animation-direction: reverse; }
}
@media (prefers-reduced-motion: reduce) {
  .mk-official-seal, .mk-official-word { animation: none; }
}
`;

/** A length to the hundredth of a pixel: 3.36, not 3.3600000000000003, in the server's markup. */
const hundredths = (n: number): number => Math.round(n * 100) / 100;

function OfficialBadgeMotion() {
  return (
    <style href="mk-official-badge" precedence="default">
      {OFFICIAL_BADGE_CSS}
    </style>
  );
}

/**
 * A verified badge with the organisation's logo in place of the tick, and the mark's word beside it unless `labelled` is
 * false (REGA's, beside the ad licence number, has none). Read aloud as what it means, the word and the seal as one
 * (the Dart's `Semantics(label: meaning)` over `ExcludeSemantics`). Drawn at the Dart's size, every box sized up front, so
 * nothing shifts while the logo loads.
 */
export function OfficialBadge({
  mark,
  size = OFFICIAL_BADGE_SIDE,
  labelled = true,
  text,
  className = "",
}: {
  mark: OfficialMark;
  /** The seal's side in CSS pixels: 20 by default, 16 beside the publisher's name, 18 beside the licence number. */
  size?: number;
  labelled?: boolean;
  /** The words beside the badge in place of the mark's word, where the place calls for a sentence: «موثّق من الهيئة العامة
   *  للعقار» beside an advert's «للبيع» (the Dart's `text`, a717ef3c). A sentence wraps inside its line rather than run past
   *  it (the Dart's `Flexible`); it is still read aloud as the mark's meaning. */
  text?: string;
  className?: string;
}) {
  const m = OFFICIAL_MARKS[mark];
  const disc = hundredths(size * OFFICIAL_LOGO_SHARE);
  const offset = hundredths((size - disc) / 2);
  const pixels = Math.ceil(disc);
  return (
    <span
      role="img"
      aria-label={m.meaning}
      data-official-badge={mark}
      className={`mk-official inline-flex items-center gap-1 align-middle ${text ? "min-w-0" : "shrink-0"} ${className}`}
    >
      <OfficialBadgeMotion />
      <span
        aria-hidden="true"
        className="mk-official-seal relative inline-block shrink-0 overflow-hidden rounded-full"
        style={{ width: size, height: size }}
      >
        <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className="absolute inset-0 text-accent">
          <path d={ROSETTE} />
        </svg>
        <span
          className="absolute overflow-hidden rounded-full bg-white"
          style={{ width: disc, height: disc, top: offset, insetInlineStart: offset }}
        >
          <Image
            src={m.asset}
            alt=""
            width={pixels}
            height={pixels}
            data-official-logo={mark}
            className="block size-full object-contain"
            style={{ width: disc, height: disc }}
          />
        </span>
        <span className="mk-official-sheen pointer-events-none absolute inset-0 bg-linear-to-r from-transparent via-white/55 to-transparent" />
      </span>
      {labelled && (
        <span
          aria-hidden="true"
          className={`mk-official-word text-[12px] font-bold text-accent ${text ? "min-w-0 leading-snug" : "leading-none"}`}
        >
          {text ?? m.label}
        </span>
      )}
    </span>
  );
}
