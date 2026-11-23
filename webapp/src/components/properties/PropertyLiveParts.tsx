// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The parts of an advert's page that follow the advert while it is open — the gallery, the deal's chips, the price, the
 * ad licence's row and the licences' chips — each drawn by one function, which the server calls for the page and the
 * advert's island (PropertyLive.tsx) calls again with what a read answers, so the two drawings are one. Plain functions
 * returning elements, no hooks: the server and the browser both call them. `changed` marks what is new since the server
 * drew the page, which rises in.
 */
import Image from "next/image";
import type { ReactNode } from "react";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { Morph } from "@/components/motion/Morph";
import { priceLabel } from "@/lib/models/property";
import { perMeterWords, type PerMeterBy } from "@/lib/models/propertyFacts";
import type { PropertyLive } from "@/lib/models/propertyLive";
import { safeImageUrl } from "@/lib/safe";

/** One fact of «بيانات المعلن والترخيص»: its label, and what it says. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-ground px-4 py-3">
      <dt className="text-xs font-semibold text-ink-faint">{label}</dt>
      <dd className="mt-1 text-sm font-medium">{children}</dd>
    </div>
  );
}

const rise = (changed: boolean) => (changed ? "rise-in " : "");

/** The tiles beside the first photo, by how many: one row of them on a phone, one column of them beside it from sm, each
 *  column's height the first photo's. Whole class names, so the stylesheet carries each. */
const TILE_COLS = ["", "grid-cols-1", "grid-cols-2", "grid-cols-3"] as const;
const TILE_ROWS = ["", "sm:grid-rows-1", "sm:grid-rows-2", "sm:grid-rows-3"] as const;

/** How many tiles the mosaic draws beside the first photo: the next three at most. */
export const mosaicTiles = (count: number): number => Math.max(0, Math.min(3, count - 1));

/**
 * The photos: a mosaic — the first large, up to three more banked beside it — and the rest below it. A property is decided
 * on its pictures, so the best one is drawn at the size it deserves without hiding the others behind an interaction; the
 * first is the page's first paint (`priority`). On a phone the tiles are one full row under it (never one alone on a row
 * of two); from sm they are a column beside it exactly as tall as it is, the row's height fixed, so neither side outgrows
 * the other at any width: the box's one row is `minmax(0, 1fr)` (`sm:grid-rows-1`), so the photo's and the column's
 * `h-full` are the box's height — in an `auto` row they were their own (at 1440 the tiles drew as 397px squares and the box
 * cut the column after the first; C9's render). Photos past the fourth are counted in a pill on the last tile («+n صورة»), and drawn below — a
 * listing's fifth photo is often the floor plan — just below the fold: on a phone one row (three or more swipe), from sm a grid
 * of four.
 *
 * `address` is the advert's canonical path: the first photo alone is named by it (`Morph`), so a card's cover that links
 * there (PropertyCard, by its href) flies into it, and back. Without one nothing is named.
 */
