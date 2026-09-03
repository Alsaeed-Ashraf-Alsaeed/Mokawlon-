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
 * One property listing, laid out for scanning — picture, what it is, the two
 * or three facts, the price, and where. The web twin of the app's
 * `PropertyCard`, holding the same invariants: the offer chip on the photo,
 * the type on its other corner, and the REGA licence line at the foot —
 * small but present, because the regulation requires the licence number
 * displayed with the ad, not merely stored ('wanted' posts carry none and
 * the line collapses).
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
        className="card group/prop flex h-full flex-col overflow-hidden p-0 transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
      >
        <div className="relative">
          {p.images[0] ? (
            <Image
              src={safeImageUrl(p.images[0])}
              alt=""
              width={640}
              height={256}
              className="h-36 w-full bg-tint object-cover transition-transform duration-medium group-hover/prop:scale-[1.02]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="grid h-36 w-full place-items-center bg-[radial-gradient(80%_120%_at_50%_0%,var(--color-tint),transparent)] text-accent/60"
            >
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18" />
                <path d="M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-6h6v6" />
              </svg>
            </div>
          )}

          <span className="absolute start-2.5 top-2.5 rounded-pill bg-white/90 px-2 py-0.5 text-xs font-semibold text-accent backdrop-blur-sm">
            {offerLabel(p)}
          </span>
          <span className="absolute bottom-2.5 end-2.5 rounded-pill bg-black/55 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
            {typeLabel(p)}
          </span>
          {p.dealStatus === "reserved" && !showStatus && (
            <span className="absolute end-2.5 top-2.5 rounded-pill bg-amber-600/90 px-2 py-0.5 text-xs text-white backdrop-blur-sm">
              محجوز
            </span>
          )}
          {showStatus && (
            <span
              className={`absolute end-2.5 top-2.5 rounded-pill px-2 py-0.5 text-xs backdrop-blur-sm ${
                p.status === "approved" && statusLabel === "منشور"
                  ? "bg-accent text-white"
                  : p.status === "rejected"
                    ? "bg-black/45 text-white"
                    : "bg-white/85 text-accent"
              }`}
            >
              {statusLabel}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-3.5">
          <h3 className="line-clamp-1 font-semibold">{p.title}</h3>
          {meta && (
            <p className="mt-1 line-clamp-1 text-xs text-ink-faint">{meta}</p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1.5 pt-2.5 text-sm">
            <span className="font-bold text-accent">{priceLabel(p)}</span>
            {p.price > 0 && (
              <span className="text-[11px] text-ink-faint">
                {priceUnitLabel(p)}
              </span>
            )}
            <span className="ms-auto truncate text-xs text-ink-faint">
              {p.district ? `${p.city} · ${p.district}` : p.city}
            </span>
          </div>

          {p.adLicenseNumber && (
            <p className="mt-1.5 truncate text-[10px] text-ink-faint">
              ترخيص الإعلان: <span dir="ltr">{p.adLicenseNumber}</span>
            </p>
          )}
        </div>
      </CardLink>
    </li>
  );
}
