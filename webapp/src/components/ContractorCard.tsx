// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import { STAR_PATH } from "./Stars";
import { personPhoto } from "@/lib/personPicture";
import { agoLabel } from "@/lib/models/time";
import {
  BUSY_NOW, NEW_CONTRACTOR, cardStarsWords, type CardStars, type ContractorCardView,
} from "@/lib/models/contractorCard";
import { responseBadgeWords } from "@/lib/models/user";
import { ContractorHeart } from "@/components/contractors/ContractorHeart";
import { DropWhenUnsaved } from "@/components/contractors/DropWhenUnsaved";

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
 *
 * The heart (the app's `SaveContractorButton`, drawn on its card at the end of the top row) is a sibling of the link, never
 * inside it, over the card's end corner, and the name's row keeps its room whenever the card names the account (`saveId`), so the
 * name does not re-wrap when the heart arrives (it draws after the list is read: round 16's review of batch H, L5). It draws on the new backend's cards
 * alone (the card names the contractor's account, `saveId`) and costs the page no read of its own per card
 * (`ContractorHeart`). `dropWhenUnsaved` is the saved list's: the row leaves as its heart is taken off.
 */
export function ContractorCard({
  worker,
  index = 0,
  dropWhenUnsaved = false,
}: {
  worker: ContractorCardView;
  index?: number;
  dropWhenUnsaved?: boolean;
}) {
  const response = worker.response;
  const joined = agoLabel(worker.joinedAt);
  const works = worker.portfolioCount;

  const row = (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <div className="group/ctr relative h-full">
        <CardLink
          href={worker.href}
          className="group panel lift relative flex h-full flex-col overflow-hidden p-5"
        >
          {/* A wash of the brand tint that rises behind the card on hover: opacity only, so it costs no layout. */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-accent-soft/70 to-transparent opacity-0 transition-opacity duration-medium group-hover:opacity-100"
          />
          <div className="relative flex gap-4">
            <Image
              src={personPhoto(worker.imageUrl, "contractor")}
              alt=""
              width={96}
              height={96}
              className="size-20 shrink-0 rounded-2xl bg-tint object-cover ring-2 ring-transparent transition-[transform,scale,box-shadow] duration-medium ease-out group-hover:scale-[1.04] group-hover:ring-accent/30 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />

            <div className="min-w-0 flex-1">
              {/* The name whole on up to two lines, then cut: one cut line said «مؤسسة ضحـ…» at three cards to a row (V6's look
                  pass, 19 Nov 2026). The badge sits on its first line. */}
              <div className={`flex items-start gap-1.5${worker.saveId ? " pe-8" : ""}`}>
                <h3 data-card-name className="line-clamp-2 min-w-0 text-[17px] font-bold leading-snug text-ink">
                  {worker.name}
                </h3>
                {worker.verified && (
                  <span className="mt-[3px] flex shrink-0">
                    <VerifiedBadge />
                  </span>
                )}
              </div>

              {/* The city, and beside it the «busy» pill: under the name, where its words show whole (the app's 15 Nov 2026
                  move); no city, no pin. */}
              {(worker.city || !worker.available) && (
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {worker.city && (
                    <p className="flex min-w-0 items-center gap-1.5 truncate text-sm text-ink-muted">
                      <PinIcon />
                      {worker.city}
                    </p>
                  )}
                  {!worker.available && <BusyPill />}
                </div>
              )}

              {/* The stars under the name, not at the card's end: there they left the name 69–92px in a phone's snap card (88%
                  of 390) and cut «مؤسسة فوز…»; under it the name has the whole column, 147–170px (V8's measure, 19 Nov 2026). */}
              <RatingPill stars={worker.rating} />
            </div>
          </div>

          {worker.trades.length > 0 && (
            <ul className="relative mt-4 flex flex-wrap gap-1.5">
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
            <div className="relative mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/60 pt-3.5 text-xs text-ink-faint">
              {response && (
                <span
                  className={
                    worker.respondsFast ? "font-semibold text-accent" : undefined
                  }
                >
                  {responseBadgeWords(response)}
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
        {worker.saveId && <ContractorHeart id={worker.saveId} />}
      </div>
    </li>
  );
  return dropWhenUnsaved && worker.saveId ? <DropWhenUnsaved id={worker.saveId}>{row}</DropWhenUnsaved> : row;
}

/**
 * The card's stars, under the name: «★ 4.8 (12)» and «التقييم العام» beside it (the overall and every rating in it, the owner's
 * 15 Nov 2026 word), «★ 4.6» and «تقييم المشاريع» where no overall is served, and «جديد» before the first rating, never «0.0»
 * (the app's _ratingPill). One line, the pill then its words, so the stars cost the name no width. The star turns a little as
 * the card is hovered.
 */
export function RatingPill({ stars }: { stars: CardStars | null }) {
  if (!stars) {
    return (
      // The class opens as it did (diffBoards.ts's CONTRACTOR_BOARD reads «جديد» by it); a span among the column's blocks, so
      // inline-block, or its margin above does nothing.
      <span className="h-fit shrink-0 rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent mt-2 inline-block w-fit">
        {NEW_CONTRACTOR}
      </span>
    );
  }
  const words = cardStarsWords(stars);
  return (
    <span
      className="mt-2 flex w-fit items-center gap-1.5"
      {...(words.spoken ? { role: "img", "aria-label": words.spoken } : {})}
    >
      <span
        aria-hidden={words.spoken ? true : undefined}
        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold tabular-nums text-amber-800 ring-1 ring-amber-200/70 transition-transform duration-medium group-hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0"
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className="text-amber-500 transition-transform duration-slow ease-out group-hover:rotate-[72deg] motion-reduce:transition-none motion-reduce:group-hover:rotate-0"
        >
          <path d={STAR_PATH} />
        </svg>
        <span dir="ltr">{words.pill}</span>
      </span>
      <span aria-hidden={words.spoken ? true : undefined} className="text-[10px] leading-none text-ink-faint">
        {words.under}
      </span>
    </span>
  );
}

/** «غير متاح حاليًا»: only ever bad news, so only ever drawn for a contractor who is busy. */
function BusyPill() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/70">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-500" />
      {BUSY_NOW}
    </span>
  );
}

function PinIcon() {
  return (
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-70">
      <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </svg>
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
