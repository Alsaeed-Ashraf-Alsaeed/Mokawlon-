import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import { Stars } from "./Stars";
import {
  isVerified,
  respondsFast,
  responseLabel,
  earnedRating,
  type UserModel,
} from "@/lib/models/user";
import { safeImageUrl } from "@/lib/safe";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";

/**
 * One contractor in a list, matching `lib/ui/widgets/contractor_card.dart`.
 *
 * `--i` drives the staggered entrance: each card trails the one before it by
 * `AppMotion.stagger`, capped at `maxStaggerIndex` so a long list still appears
 * quickly. See `.rise-in` in globals.css.
 */
export function ContractorCard({
  worker,
  index = 0,
}: {
  worker: UserModel;
  index?: number;
}) {
  const rating = earnedRating(worker);
  const response = responseLabel(worker);
  const joined = agoLabel(parseStamp(worker.date));
  const works = worker.projects.length;

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={`/contractor/${encodeURIComponent(worker.phone)}`}
        className="card flex h-full gap-3 p-3 transition-shadow duration-fast hover:shadow-md focus-visible:shadow-md"
      >
        <Image
          src={safeImageUrl(worker.imageUrl)}
          alt=""
          width={72}
          height={72}
          className="size-18 shrink-0 rounded-xl object-cover bg-tint"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate font-semibold text-ink">
              {worker.name || worker.phone}
            </h3>
            {isVerified(worker.verificationStatus) && <VerifiedBadge />}
          </div>

          {worker.location && (
            <p className="mt-0.5 truncate text-sm text-ink-muted">
              {worker.location}
            </p>
          )}

          {rating && (
            <div className="mt-1">
              <Stars value={rating.value} count={rating.count} />
            </div>
          )}

          {worker.services.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {worker.services.slice(0, 3).map((s) => (
                <li
                  key={s}
                  className="rounded-pill bg-tint px-2 py-0.5 text-xs text-accent"
                >
                  {s}
                </li>
              ))}
              {worker.services.length > 3 && (
                <li className="rounded-pill bg-tint px-2 py-0.5 text-xs text-accent">
                  +{worker.services.length - 3}
                </li>
              )}
            </ul>
          )}

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-faint">
            {response && (
              <span className={respondsFast(worker) ? "text-accent" : undefined}>
                يرد {response}
              </span>
            )}
            {works > 0 && (
              <span>{response && "· "}{works} {works === 1 ? "عمل سابق" : works === 2 ? "عملان سابقان" : "أعمال سابقة"}</span>
            )}
            {joined && <span>{(response || works > 0) && "· "}انضم {joined === "اليوم" ? "اليوم" : joined}</span>}
          </div>
        </div>
      </CardLink>
    </li>
  );
}

/** The trust signal. Only `verificationStatus === "verified"` earns it, and
 *  only the server can set that — see `firestore.rules`. */
export function VerifiedBadge() {
  return (
    // `role="img"` with a label: a `title` on a span is a tooltip, not a name,
    // and a bare span's implicit `generic` role discards `aria-label` outright —
    // so the badge that carries the whole trust signal announced nothing.
    <span
      role="img"
      aria-label="حساب موثق"
      className="inline-flex shrink-0 items-center text-accent"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 1.8l2.6 1.9 3.2-.1.9 3.1 2.6 1.8-1.2 3 1.2 3-2.6 1.8-.9 3.1-3.2-.1L12 22.2l-2.6-1.9-3.2.1-.9-3.1L2.7 15.5l1.2-3-1.2-3 2.6-1.8.9-3.1 3.2.1z" />
        <path
          d="M8.4 12.2l2.4 2.4 4.8-4.8"
          stroke="#fff"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
    </span>
  );
}