export function drawGallery(images: readonly string[], title: string, address?: string): ReactNode {
  if (images.length === 0) return null;
  const tiles = images.slice(1, 1 + mosaicTiles(images.length));
  const more = images.slice(4);
  // Below sm the photos past the fourth are one row whatever their count: two or fewer fill it, more swipe.
  const swipes = more.length > 2;
  const alone = more.length === 1;
  const first = (
    <Image
      src={safeImageUrl(images[0])}
      alt={title}
      width={1200}
      height={800}
      priority
      className={`w-full bg-tint object-cover ${
        tiles.length === 0 ? "aspect-[16/9] rounded-panel" : "aspect-[4/3] rounded-3xl sm:aspect-auto sm:h-full"
      }`}
    />
  );
  return (
    <>
      <div
        data-mosaic={tiles.length}
        className={`mt-6 grid gap-2.5 overflow-hidden rounded-panel ${
          tiles.length === 0 ? "grid-cols-1" : "sm:h-[26rem] sm:grid-cols-[2fr_1fr] sm:grid-rows-1 lg:h-[32rem] lg:grid-cols-[2.2fr_1fr]"
        }`}
      >
        {address ? <Morph of={address}>{first}</Morph> : first}
        {tiles.length > 0 && (
          <ul className={`grid gap-2.5 ${TILE_COLS[tiles.length]} sm:h-full sm:grid-cols-1 ${TILE_ROWS[tiles.length]}`}>
            {tiles.map((src, i) => (
              <li key={src} className="rise-in relative min-h-0 overflow-hidden rounded-3xl" style={{ "--i": i } as React.CSSProperties}>
                <Image
                  src={safeImageUrl(src)}
                  alt=""
                  width={600}
                  height={450}
                  className={`w-full bg-tint object-cover sm:aspect-auto sm:h-full ${tiles.length === 1 ? "aspect-[2/1]" : "aspect-[4/3]"}`}
                />
                {i === tiles.length - 1 && more.length > 0 && (
                  <span className="absolute bottom-2.5 start-2.5 rounded-full bg-deep/70 px-3 py-1 text-xs font-bold text-white shadow-soft backdrop-blur-sm">
                    +{more.length} صورة
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {more.length > 0 && (
        // On a phone one row, so they cost one row's height above «مراسلة»: one photo drawn across it, two side by side,
        // three or more swiping photo by photo as V's `.snap-row` with the next one peeking at the far edge (no grid-cols
        // on it below sm: a utility would beat the snap row, globals.css). Its top padding is taken off so it sits one gap
        // under the mosaic; its bottom keeps the rise-in's 8px, which the scrolling row would clip. From sm a grid of four.
        <ul
          data-more-photos
          className={`mt-2.5 grid gap-2.5 sm:grid-cols-4 ${swipes ? "snap-row max-sm:pt-0 max-sm:pb-2" : "grid-cols-2"}`}
          style={swipes ? ({ "--snap-item": "44%" } as React.CSSProperties) : undefined}
        >
          {more.map((src, i) => (
            <li key={src} className={alone ? "rise-in col-span-2 sm:col-span-1" : "rise-in"} style={{ "--i": i } as React.CSSProperties}>
              <Image
                src={safeImageUrl(src)}
                alt=""
                width={600}
                height={450}
                className={`w-full rounded-2xl bg-tint object-cover ${alone ? "aspect-[2/1] sm:aspect-[4/3]" : "aspect-[4/3]"}`}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** «قابل للتفاوض» and «محجوز», among the header's chips; «محجوز» never to the advert's own publisher (property_page.dart:
 *  `reserved && !_isMine`). */
export function drawDealChips(live: PropertyLive, mine: boolean, drawn: PropertyLive = live): ReactNode {
  return (
    <>
      {live.priceNegotiable && (
        <span className={`${rise(!drawn.priceNegotiable)}rounded-full border border-line px-3 py-1 text-xs text-ink-muted`}>
          قابل للتفاوض
        </span>
      )}
      {live.dealStatus === "reserved" && !mine && (
        <span className={`${rise(drawn.dealStatus !== "reserved")}rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800`}>
          محجوز
        </span>
      )}
    </>
  );
}

/** What a «مطلوب» ad's amount is called, as the form asked it (property_page.dart's `_priceRow`). */
export const BUDGET = "الميزانية";

/**
 * What the price row is made of beside the price itself, none of which a read of the advert changes: its unit («ريال»,
 * «ريال / سنويًا»), the area the price is by the metre over (already none for a type the form asks no area of: a bed's price is
 * not priced by the metre), what that figure is by (`perMeterBy`: a sale, an off-plan sale and an auction by nothing; a yearly
 * rent and an investment «سنويًا»; no other offer has one), and whether the amount is a seeker's budget (a «مطلوب» ad,
 * property_page.dart's `_priceRow`).
 */
export interface PriceFrame {
  unit: string;
  area: number | null;
  by: PerMeterBy;
  wanted: boolean;
}

/**
 * The price, large, its unit beside it while there is a price, and at the row's end what a square metre costs («4,722
 * ريال/م²», «4,722 ريال/م² سنويًا»; propertyFacts.ts's `perMeterWords`). A «مطلوب» ad's amount is what the seeker can spend, not an
 * asking price: said, as the form asked it («الميزانية»), before it while there is an amount. The row wraps (flex-wrap), so
 * each goes whole to the next line at a large text size.
 */
export function drawPrice(live: PropertyLive, frame: PriceFrame, drawn: PropertyLive = live): ReactNode {
  const label = priceLabel(live);
  const perMetre = perMeterWords(live.price, frame.area, frame.by);
  return (
    <p className="mt-1 flex flex-wrap items-baseline gap-2">
      {frame.wanted && live.price !== null && <span data-price-budget className="text-sm text-ink-faint">{BUDGET}</span>}
      <span key={label} className={`${rise(label !== priceLabel(drawn))}text-3xl font-extrabold text-accent`}>{label}</span>
      {live.price !== null && <span className="text-sm text-ink-faint">{frame.unit}</span>}
      {perMetre && (
        <span
          key={perMetre}
          data-price-per-metre
          className={`${rise(perMetre !== perMeterWords(drawn.price, frame.area, frame.by))}ms-auto text-xs tabular-nums text-ink-faint`}
        >
          {perMetre}
        </span>
      )}
    </p>
  );
}

/** Beside «للبيع»/«للإيجار» on an advert whose ad licence is live, with REGA's mark: the app's `kVerifiedByRega`. */
export const VERIFIED_BY_REGA = "موثّق من الهيئة العامة للعقار";

/**
 * REGA's mark beside the offer's word, under the photos: the word, the mark to its left, «موثّق من الهيئة العامة للعقار» to
 * the mark's left (the owner, 19 Nov 2026: «the verification icon should be also beside the for sale or rent below the
 * image, show the icon to the left of the word and to the left of the icon verified by REGA»; property_page.dart's
 * `_headline`, a717ef3c), on the rule «إعلان موثّق» stands on: a live ad licence, never a «مطلوب». The mark, never a number.
 * A mark a read brings pops in by the badge's own entrance.
 */
export function drawOfferRega(live: PropertyLive): ReactNode {
  if (live.adLicence === "") return null;
  return <OfficialBadge mark="rega" text={VERIFIED_BY_REGA} />;
}

/** «رقم ترخيص الإعلان» while the licence is live, REGA's seal alone beside the number (the owner, 19 Nov 2026). */
export function drawAdLicence(live: PropertyLive, drawn: PropertyLive = live): ReactNode {
  if (live.adLicence === "") return null;
  return (
    <Fact label="رقم ترخيص الإعلان">
      <span className="flex items-center gap-2">
        <OfficialBadge mark="rega" size={18} labelled={false} />
        <span key={live.adLicence} dir="ltr" className={rise(live.adLicence !== drawn.adLicence)}>{live.adLicence}</span>
      </span>
    </Fact>
  );
}

/** The licences' chips, each a mark and never a number. `space`: the room above them, the advert's page's by default (the
 *  moderators' queue draws them inside its compliance facts, closer). */
export function drawLicenceBadges(badges: readonly { key: string; label: string }[], space = "mt-4"): ReactNode {
  if (badges.length === 0) return null;
  return (
    <ul className={`${space} flex flex-wrap gap-2`} data-licence-badges>
      {badges.map((b, i) => (
        <li
          key={b.key}
          data-badge={b.key}
          className="rise-in inline-flex items-center gap-1.5 rounded-full border border-accent/15 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent shadow-soft transition-transform duration-200 hover:-translate-y-0.5"
          style={{ "--i": i } as React.CSSProperties}
        >
          <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0" fill="currentColor">
            <path d="M10 1.5l2.2 1.6 2.7-.1.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.1L10 18.5l-2.2-1.6-2.7.1-.9-2.6-2.2-1.6.8-2.6-.8-2.6 2.2-1.6.9-2.6 2.7.1L10 1.5zm3.3 6.2a.9.9 0 00-1.3-1.2L8.9 9.6 7.9 8.6a.9.9 0 10-1.3 1.3l1.6 1.6c.4.4.9.4 1.3 0l3.8-3.8z" />
          </svg>
          {b.label}
        </li>
      ))}
    </ul>
  );
}
