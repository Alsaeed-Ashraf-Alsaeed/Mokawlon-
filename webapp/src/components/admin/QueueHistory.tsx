// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import {
  HISTORY_COPY, queueHref, queueTabsOf, type HistoryRow, type QueueKind, type QueueTab,
} from "@/lib/models/queueHistory";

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

/**
 * G5's history tab: newest changed first, a page at a time. G4: a published row carries G3's «إخفاء المحتوى» and a
 * link to its page; a rejected row its reason; a pending row its badge alone — decisions stay on «قيد المراجعة».
 */
export function QueueHistory({ kind, tab, rows, next, paged, question }: {
  kind: QueueKind; tab: QueueTab; rows: HistoryRow[]; next: string | null; paged: boolean;
  /** The question «قيد المراجعة» is asking, carried by the page's own links so that the way back to it keeps it (see QueueTabs). */
  question?: Readonly<Record<string, string>>;
}) {
  return (
    <div>
      {rows.length === 0 && !next ? (
        <p className="mt-10 text-center text-ink-faint">{HISTORY_COPY.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className="rounded-2xl border border-line bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-semibold text-ink">{r.title}</p>
                <span className="rounded-full bg-tint px-3 py-1 text-xs font-semibold text-ink-muted">{r.badge}</span>
              </div>
              {r.reason !== "" && (
                <p className="mt-2 text-sm text-ink-muted"><span className="font-medium">{HISTORY_COPY.reason}</span> {r.reason}</p>
              )}
              {/* Where the advertisement is, on a property's row, as the queue's own rows draw it: the picture of its pin, and a press
                  that opens the map, read-only, in Arabic (the app's history row opens the advert's page, which draws the same widget).
                  A rejected advert has no public page to open, so this is where its pin is seen. */}
              {r.pin && (
                <SavedLocationMap
                  lat={r.pin.lat}
                  lng={r.pin.lng}
                  mapsUrl={r.pin.mapsUrl}
                  title={r.pin.title}
                  zoom={r.pin.zoom}
                  alt={`موقع ${r.title} على الخريطة`}
                  className="mt-3"
                />
              )}
              {(r.href || r.hide) && (
                <div className="mt-3 flex flex-wrap items-start gap-4">
                  {r.href && <a href={r.href} className="text-sm text-accent underline underline-offset-4">{HISTORY_COPY.view}</a>}
                  {r.hide && <ModeratorTakedown kind={kind} id={r.id} />}
                </div>
              )}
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
