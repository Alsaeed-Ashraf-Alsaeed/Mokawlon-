// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import { Stars } from "./Stars";
import { safeImageUrl } from "@/lib/safe";
import { agoLabel } from "@/lib/models/time";
import type { ContractorCardView } from "@/lib/models/contractorCard";

/**
 * One contractor in a list.
 *
 * The phone's version — a 72px thumbnail, 12px padding, a 12px meta line of
 * dot-separated facts — is dense and right on a 360px column. In a three-up web
 * grid the same card is a small object adrift in its cell, and the meta line
 * that reads as a caption on a phone reads as debris on a desktop.
 *
 * Rebuilt at web scale: an 80px portrait, the name at 17px, the trades as real
 * chips, and the facts moved below a hairline into a proper footer row where
 * they read as metadata rather than as an afterthought to the chips.
 *
 * `--i` still drives the staggered entrance — each card trails the one before
 * it by `AppMotion.stagger`, capped at `maxStaggerIndex` so a long list still
 * appears quickly. See `.rise-in` in globals.css.
 *
 * It takes a `ContractorCardView`, not a `UserModel` (8a): both databases map into that
 * shape, and on the new platform no address carries a phone (`contractorCard.ts`).
 */
export function ContractorCard({
  worker,
  index = 0,
}: {
  worker: ContractorCardView;
  index?: number;
}) {
  const rating = worker.rating;
  const response = worker.response;
  const joined = agoLabel(worker.joinedAt);
  const works = worker.portfolioCount;

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={worker.href}
        className="panel lift flex h-full flex-col p-5"
      >
        <div className="flex gap-4">
          <Image
            src={safeImageUrl(worker.imageUrl)}
            alt=""
            width={96}
            height={96}
            className="size-20 shrink-0 rounded-2xl bg-tint object-cover"
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-[17px] font-bold leading-snug text-ink">
                {worker.name}
              </h3>
              {worker.verified && <VerifiedBadge />}
            </div>

            {worker.city && (
              <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-ink-muted">
                <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-70">
                  <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
                  <circle cx="12" cy="10" r="2.4" />
                </svg>
                {worker.city}
              </p>
            )}

            {rating ? (
              <div className="mt-2">
                <Stars value={rating.value} count={rating.count} />
              </div>
            ) : (
              <p className="mt-2 text-xs text-ink-faint">لا توجد تقييمات بعد</p>
            )}
          </div>
        </div>

        {worker.trades.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-1.5">
            {worker.trades.slice(0, 3).map((s) => (
              <li
                key={s}
                className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
              >
                {s}
              </li>
            ))}
            {worker.trades.length > 3 && (
              <li className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                +{worker.trades.length - 3}
              </li>
            )}
          </ul>
        )}

        {(response || works > 0 || joined) && (
          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/60 pt-3.5 text-xs text-ink-faint">
            {response && (
              <span
                className={
                  worker.respondsFast ? "font-semibold text-accent" : undefined
                }
              >
                يرد {response}
              </span>
            )}
            {works > 0 && (
              <span>
                {works}{" "}
                {works === 1
                  ? "عمل سابق"
                  : works === 2
                    ? "عملان سابقان"
                    : "أعمال سابقة"}
              </span>
            )}
            {joined && <span className="ms-auto">انضم {joined}</span>}
          </div>
        )}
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
      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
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
