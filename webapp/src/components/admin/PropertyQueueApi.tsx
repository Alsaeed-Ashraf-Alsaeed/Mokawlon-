// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Reviewing property advertisements on the new backend (W-12e): PropertyQueue's rows, compliance facts, reasons and
 * run, the decision sent to the API's G14 by the moderator's own sign-in, which tells the owner in the same
 * transaction. What each answer means is decided in `lib/models/propertyQueueApi.ts`; this file draws it.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { EmptyState } from "@/components/layout/EmptyState";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { VERIFIED_BY_REGA, drawLicenceBadges } from "@/components/properties/PropertyLiveParts";
import { apiPost } from "@/lib/api/client";
import { PROPERTY_DURATION_DAYS, PROPERTY_REJECT_REASONS } from "@/lib/generated/propertySchema";
import { NOTE_MAX } from "@/lib/models/adminDecision";
import {
  PROPERTY_QUEUE_COPY as COPY, RUN_OPTIONS, licenceLine, propertyDecisionAnswered, propertyDecisionBody, queueAdLicenceLive,
  queueCheckText, queueLicenceBadges, type PropertyRowApi,
} from "@/lib/models/propertyQueueApi";
import { safeImageUrl } from "@/lib/safe";
import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";

export function PropertyQueueApi({ initial }: { initial: PropertyRowApi[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  // The page's list, taken again whenever the page is read again: state seeded once from it drew the first read after
  // every re-read, a request sent again among it (rev11's QB-b).
  const [read, setRead] = useState(initial);
  if (read !== initial) {
    setRead(initial);
    setRows(initial);
  }
  // After a decision the page is read again, so the copy Next's router keeps holds it: Back restores that copy whichever
  // link left the list, the shell's included (rev11's QB-a). Nothing is decided on this list until the new read is drawn,
  // or a read taken before the second decision would draw its row again, live.
  const [reading, startReading] = useTransition();
  const readAgain = () => startReading(() => router.refresh());
  const held = busy !== null || reading;
  // The page shown again (the tab back in view, Back to it) reads «قيد المراجعة» again: an item sent back appears without a pull.
  useQueueReadsAgain(held, readAgain);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [runDays, setRunDays] = useState<Record<string, number>>({});
  // Per row: a message above a tall list is off-screen.
  const [error, setError] = useState<{ id: string; message: string; at?: number; done?: boolean } | null>(null);

  async function decide(id: string, status: "approved" | "rejected") {
    if (held) return;
    setBusy(id);
    setError(null);
    try {
      const body = propertyDecisionBody(status, notes[id] ?? "", runDays[id] ?? PROPERTY_DURATION_DAYS);
      const out = propertyDecisionAnswered(await apiPost(`/admin/properties/${encodeURIComponent(id)}/decision`, body));
      if (out.kind === "stepUp") {
        router.refresh();
        return;
      }
      if (out.kind === "decided" || out.kind === "gone") {
        setRows((r) => r.filter((x) => x.id !== id));
        readAgain();
      }
      if (out.kind !== "decided") {
        setError(out.kind === "gone" ? { id: "", message: out.message, at: rows.findIndex((x) => x.id === id) } : { id, message: out.message });
      } else {
        // MODERATOR-IN-ADVERT: the app's confirmation, where the decided card stood.
        setError({ id: "", message: status === "approved" ? COPY.approved : COPY.rejected, done: true, at: rows.findIndex((x) => x.id === id) });
      }
    } finally {
      setBusy(null);
    }
  }

  // A row that left with its sentence has no card to carry it: the sentence takes the row's place in the list, in view
  // (LeftRow, rev11's CDB-a), and above the empty state when it was the last.
  const left = error && error.id === "" ? { at: error.at ?? 0, message: error.message, done: error.done } : null;
  const above = left ? <p role={left.done ? "status" : "alert"} className={`mb-4 text-sm ${left.done ? "text-emerald-700" : "text-red-700"}`}>{left.message}</p> : null;

  if (rows.length === 0) {
    return (
      <>
        {above}
        {/* The app's empty queue: its fact-check mark over the sentence (property_queue_api_page.dart's
            PropertiesEmptyState, Icons.fact_check_outlined), on V's EmptyState plate. */}
        <div className="mt-10" data-queue-empty>
          <EmptyState
            title={COPY.empty}
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="2.5" />
                <path d="M7 9.5l1.5 1.5L11 8.5" />
                <path d="M13.5 10h3.5" />
                <path d="M7 15.5l1.5 1.5 2.5-2.5" />
                <path d="M13.5 16h3.5" />
              </svg>
            }
          />
        </div>
      </>
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-4">
        {withLeft(rows.map((p) => (
          // Each card rises in, one after another (the site's `rise-in`, capped so a long queue does not wait).
          <li key={p.id} className="rise-in card p-6" style={{ "--i": Math.min(rows.indexOf(p), 8) } as React.CSSProperties}>
            <p className="text-xs text-ink-faint">
              {p.typeLabel}
              {p.offerLabel && <> · {p.offerLabel}</>}
              {/* REGA's mark and «موثّق من الهيئة العامة للعقار» beside the offer's word on a live ad licence, as the advert's
                  page draws it to every viewer, the review queue's included (040b565c2). */}
              {queueAdLicenceLive(p) && <> <OfficialBadge mark="rega" text={VERIFIED_BY_REGA} /></>}
              {p.city && <> · {p.city}</>}
              {p.district && <> — {p.district}</>}
            </p>
            <p className="mt-0.5 font-semibold">{p.title}</p>
            <p className="mt-1 text-sm text-ink-muted">
              {p.price}
              {p.meta && <> · {p.meta}</>}
            </p>
            {p.description && (
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-ink-muted">{p.description}</p>
            )}

            {p.photos.length > 0 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto">
                {p.photos.map((src) => (
                  <li key={src}>
                    <Image src={safeImageUrl(src)} alt="" width={120} height={120} className="size-24 shrink-0 rounded-lg bg-tint object-cover" />
                  </li>
                ))}
              </ul>
            )}

            {/* Where the advertisement is: the picture of its pin, and a press that opens the map, read-only, in Arabic (the app's queue
                opens the advert's page, which draws the same widget). A «مطلوب» is the district it looks in. Mapbox GL only once pressed. */}
            {p.pin && (
              <SavedLocationMap
                lat={p.pin.lat}
                lng={p.pin.lng}
                mapsUrl={p.pin.mapsUrl}
                title={p.pin.title}
                zoom={p.pin.zoom}
                alt={`موقع ${p.title} على الخريطة`}
                className="mt-3"
              />
            )}

            {/* The compliance facts, surfaced instead of remembered: the numbers a moderator checks, each BESIDE the badge every
                viewer of the advert reads (the owner, 21 Nov 2026: «every one who sees the listing should see the badges»). */}
            <div className={`mt-3 rounded-card p-3 text-xs leading-relaxed ${p.licence?.lapsed ? "bg-red-50 text-red-900" : "bg-tint/40 text-ink-muted"}`}>
              <p>
                المعلن: {p.advertiser}
                {/* «فال» beside the advertiser on the server's mark, as beside «المعلن» on the advert's page. */}
                {p.falVerified && <> <OfficialBadge mark="fal" size={16} /></>}
              </p>
              {p.contactPhone && (
                <p>
                  {COPY.contact}: <span dir="ltr">{p.contactPhone}</span>
                </p>
              )}
              {p.licence && (
                <p className="flex items-center gap-1.5">
                  {/* REGA's seal alone beside a live licence's number, as every viewer's number row has it. */}
                  {queueAdLicenceLive(p) && <OfficialBadge mark="rega" size={18} labelled={false} />}
                  <span>{p.licence.lapsed ? COPY.licenceLapsed : licenceLine(p.licence)}</span>
                </p>
              )}
              {p.fal && <p>فال: {p.fal}</p>}
              {/* The licences' chips the advert's page draws, of what this row carries: «إعلان موثّق» on a live licence. */}
              {drawLicenceBadges(queueLicenceBadges(p), "my-1.5")}
              {/* 0484: what was checked, and by whom — نفاذ, the ad licence at REGA, a broker's FAL. */}
              <ul className="my-1.5 flex flex-wrap gap-1.5" data-checks>
                {p.checks.map((c) => (
                  <li
                    key={c.label}
                    data-check={c.ok === null ? "state" : c.ok ? "ok" : "no"}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      c.ok === true ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                    }`}
                  >
                    {queueCheckText(c)}
                  </li>
                ))}
              </ul>
              {p.dispute && <p>{COPY.disputePrefix}{p.dispute}</p>}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {PROPERTY_REJECT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={held}
                  className="rounded-full border border-line bg-card px-3 py-1 text-[11px] text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent"
                  onClick={() => setNotes((n) => ({ ...n, [p.id]: reason }))}
                >
                  {reason}
                </button>
              ))}
            </div>

            <label className="mt-2 block">
              <span className="sr-only">{COPY.noteLabel}</span>
              <input
                value={notes[p.id] ?? ""}
                disabled={busy !== null}
                onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
                maxLength={NOTE_MAX}
                placeholder={COPY.notePlaceholder}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-sm text-ink-muted">
                <span>{COPY.run}</span>
                <select
                  value={runDays[p.id] ?? PROPERTY_DURATION_DAYS}
                  disabled={busy !== null}
                  onChange={(e) => setRunDays((r) => ({ ...r, [p.id]: Number(e.target.value) }))}
                  className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent disabled:opacity-60"
                >
                  {RUN_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} يوماً
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" disabled={held} onClick={() => decide(p.id, "approved")} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60">
                {COPY.approve}
              </button>
              <button type="button" disabled={held} onClick={() => decide(p.id, "rejected")} className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60">
                {COPY.reject}
              </button>
            </div>

            {error?.id === p.id && <p role="alert" className="mt-3 text-sm text-red-700">{error.message}</p>}
          </li>
        )), left)}
      </ul>
    </>
  );
}
