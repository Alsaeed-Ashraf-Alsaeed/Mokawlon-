// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * One of the owner's own ads on «عقاراتي», as the compact card the owner picked (my_property_card.dart, design C, 16 Nov
 * 2026; the owner, first-hand: the edit button, the status and the views belong IN the card they are about). The photo on
 * the start side; beside it the status, the title, the facts, the price and the place. Under that, what the owner must
 * read about this ad (the refusal's reason, the FAL's end with its check, a lapsed licence, the deal line). Last, one
 * row: the views and the verified mark at the start, the ad's own actions at the end. A row a takedown hid is drawn the
 * same, read-only: the takedown's mark where the status was, no link, no notice, no action.
 *
 * A server component: the status, the FAL's check and the actions are the client islands in it. The public card
 * (PropertyCard) stays what the boards show; this one is the owner's list alone.
 */
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { safeImageUrl } from "@/lib/safe";
import { Morph } from "@/components/motion/Morph";
import { TAKEN_DOWN_LABEL } from "@/lib/models/takenDown";
import { DEAL_STATUS_LABEL } from "@/lib/models/property";
import { MY_PROPERTY_WORDS as W, type MyPropertyCardView, type MyPropertyNotice } from "@/lib/models/myProperty";
import type { MyPropertyRow } from "./myPropertyEngine";
import { MyPropertyActions } from "./MyPropertyActions";
import { MyPropertyStatus } from "./MyPropertyStatus";
import { FalRenewal } from "./FalRenewal";

/** The notice boxes' ink, as the app draws each: the refusal and the FAL's end in red, a lapsed licence in amber. */
const NOTICE_CLASS: Record<MyPropertyNotice["kind"], string> = {
  rejected: "border-red-200 bg-red-50 text-red-900",
  falHidden: "border-red-200 bg-red-50 text-red-900",
  licence: "border-amber-300/70 bg-amber-50 text-amber-900",
  dealHint: "border-accent/15 bg-accent/5 text-accent",
};

export function MyPropertyCard({ view, notices, row, index = 0 }: {
  view: MyPropertyCardView;
  notices: MyPropertyNotice[];
  /** What the actions are handed; null for a row a takedown hid, which takes none. */
  row: MyPropertyRow | null;
  index?: number;
}) {
  const face = (
    <div className="flex gap-3 p-3 sm:gap-4">
      <Thumb view={view} />
      {/* At least the photo's height, so the price and the place sit at its foot; taller when the text needs it. */}
      <div className="flex min-h-[104px] min-w-0 flex-1 flex-col justify-between sm:min-h-[120px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {view.pill ? (
              <MyPropertyStatus label={view.pill.label} ink={view.pill.ink} />
            ) : (
              <span className="rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-bold leading-5 text-white">{TAKEN_DOWN_LABEL}</span>
            )}
            {view.reserved && (
              <span data-reserved className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold leading-5 text-amber-800">
                {DEAL_STATUS_LABEL.reserved}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 truncate text-[15px] font-bold leading-snug text-ink transition-colors duration-fast group-hover/my:text-accent">{view.title}</h3>
          {view.meta && <p className="mt-0.5 truncate text-xs text-ink-muted">{view.meta}</p>}
        </div>
        <div className="mt-2 min-w-0">
          <p className="flex items-baseline gap-1.5">
            <span className="text-lg font-extrabold leading-none text-accent">{view.price}</span>
            {view.unit && <span className="text-[11px] text-ink-faint">{view.unit}</span>}
          </p>
          {view.place && (
            <p className="mt-1 flex items-center gap-1 text-xs text-ink-faint">
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
                <circle cx="12" cy="10" r="2.4" />
              </svg>
              <span className="truncate">{view.place}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties} data-my-property={view.id}>
      <article className={`panel group/my relative ${view.takenDown ? "" : "lift"}`} aria-disabled={view.takenDown || undefined}>
        {view.href ? (
          <Link href={view.href} className="block rounded-t-[var(--radius-panel)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            {face}
          </Link>
        ) : (
          face
        )}

        {notices.length > 0 && (
          <div className="flex flex-col gap-2 px-3 pb-3">
            {notices.map((n) => (
              <div key={n.kind} data-notice={n.kind} className={`rounded-2xl border px-3 py-2.5 text-[13px] leading-relaxed ${NOTICE_CLASS[n.kind]}`}>
                {n.kind === "dealHint" ? (
                  <p className="flex items-start gap-2">
                    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
                      <path d="M21 12a9 9 0 1 1-9-9" />
                      <path d="m21 4-9 9-3-3" />
                    </svg>
                    <span>{n.text}</span>
                  </p>
                ) : (
                  <p>{n.text}</p>
                )}
                {n.kind === "falHidden" && (
                  <div className="mt-1 flex justify-end">
                    <FalRenewal id={view.id} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex min-h-11 items-center gap-2 border-t border-line/60 ps-3.5 pe-1">
          <div className="flex min-w-0 flex-1 items-center gap-3 text-xs text-ink-muted">
            {view.views !== null && (
              <span className="inline-flex items-center gap-1" data-views>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span className="tabular-nums">{view.views}</span>
              </span>
            )}
            {view.verified && (
              <span className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-accent">
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
                  <path d="M12 2l2.4 2.1 3.2-.4.9 3.1 2.8 1.6-1.2 3 1.2 3-2.8 1.6-.9 3.1-3.2-.4L12 22l-2.4-2.1-3.2.4-.9-3.1-2.8-1.6 1.2-3-1.2-3 2.8-1.6.9-3.1 3.2.4z" />
                  <path d="m8.5 12 2.4 2.4 4.6-4.8" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="truncate">{W.verified}</span>
              </span>
            )}
          </div>
          {row && <div className="max-w-[72%] shrink-0"><MyPropertyActions property={row} /></div>}
        </div>
      </article>
    </li>
  );
}

function Thumbnail({ src }: { src: string }) {
  return (
    <Image
      src={safeImageUrl(src)}
      alt=""
      width={240}
      height={240}
      sizes="120px"
      className="size-full object-cover transition-transform duration-slow group-hover/my:scale-[1.06]"
    />
  );
}

function Thumb({ view }: { view: MyPropertyCardView }) {
  return (
    <div className="relative size-[104px] shrink-0 overflow-hidden rounded-xl bg-tint sm:size-[120px]">
      {view.coverImage ? (
        // The photo flies to the ad's first photo on its page, and back (`Morph`, by the address that page names itself
        // by); a row a takedown hid opens nothing, so names nothing.
        view.morph ? (
          <Morph of={view.morph}>
            <Thumbnail src={view.coverImage} />
          </Morph>
        ) : (
          <Thumbnail src={view.coverImage} />
        )
      ) : (
        // Deliberate stand-in, not a broken image: wanted posts legitimately have no photos.
        <div aria-hidden="true" className="grid size-full place-items-center text-accent/50">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 21h18" />
            <path d="M5 21V7l7-4 7 4v14" />
            <path d="M9 21v-6h6v6" />
          </svg>
        </div>
      )}
      {view.offer && (
        <span className="absolute start-1.5 top-1.5 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-accent shadow-sm">
          {view.offer}
        </span>
      )}
    </div>
  );
}
