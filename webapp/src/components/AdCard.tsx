import Link from "next/link";
import Image from "next/image";
import { AD_KIND_LABEL, AD_STATUS_LABEL, type SponsoredAd } from "@/lib/models/sponsoredAd";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import { safeImageUrl } from "@/lib/safe";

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
        className="card flex gap-3 p-3 transition-shadow duration-fast hover:shadow-md"
      >
        {ad.images[0] && (
          <Image
            src={safeImageUrl(ad.images[0])}
            alt=""
            width={72}
            height={72}
            className="size-18 shrink-0 rounded-xl bg-tint object-cover"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 truncate font-semibold">{ad.title}</h3>
            {showStatus && (
              <span
                className={`shrink-0 rounded-pill px-2 py-0.5 text-xs ${
                  ad.status === "approved"
                    ? "bg-accent text-white"
                    : ad.status === "rejected"
                      ? "bg-black/5 text-ink-faint"
                      : "bg-tint text-accent"
                }`}
              >
                {AD_STATUS_LABEL[ad.status]}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-ink-faint">
            {AD_KIND_LABEL[ad.kind]}
            {posted && <> · {posted}</>}
            {ad.publisherName && <> · {ad.publisherName}</>}
          </p>
          {ad.details && (
            <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{ad.details}</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {ad.price && <span className="font-semibold text-accent">{ad.price}</span>}
            {ad.location && <span className="text-ink-muted">{ad.location}</span>}
          </div>
          {ad.services.length > 0 && (
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {ad.services.slice(0, 3).map((t) => (
                <li key={t} className="rounded-pill bg-tint px-2 py-0.5 text-xs text-accent">
                  {t}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Link>
    </li>
  );
}
