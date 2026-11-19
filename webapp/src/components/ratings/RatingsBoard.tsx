// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AppendList, type MorePage } from "@/components/layout/AppendList";
import { Stars } from "@/components/Stars";
import {
  criteriaAverages, isRated, KIND_WORDS, kindLine, oneDecimal, RATING_KINDS, RATINGS_WORDS, tabLabel,
  type RatingKind, type RatingSummary, type RatingView,
} from "@/lib/models/ratings";
import { AnswerableRatingTile } from "./AnswerableRatingTile";
import { FocusRating } from "./FocusRating";
import { RatingsMotion } from "./RatingsMotion";
import { RatingsOverallCard } from "./RatingsOverallCard";
import { RatingsTabs } from "./RatingsTabs";
import { RatingTile } from "./RatingTile";

/** The list the tiles stand in, on the first page and on every page «عرض المزيد» adds. */
export const RATINGS_LIST = "space-y-3";

/** How each tile is drawn on a page: who answers (and their photo), the rating a notice named, and whether the reader answers them
 *  (their own page, «تقييماتي»; every other page is read only). Plain values, so a page's «عرض المزيد» action can hold them. */
export interface TileOptions {
  replyLabel: string;
  replierImageUrl: string;
  focusId?: string | null;
  answerable?: boolean;
}

/** The tiles of one page, numbered on from `from` so the stagger carries on under the ones already drawn. On the reader's own page
 *  each is answerable, and the one a notice named opens its box. */
export function ratingRows(items: readonly RatingView[], o: TileOptions, from = 0): React.ReactNode {
  return items.map((r, i) => {
    const focused = o.focusId === r.id;
    return o.answerable ? (
      <AnswerableRatingTile
        key={`${r.kind}/${r.id}`}
        r={r}
        index={from + i}
        replyLabel={o.replyLabel}
        replierImageUrl={o.replierImageUrl}
        focused={focused}
        openAtStart={focused}
      />
    ) : (
      <RatingTile
        key={`${r.kind}/${r.id}`}
        r={r}
        index={from + i}
        replyLabel={o.replyLabel}
        replierImageUrl={o.replierImageUrl}
        focused={focused}
      />
    );
  });
}

/** The address of a tab: «الكل» is the page itself, a kind is `?kind=`. */
export function tabHref(base: string, kind: RatingKind | null): string {
  return kind ? `${base}?kind=${kind}` : base;
}

/** «عرض المزيد»'s crawlable address at a cursor, in the tab it belongs to. */
export function moreHref(base: string, kind: RatingKind | null, cursor: string): string {
  return `${tabHref(base, kind)}${kind ? "&" : "?"}after=${encodeURIComponent(cursor)}`;
}

/** «تفاصيل تقييم المشاريع»: each criterion averaged over the project ratings in hand, a bar that grows to its share of five. */
function CriteriaSummary({ items }: { items: readonly RatingView[] }) {
  const rows = criteriaAverages(items);
  if (rows.length === 0) return null;
  return (
    <section data-criteria-summary className="rounded-3xl border border-card-edge bg-card p-4 shadow-soft">
      <h2 className="text-sm font-bold text-ink">{RATINGS_WORDS.criteriaTitle}</h2>
      <ul className="mt-3 space-y-2">
        {rows.map((c) => (
          <li key={c.key} className="flex items-center gap-3 text-xs">
            <span className="w-28 shrink-0 truncate text-ink-muted">{c.label}</span>
            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-line/70">
              <span className="mk-grow-x absolute inset-0">
                <span
                  className="absolute inset-0 rounded-full bg-gradient-to-l from-amber-400 to-amber-300"
                  style={{ transform: `scaleX(${c.avg / 5})`, transformOrigin: "100% 50%" }}
                />
              </span>
            </span>
            <span dir="ltr" className="w-7 shrink-0 text-end font-bold text-ink tabular-nums">{oneDecimal(c.avg)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A ratings page's body, as the app's RatingsPage draws it for the account's own page and for every public profile (S-C1): the
 * combined card on top, «الكل» and a tab per kind each with its count (a kind with none is never hidden), under a kind's tab its
 * own stars, average and count, on the projects tab «تفاصيل تقييم المشاريع», then the ratings newest first, twenty a page, and
 * «عرض المزيد» adding the next twenty under them. An empty kind says so; «الكل» with nothing in it is already said by the card.
 */
export function RatingsBoard({
  summary, items, next, kind, base, load, tiles, gone = false,
}: {
  summary: RatingSummary;
  items: readonly RatingView[];
  next: string | null;
  kind: RatingKind | null;
  base: string;
  load: (cursor: string) => Promise<MorePage>;
  tiles: TileOptions;
  /** A notice's rating that is no longer there (the app's kRatingGone). */
  gone?: boolean;
}) {
  const shown = kind ? summary[kind] : null;
  return (
    <div className="space-y-5">
      <RatingsMotion />
      <RatingsOverallCard rating={summary.overall} />
      <RatingsTabs
        selected={kind ?? "all"}
        tabs={[null, ...RATING_KINDS].map((k) => ({
          key: k ?? "all",
          label: tabLabel(k, k ? summary[k].count : summary.overall.count),
          href: tabHref(base, k),
        }))}
      />
      {kind && shown && isRated(shown) && (
        <p data-kind-line className="flex items-center gap-2 text-sm">
          <Stars value={shown.avg} size={14} animated />
          <span dir="ltr" className="font-bold text-ink tabular-nums">{oneDecimal(shown.avg)}</span>
          <span className="truncate text-ink-muted">{kindLine(kind, shown.count)}</span>
        </p>
      )}
      {gone && (
        <p role="status" className="rise-in rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm text-ink">
          {RATINGS_WORDS.gone}
        </p>
      )}
      {items.length === 0 ? (
        kind && <p className="py-10 text-center text-sm text-ink-muted">{KIND_WORDS[kind].emptyLine}</p>
      ) : (
        <>
          {kind === "project" && <CriteriaSummary items={items} />}
          <AppendList
            listClassName={RATINGS_LIST}
            initialNext={next}
            initialHref={next ? moreHref(base, kind, next) : null}
            load={load}
            label={RATINGS_WORDS.more}
            failedLabel={RATINGS_WORDS.loadFailed}
          >
            {ratingRows(items, tiles)}
          </AppendList>
          {tiles.focusId && items.some((r) => r.id === tiles.focusId) && <FocusRating id={tiles.focusId} />}
        </>
      )}
    </div>
  );
}
