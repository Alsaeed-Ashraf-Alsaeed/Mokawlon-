import Link from "next/link";
import Image from "next/image";
import { AD_KIND_LABEL, AD_STATUS_LABEL, type SponsoredAd } from "@/lib/models/sponsoredAd";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import { safeImageUrl } from "@/lib/safe";

/**
 * One sponsored placement.
 *
 * Redesigned from the thumbnail row it started as: a paid slot at the top of
 * the homepage was rendering smaller than an ordinary contractor card, which
 * inverts what the placement is sold on. The photo now leads at full card
 * width, the ممول tag sits on the photo — labelled advertising is both an ad
 * standard and the thing that makes the slot worth buying — and the publisher,
 * time, price and trades read in one scan under the title.
 *
 * Ads without a photo keep the same shape on a brand-tinted ground, so a mixed
 * row still aligns.
 */
export function AdCard({
  ad,
  index = 0,
  showStatus = false,
}: {
  ad: SponsoredAd;
  index?: number;
  showStatus?: boolean;
}) {
  const posted = agoLabel(parseStamp(ad.date));

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <Link
        href={`/ads/${encodeURIComponent(ad.id)}`}
        className="card group/ad flex h-full flex-col overflow-hidden p-0 transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
      >
        <div className="relative">
          {ad.images[0] ? (
            <Image
              src={safeImageUrl(ad.images[0])}
              alt=""
              width={640}
              height={256}
              className="h-36 w-full bg-tint object-cover transition-transform duration-medium group-hover/ad:scale-[1.02]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="grid h-36 w-full place-items-center bg-[radial-gradient(80%_120%_at_50%_0%,var(--color-tint),transparent)] text-accent/60"
            >
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 11l18-5v12L3 14v-3z" />
                <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
              </svg>
            </div>
          )}

          <span className="absolute start-2.5 top-2.5 rounded-pill bg-black/55 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
            ممول
          </span>

          {showStatus && (
            <span
              className={`absolute end-2.5 top-2.5 rounded-pill px-2 py-0.5 text-xs backdrop-blur-sm ${
                ad.status === "approved"
                  ? "bg-accent text-white"
                  : ad.status === "rejected"
                    ? "bg-black/45 text-white"
                    : "bg-white/85 text-accent"
              }`}
            >
              {AD_STATUS_LABEL[ad.status]}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-3.5">
          <h3 className="line-clamp-1 font-semibold">{ad.title}</h3>

          <p className="mt-1 text-xs text-ink-faint">
            {AD_KIND_LABEL[ad.kind]}
            {posted && <> · {posted}</>}
            {ad.publisherName && <> · {ad.publisherName}</>}
          </p>

          {ad.details && (
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">
              {ad.details}
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2.5 text-sm">
            {ad.price && <span className="font-bold text-accent">{ad.price}</span>}
            {ad.location && <span className="text-ink-faint">{ad.location}</span>}
            {ad.services.slice(0, 2).map((t) => (
              <span key={t} className="rounded-pill bg-tint px-2 py-0.5 text-xs text-accent">
                {t}
              </span>
            ))}
          </div>
        </div>
      </Link>
    </li>
  );
}
