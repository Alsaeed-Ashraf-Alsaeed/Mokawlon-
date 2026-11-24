// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { Fact, VERIFIED_BY_REGA, drawLicenceBadges } from "@/components/properties/PropertyLiveParts";
import {
  PROPERTY_QUEUE_COPY as COPY, licenceLine, queueAdLicenceLive, queueCheckText, queueLicenceBadges, type PropertyRowApi,
} from "@/lib/models/propertyQueueApi";
import { LISTING_QUEUE_COPY } from "@/lib/models/listingQueueApi";
import { PROJECT_QUEUE_COPY, budgetLine } from "@/lib/models/projectQueueApi";
import { HISTORY_COPY, type QueueKind } from "@/lib/models/queueHistory";
import type { AdvertSheet } from "@/lib/models/queueTile";
import { safeImageUrl } from "@/lib/safe";
import { QueuePersonLine } from "./QueuePersonLine";

/** The advert's photographs, in the order the row has them: a strip a moderator scrolls, the first the largest. */
function Photos({ srcs, title }: { srcs: readonly string[]; title: string }) {
  if (srcs.length === 0) return null;
  return (
    <ul data-advert-photos="" className="flex snap-x gap-3 overflow-x-auto pb-2">
      {srcs.map((src, i) => (
        <li key={src} className="snap-start">
          <Image
            src={safeImageUrl(src)}
            alt={i === 0 ? title : ""}
            width={720}
            height={540}
            sizes="(min-width: 640px) 360px, 80vw"
            priority={i === 0}
            className="aspect-[4/3] w-[80vw] max-w-[22.5rem] shrink-0 rounded-2xl bg-tint object-cover"
          />
        </li>
      ))}
    </ul>
  );
}

const chip = "rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent";

/** A property, read-only, from the queue's row: what the pending card shows a moderator, the advert's page's order. */
function PropertyBody({ p }: { p: PropertyRowApi }) {
  const live = queueAdLicenceLive(p);
  const place = [p.city, p.district].filter(Boolean).join(" — ");
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {p.offerLabel && <span className={chip}>{p.offerLabel}</span>}
        {live && <OfficialBadge mark="rega" text={VERIFIED_BY_REGA} />}
        <span className={chip}>{p.typeLabel}</span>
      </div>
      <h2 data-advert-title="" className="mt-3 text-h2 font-extrabold">{p.title}</h2>
      {place && <p className="mt-1 text-ink-muted">{place}</p>}
      <p className="mt-1 text-ink-muted">
        <span className="font-bold text-accent">{p.price}</span>
        {p.meta && <> · {p.meta}</>}
      </p>
      <div className="mt-5"><Photos srcs={p.photos} title={p.title} /></div>
      {p.description && <p className="mt-5 whitespace-pre-line leading-relaxed text-ink-muted">{p.description}</p>}
      {p.pin && (
        <SavedLocationMap
          lat={p.pin.lat} lng={p.pin.lng} mapsUrl={p.pin.mapsUrl} title={p.pin.title} zoom={p.pin.zoom}
          alt={`موقع ${p.title} على الخريطة`} className="mt-5"
        />
      )}
      {/* What an approval vouches for, as the pending queue's card has it: every number a moderator reads, each beside its badge. */}
      <div className={`mt-5 rounded-card p-4 text-sm leading-relaxed ${p.licence?.lapsed ? "bg-red-50 text-red-900" : "bg-tint/40 text-ink-muted"}`}>
        <p>
          المعلن: {p.advertiser}
          {p.falVerified && <> <OfficialBadge mark="fal" size={16} /></>}
        </p>
        {p.contactPhone && <p>{COPY.contact}: <span dir="ltr">{p.contactPhone}</span></p>}
        {p.licence && (
          <p className="flex items-center gap-1.5">
            {live && <OfficialBadge mark="rega" size={18} labelled={false} />}
            <span>{p.licence.lapsed ? COPY.licenceLapsed : licenceLine(p.licence)}</span>
          </p>
        )}
        {p.fal && <p>فال: {p.fal}</p>}
        {drawLicenceBadges(queueLicenceBadges(p), "my-1.5")}
        <ul className="my-1.5 flex flex-wrap gap-1.5" data-checks>
          {p.checks.map((c) => (
            <li
              key={c.label}
              data-check={c.ok === null ? "state" : c.ok ? "ok" : "no"}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${c.ok === true ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}
            >
              {queueCheckText(c)}
            </li>
          ))}
        </ul>
        {p.dispute && <p>{COPY.disputePrefix}{p.dispute}</p>}
      </div>
    </>
  );
}

