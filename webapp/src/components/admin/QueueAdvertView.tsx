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

/**
 * The advert's photographs, in the order the row has them: a strip a moderator scrolls, the first the largest.
 *
 * Below `lg` each photograph is 80vw at most 22.5rem (360 px): on a phone the next one shows at the edge, which says the strip scrolls.
 * From `lg`, where the view has its two columns and the main column is the container less the rail (728 px at 1440), two photographs fill
 * the column exactly: each is half of the strip less half of the gap (`gap-3` is 0.75rem), so there is nothing to scroll for two and no
 * 4 px left over (two 360 px photographs and the gap are 732 px: the Opus review of round 2, LATER-R2-2). It holds at every width the
 * column has from `lg` (552 px at 1024, 728 from 1280): a fixed 360 px did not fit in any of them. A third photograph scrolls. The 22.5rem cap
 * stays, and never binds there: the container caps the column at 728 px, so half of it less the half gap is 358.
 */
function Photos({ srcs, title }: { srcs: readonly string[]; title: string }) {
  if (srcs.length === 0) return null;
  return (
    <ul data-advert-photos="" className="flex snap-x gap-3 overflow-x-auto pb-2">
      {srcs.map((src, i) => (
        <li key={src} className="w-[80vw] max-w-[22.5rem] shrink-0 snap-start lg:w-[calc((100%-0.75rem)/2)]">
          <Image
            src={safeImageUrl(src)}
            alt={i === 0 ? title : ""}
            width={720}
            height={540}
            sizes="(min-width: 640px) 360px, 80vw"
            priority={i === 0}
            className="aspect-[4/3] w-full rounded-2xl bg-tint object-cover"
          />
        </li>
      ))}
    </ul>
  );
}

const chip = "rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent";

/** A property's words, photographs and pin, read-only, from the queue's row, in the advert's page's order: the main column. */
function PropertyBody({ p }: { p: PropertyRowApi }) {
  const live = queueAdLicenceLive(p);
  const place = [p.city, p.district].filter(Boolean).join(" — ");
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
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
    </>
  );
}

/**
 * What an approval vouches for, as the pending queue's card has it: every number a moderator reads, each beside its badge. The advertiser's
 * badges are the site's own (`OfficialBadge`, the component the advert's page draws): «نفاذ» when the account is verified through النفاذ, «فال» when a
 * broker's licence is current at the Authority, never a number, and every viewer reads every badge, a moderator and the review queue included (the
 * owner, 21 Nov 2026).
 *
 * A BADGE REPLACES ONLY THE TICK, AND A CROSS STAYS (the lead's rule, round 18 round 3): where the badge is drawn, the «✓» line for the same
 * thing is not, since it would say it twice; where it is not, the line says «✗ نفاذ» / «✗ فال», because a moderator must always see what is
 * missing, as the pending card (`propertyQueueChecks`) says it. The checks that have no badge of their own keep their lines either way.
 */
function PropertyCompliance({ p, nafath }: { p: PropertyRowApi; nafath: boolean }) {
  const live = queueAdLicenceLive(p);
  const checks = p.checks.filter((c) => !(c.label === COPY.checkNafath && nafath) && !(c.label === COPY.checkFal && p.falVerified));
  return (
    <div data-compliance="" className={`rounded-card p-4 text-sm leading-relaxed ${p.licence?.lapsed ? "bg-red-50 text-red-900" : "bg-tint/40 text-ink-muted"}`}>
      <p className="flex flex-wrap items-center gap-x-1.5">
        <span>المعلن: {p.advertiser}</span>
        {nafath && <OfficialBadge mark="nafath" size={16} />}
        {p.falVerified && <OfficialBadge mark="fal" size={16} />}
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
      {checks.length > 0 && (
        <ul className="my-1.5 flex flex-wrap gap-1.5" data-checks>
          {checks.map((c) => (
            <li
              key={c.label}
              data-check={c.ok === null ? "state" : c.ok ? "ok" : "no"}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${c.ok === true ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}
            >
              {queueCheckText(c)}
            </li>
          ))}
        </ul>
      )}
      {p.dispute && <p>{COPY.disputePrefix}{p.dispute}</p>}
    </div>
  );
}

/** The advert's words and photographs: the main column. */
function Body({ sheet }: { sheet: AdvertSheet }) {
  const b = sheet.body;
  switch (b.kind) {
    case "property":
      return <PropertyBody p={b.row} />;
    case "listing": {
      const l = b.row;
      return (
        <>
          <div className="flex flex-wrap items-center gap-2">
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
          <h2 data-advert-title="" className="text-h2 font-extrabold">{a.title}</h2>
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
          {/* The heading is the project card's own (`projectCardTitle`), as the other views have one; under it the place and the day. */}
          <h2 data-advert-title="" className="text-h2 font-extrabold">{b.title}</h2>
          <p data-advert-place="" className="mt-2 text-xs text-ink-faint">
            {r.place ?? PROJECT_QUEUE_COPY.noPlace} · {r.day}
            {r.isUrgent && <> · {PROJECT_QUEUE_COPY.urgent}</>}
          </p>
          <p className="mt-3 whitespace-pre-line leading-relaxed">{r.details}</p>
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
 * Two columns from `lg`, as the advert's own page has them (the page's grid, its rail sticky): the advert's words and photographs, and beside
 * them the compliance facts (a property's) over the footer. Below `lg` they stack in that order. The way back is above both.
 *
 * One page of the tab is read, as the list's own (a moderator's row has no read of its own by id); a row no longer on it is said by the
 * page. Shown again, it reads itself again, as the app's page does (`ReadsAgainWhenShown`). After a takedown it leaves for the list.
 */
export function QueueAdvertView({ kind, sheet, back }: { kind: QueueKind; sheet: AdvertSheet; back: string }) {
  const b = sheet.body;
  return (
    <article data-advert-view={sheet.id} data-advert-kind={kind}>
      <ReadsAgainWhenShown />
      <a href={back} data-advert-view-back="" className="inline-flex items-center gap-1.5 text-sm text-accent underline underline-offset-4">
        {HISTORY_COPY.back}
      </a>
      <div data-advert-grid="" className="mt-6 grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div data-advert-main="" className="min-w-0">
          <Body sheet={sheet} />
        </div>
        <aside data-advert-side="" className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
          {b.kind === "property" && <PropertyCompliance p={b.row} nafath={b.nafath} />}
          <div data-queue-footer="" className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3">
            <QueuePersonLine person={sheet.person} />
            <span data-queue-row-badge="" className="self-start rounded-full bg-tint px-3 py-1 text-xs font-semibold text-accent">{sheet.badge}</span>
            {sheet.reason !== "" && (
              <p className="text-sm text-red-700"><span className="font-medium">{HISTORY_COPY.reason}</span> {sheet.reason}</p>
            )}
            {sheet.hide && <div className="mt-1"><ModeratorTakedown kind={kind} id={sheet.id} after={{ leave: back }} /></div>}
          </div>
        </aside>
      </div>
    </article>
  );
}
