// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
import { priceLabel } from "@/lib/models/property";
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

/**
 * The photos: a mosaic — the first large, the next three banked beside it — and the rest below it. A property is decided
 * on its pictures, so the best one is drawn at the size it deserves without hiding the others behind an interaction; the
 * first is the page's first paint (`priority`). The images beyond the mosaic are still drawn — a listing's fifth photo is
 * often the floor plan — just below the fold rather than competing with the first four.
 */
export function drawGallery(images: readonly string[], title: string): ReactNode {
  if (images.length === 0) return null;
  return (
    <>
      <div
        className={`mt-6 grid gap-2.5 overflow-hidden rounded-panel ${
          images.length === 1 ? "grid-cols-1" : "sm:grid-cols-[2fr_1fr] lg:grid-cols-[2.2fr_1fr]"
        }`}
      >
        <Image
          src={safeImageUrl(images[0])}
          alt={title}
          width={1200}
          height={800}
          priority
          className={`w-full bg-tint object-cover ${
            images.length === 1 ? "aspect-[16/9] rounded-panel" : "aspect-[4/3] rounded-3xl sm:aspect-auto sm:h-full sm:max-h-[32rem]"
          }`}
        />
        {images.length > 1 && (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-1 sm:content-start">
            {images.slice(1, 4).map((src, i) => (
              <li key={src} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
                <Image src={safeImageUrl(src)} alt="" width={600} height={450} className="aspect-[4/3] w-full rounded-3xl bg-tint object-cover" />
              </li>
            ))}
            {images.length > 4 && (
              <li className="grid aspect-[4/3] place-items-center rounded-3xl bg-accent-soft text-sm font-bold text-accent">
                +{images.length - 4} صورة
              </li>
            )}
          </ul>
        )}
      </div>
      {images.length > 4 && (
        <ul className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {images.slice(4).map((src, i) => (
            <li key={src} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
              <Image src={safeImageUrl(src)} alt="" width={600} height={450} className="aspect-[4/3] w-full rounded-2xl bg-tint object-cover" />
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

/** The price, large, and its unit beside it while there is a price. */
export function drawPrice(live: PropertyLive, unit: string, drawn: PropertyLive = live): ReactNode {
  const label = priceLabel(live);
  return (
    <p className="mt-1 flex flex-wrap items-baseline gap-2">
      <span key={label} className={`${rise(label !== priceLabel(drawn))}text-3xl font-extrabold text-accent`}>{label}</span>
      {live.price !== null && <span className="text-sm text-ink-faint">{unit}</span>}
    </p>
  );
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

/** The licences' chips, each a mark and never a number. */
export function drawLicenceBadges(badges: readonly { key: string; label: string }[]): ReactNode {
  if (badges.length === 0) return null;
  return (
    <ul className="mt-4 flex flex-wrap gap-2" data-licence-badges>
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