function Body({ sheet }: { sheet: AdvertSheet }) {
  const b = sheet.body;
  switch (b.kind) {
    case "property":
      return <PropertyBody p={b.row} />;
    case "listing": {
      const l = b.row;
      return (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {l.offerLabel && <span className={chip}>{l.offerLabel}</span>}
            {l.typeLabel && <span className={chip}>{l.typeLabel}</span>}
          </div>
          <h2 data-advert-title="" className="mt-3 text-h2 font-extrabold">{l.title || LISTING_QUEUE_COPY.untitled}</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <Fact label="السعر">{l.price}</Fact>
            {l.quantity && <Fact label="الكمية">{l.quantity}</Fact>}
            {l.condition && <Fact label="الحالة">{l.condition}</Fact>}
            {l.city && <Fact label="المدينة">{l.city}</Fact>}
          </dl>
          <div className="mt-5"><Photos srcs={b.photos} title={l.title} /></div>
          {l.description && <p className="mt-5 whitespace-pre-line leading-relaxed text-ink-muted">{l.description}</p>}
        </>
      );
    }
    case "ad": {
      const a = b.row;
      return (
        <>
          <h2 data-advert-title="" className="mt-6 text-h2 font-extrabold">{a.title}</h2>
          <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-muted">{a.details}</p>
          <div className="mt-5"><Photos srcs={a.photos} title={a.title} /></div>
          <p className="mt-4 text-xs text-ink-faint">
            {[a.place, a.publisherName].filter(Boolean).join(" · ")}
            {a.contactPhone && <> · <span dir="ltr">{a.contactPhone}</span></>}
          </p>
        </>
      );
    }
    case "request": {
      const r = b.row;
      return (
        <>
          <p data-advert-title="" className="mt-6 text-xs text-ink-faint">
            {r.place ?? PROJECT_QUEUE_COPY.noPlace} · {r.day}
            {r.isUrgent && <> · {PROJECT_QUEUE_COPY.urgent}</>}
          </p>
          <p className="mt-2 whitespace-pre-line leading-relaxed">{r.details}</p>
          {r.services.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {r.services.map((s) => <li key={s} className={chip}>{s}</li>)}
            </ul>
          )}
          <div className="mt-5"><Photos srcs={r.photos} title="" /></div>
          {/* No line about an earlier refusal: the app draws it on the WAITING row alone, and its history tabs and the page they open do not. */}
          {r.budget && (
            <div className="mt-4 rounded-card bg-tint/40 p-3 text-xs leading-relaxed text-ink-muted">
              <p>{budgetLine(r.budget)}</p>
            </div>
          )}
        </>
      );
    }
  }
}

/**
 * The advert a tap on a history tile opens, drawn from the queue's own row (`PropertyPage(property: p)` and its three kin, which the app
 * hands the row the list was read with, so an advert in any state opens for the moderator): the advert's photographs and words as the
 * row has them, the publisher's name line, the badge, the reason on a refused one, and on a live one G3's «إخفاء المحتوى». No chat, no
 * contact bar, no heart: contact is through the app, and the server finds the other party of a chat from a LIVE advert alone.
 *
 * One page of the tab is read, as the list's own (a moderator's row has no read of its own by id); a row no longer on it is said by the
 * page. Shown again, it reads itself again, as the app's page does (`ReadsAgainWhenShown`).
 */
export function QueueAdvertView({ kind, sheet, back }: { kind: QueueKind; sheet: AdvertSheet; back: string }) {
  return (
    <article data-advert-view={sheet.id} data-advert-kind={kind} className="max-w-3xl">
      <ReadsAgainWhenShown />
      <a href={back} data-advert-view-back="" className="inline-flex items-center gap-1.5 text-sm text-accent underline underline-offset-4">
        {HISTORY_COPY.back}
      </a>
      <Body sheet={sheet} />
      <div data-queue-footer="" className="mt-6 flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3">
        <QueuePersonLine person={sheet.person} />
        <span data-queue-row-badge="" className="self-start rounded-full bg-tint px-3 py-1 text-xs font-semibold text-accent">{sheet.badge}</span>
        {sheet.reason !== "" && (
          <p className="text-sm text-red-700"><span className="font-medium">{HISTORY_COPY.reason}</span> {sheet.reason}</p>
        )}
        {sheet.hide && <div className="mt-1"><ModeratorTakedown kind={kind} id={sheet.id} after={{ leave: back }} /></div>}
      </div>
    </article>
  );
}
