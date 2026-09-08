// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import {
  DEAL_STATUS_LABEL,
  PROPERTY_STATUS_LABEL,
  isLicenceExpired,
  metaLine,
  offerLabel,
  priceLabel,
  priceUnitLabel,
  typeLabel,
  type Property,
} from "@/lib/models/property";
import { safeImageUrl } from "@/lib/safe";

/**
 * One property listing.
 *
 * ## What changed for the web
 *
 * The card this replaces was the phone's: a 144px photo, 14px of padding, an
 * 11px meta line and a 10px licence line. At the phone's one-column width that
 * is a dense, correct card. Dropped into a three-up grid on a 1440px display it
 * became a small object with a lot of air around it — the listing that is now
 * the product's centre of gravity, rendered smaller than the nav above it.
 *
 * So: a 4:3 photo rather than a fixed 144px strip, because a property is judged
 * on its picture and 4:3 is the ratio phone cameras actually produce; a real
 * price row with the figure at heading scale; and the location moved onto its
 * own line with a pin, where it is read, instead of squeezed against the price.
 *
 * The invariants it still holds, all of them load-bearing: the offer chip on
 * the photo, the type on its other corner, and the REGA licence number at the
 * foot — the regulation requires the number displayed *with* the ad, not merely
 * stored, and 'wanted' posts carry none so the line collapses.
 */
export function PropertyCard({
  property,
  index = 0,
  showStatus = false,
}: {
  property: Property;
  index?: number;
  showStatus?: boolean;
}) {
  const p = property;
  const meta = metaLine(p);
  const statusLabel =
    p.status !== "approved"
      ? PROPERTY_STATUS_LABEL[p.status]
      : p.dealStatus === "closed"
        ? DEAL_STATUS_LABEL.closed
        : !p.isActive
          ? "متوقف مؤقتًا"
          : isLicenceExpired(p)
            ? "منتهي الصلاحية"
            : PROPERTY_STATUS_LABEL.approved;

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={`/properties/${encodeURIComponent(p.id)}`}
        className="panel lift group/prop flex h-full flex-col overflow-hidden"
      >
        <div className="relative overflow-hidden">
          {p.images[0] ? (
            <Image
              src={safeImageUrl(p.images[0])}
              alt=""
              width={720}
              height={540}
              className="aspect-[4/3] w-full bg-tint object-cover transition-transform duration-slow group-hover/prop:scale-[1.04]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="grid aspect-[4/3] w-full place-items-center bg-[radial-gradient(80%_120%_at_50%_0%,var(--color-tint),transparent)] text-accent/50"
            >
              <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18" />
                <path d="M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-6h6v6" />
              </svg>
            </div>
          )}

          {/* A scrim under the corner chips: white-on-photo and dark-on-photo
              both fail on somebody else's snapshot of a white wall at noon. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-black/35 to-transparent"
          />

          <span className="absolute start-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-accent shadow-sm backdrop-blur-sm">
            {offerLabel(p)}
          </span>
          <span className="absolute end-3 top-3 rounded-full bg-black/45 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
            {typeLabel(p)}
          </span>

          {p.dealStatus === "reserved" && !showStatus && (
            <span className="absolute bottom-3 end-3 rounded-full bg-amber-500/95 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
              محجوز
            </span>
          )}
          {showStatus && (
            <span
              className={`absolute bottom-3 end-3 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-sm ${
                p.status === "approved" && statusLabel === "منشور"
                  ? "bg-accent text-white"
                  : p.status === "rejected"
                    ? "bg-black/55 text-white"
                    : "bg-white/90 text-accent"
              }`}
            >
              {statusLabel}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-5">
          <h3 className="line-clamp-2 text-[17px] font-bold leading-snug">{p.title}</h3>

          {meta && (
            <p className="mt-2 line-clamp-1 text-sm text-ink-muted">{meta}</p>
          )}

          <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-faint">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
              <circle cx="12" cy="10" r="2.4" />
            </svg>
            <span className="truncate">
              {p.district ? `${p.city} · ${p.district}` : p.city}
            </span>
          </p>

          <div className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-line/60 pt-4">
            <span className="text-xl font-extrabold text-accent">{priceLabel(p)}</span>
            {p.price > 0 && (
              <span className="text-xs text-ink-faint">{priceUnitLabel(p)}</span>
            )}
          </div>

          {p.adLicenseNumber && (
            <p className="mt-2 truncate text-[11px] text-ink-faint">
              ترخيص الإعلان: <span dir="ltr">{p.adLicenseNumber}</span>
            </p>
          )}
        </div>
      </CardLink>
    </li>
  );
}
