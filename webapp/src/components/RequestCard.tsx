// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import { STATUS_LABEL } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import type { RequestCardView } from "@/lib/models/requestCard";
import { READINESS_LABEL } from "@/lib/models/completeness";

/**
 * One project request on the board, matching `_AskedServiceCard` in
 * `mobile-app/lib/ui/widgets/home/asked_services_carousel.dart`.
 *
 * A request has no title field, so the heading is derived — the trades come first
 * when there are any, because that is the line a contractor scans to decide whether
 * the job is theirs.
 *
 * It takes a `RequestCardView`, not an `AskedServiceModel` (7a): both databases map into
 * that shape, and it is the card's whole public surface (see `requestCard.ts`).
 */
export function RequestCard({
  request,
  index = 0,
}: {
  request: RequestCardView;
  index?: number;
}) {
  const budget = request.budget;
  const posted = agoLabel(request.postedAt);
  const open = request.status === "open";
  const readiness = request.readiness;

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      {/* The card's words are the poster's own, and a pasted link or any long unbroken run in them breaks to the
          card's width. What does that is <body>'s overflow-wrap: anywhere (globals.css, WRAP-SET), which every line
          inherits: with this class and min-w-0 both taken out and that rule kept, the board overflows 0px at 320, 360
          and 390 (rev11's FR21). `wrap-anywhere` repeats the rule here as a pin, so an ancestor that narrows the
          inherited value does not reach the card. A plain literal, never a template one: Tailwind takes no class
          that runs into `${`. */}
      <CardLink
        href={request.href}
        className="panel lift flex h-full min-w-0 flex-col p-6 wrap-anywhere"
      >
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-[17px] font-bold leading-snug text-ink">
            {request.title}
          </h3>
          {/* Urgency only while the request is open, as the app shows it: on the closed tab
              (0317) every card is closed, and a closed urgent job is finished business. */}
          {request.isUrgent && open && (
            <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-white">
              عاجل
            </span>
          )}
          {!open && (
            <span className="shrink-0 rounded-full bg-black/5 px-2.5 py-1 text-xs text-ink-faint">
              {STATUS_LABEL[request.status]}
            </span>
          )}
          {open && readiness === "quotable" && (
            // Only the top bucket earns a chip here. «مختصر» is true of most of
            // the back catalogue, and a board where two rows in three carry a
            // grey "this one is thin" label is a board that reads as broken
            // rather than one that reads as informative — the detail page says
            // it in full, where the contractor is actually deciding.
            <span className="shrink-0 rounded-full bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent">
              {READINESS_LABEL.quotable}
            </span>
          )}
        </div>

        {request.details && (
          <p className="mt-2.5 line-clamp-2 leading-relaxed text-ink-muted">
            {request.details}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line/60 pt-4 text-xs text-ink-faint">
          <span>{request.place}</span>
          {/* The poster's first name, on a Postgres card (0318) — «بواسطة», which needs no verb to
              agree with a name the card cannot know the gender of (rev, OC-4). */}
          {request.poster && <span>· بواسطة {request.poster}</span>}
          {posted && <span>· {posted}</span>}
          {budget && <span className="font-medium text-accent">· {budget}</span>}
          {request.applicationsCount > 0 && (
            <span>· {request.applicationsCount} عرض</span>
          )}
          {request.views > 0 && <span>· {request.views} مشاهدة</span>}
          {request.photoCount > 0 && (
            <span>· {request.photoCount} صورة</span>
          )}
        </div>
      </CardLink>
    </li>
  );
}
