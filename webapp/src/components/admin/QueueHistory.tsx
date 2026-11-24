// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { AdCard } from "@/components/AdCard";
import { ListingCard } from "@/components/ListingCard";
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { PropertyCard } from "@/components/PropertyCard";
import { RequestCard } from "@/components/RequestCard";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import {
  HISTORY_COPY, HISTORY_VIEW_GONE, queueHref, queueTabsOf, type HistoryRow, type QueueKind, type QueueTab,
} from "@/lib/models/queueHistory";
import type { HistoryTile } from "@/lib/models/queueTile";
import { QueuePersonLine } from "./QueuePersonLine";

/**
 * G5: the tabs above a moderator's queue, the report queue's shape — four, and a fifth, «المكتملة», on the queues whose adverts have a
 * deal (the properties' and the goods': `queueTabsOf`); a document load, so Back is a fresh read.
 *
 * `question` is what «قيد المراجعة» is asking (the properties queue's search, filters and order, as the page read them from its
 * address): every link carries it, so a moderator who goes to «المنشورة» and back, or taps the tab already open, finds the same
 * question asked, as the app's `_selectTab` leaves its filter alone. The other queues have no question and pass none.
 */
export function QueueTabs({ kind, active, question }: { kind: QueueKind; active: QueueTab; question?: Readonly<Record<string, string>> }) {
  return (
    <nav aria-label="حالة المراجعة" className="mb-7 flex flex-wrap gap-2 border-b border-line/70 pb-5">
      {queueTabsOf(kind).map((t) => (
        <a
          key={t.key}
          href={queueHref(kind, t.key, null, question)}
          aria-current={t.key === active ? "page" : undefined}
          className="pill"
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}

/** The queue's own card, as its board draws it, opening `href`: the advert's view (the app's tile opens the advert's page from the row). */
function Tile({ tile, href, index }: { tile: HistoryTile; href: string; index: number }) {
  switch (tile.kind) {
    case "property": return <PropertyCard property={{ ...tile.card, href }} index={index} />;
    case "listing": return <ListingCard listing={{ ...tile.card, href }} index={index} />;
    case "ad": return <AdCard ad={{ ...tile.card, href }} index={index} />;
    case "request": return <RequestCard request={{ ...tile.card, href }} index={index} />;
  }
}

/**
 * G5's history tab, as the app draws it (queue_history.dart): each row is the queue's own TILE, the card its board draws, with the footer
 * under it as the tile's trailing — the publisher's name line (their picture, and a tap to their profile), the badge, the reason on a
 * refused one, and on a live one «عرض» and G3's «إخفاء المحتوى». The whole tile opens the advert, from the row the page was read with
 * (`queueHref`'s `view`: the same page of the same tab, one bounded read, nothing per card): every row opens, whatever state it is in
 * (a done deal, a paused, an expired, a licence-lapsed, a hidden or a refused advert), as the app's `PropertyPage(property: p)` does.
 * Decisions stay on «قيد المراجعة».
 *
 * `current` is the page's own cursor (null on the first page): a tile's address carries it, so the view reads the page the row was on.
 * Shown again (Back from a view, the tab in view again) the page reads itself again, quietly, as the app's list does
 * (`ReadsAgainWhenShown`): the tiles' links are the router's, whose Back restores the page as it was.
 */
export function QueueHistory({ kind, tab, rows, next, paged, question, current = null, viewGone = false }: {
  kind: QueueKind; tab: QueueTab; rows: HistoryRow[]; next: string | null; paged: boolean;
  /** The question «قيد المراجعة» is asking, carried by the page's own links so that the way back to it keeps it (see QueueTabs). */
  question?: Readonly<Record<string, string>>;
  current?: string | null;
  /** The address asked to open an advert that is no longer on this page: said above the list. */
  viewGone?: boolean;
}) {
  const view = (id: string) => queueHref(kind, tab, current, question, id);
  return (
    <div>
      <ReadsAgainWhenShown />
      {viewGone && <p role="status" data-queue-view-gone="" className="mb-5 text-sm text-red-700">{HISTORY_VIEW_GONE[kind]}</p>}
      {rows.length === 0 && !next ? (
        <p className="mt-10 text-center text-ink-faint">{HISTORY_COPY.empty}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r, i) => (
            <li key={r.id} data-queue-row={r.id} className="flex min-w-0 flex-col gap-3">
              <ul className="flex flex-1 flex-col [&>li]:flex-1">
                <Tile tile={r.tile} href={view(r.id)} index={Math.min(i, 8)} />
              </ul>
              <div data-queue-footer="" className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3">
                <QueuePersonLine person={r.person} />
                <span data-queue-row-badge="" className="self-start rounded-full bg-tint px-3 py-1 text-xs font-semibold text-accent">{r.badge}</span>
                {r.reason !== "" && (
                  <p className="text-sm text-red-700"><span className="font-medium">{HISTORY_COPY.reason}</span> {r.reason}</p>
                )}
                {r.hide && (
                  <div className="mt-1 flex flex-wrap items-start gap-4">
                    <a href={view(r.id)} data-queue-row-view="" className="text-sm text-accent underline underline-offset-4">{HISTORY_COPY.view}</a>
                    <ModeratorTakedown kind={kind} id={r.id} after="refresh" />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {(paged || next) && (
        <div className="mt-6 flex gap-5 text-sm">
          {paged && <a href={queueHref(kind, tab, null, question)} className="text-accent">{HISTORY_COPY.first}</a>}
          {next && <a href={queueHref(kind, tab, next, question)} className="text-accent">{HISTORY_COPY.next}</a>}
        </div>
      )}
    </div>
  );
}
