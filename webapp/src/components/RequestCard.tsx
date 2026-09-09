// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import {
  budgetLabel,
  locationLabel,
  postedLabel,
  requestSlug,
  requestTitle,
  STATUS_LABEL,
  type AskedServiceModel,
} from "@/lib/models/askedService";
import { READINESS_LABEL, requestCompleteness } from "@/lib/models/completeness";

/**
 * One project request on the board, matching `_AskedServiceCard` in
 * `mobile-app/lib/ui/widgets/home/asked_services_carousel.dart`.
 *
 * A request has no title field, so the heading is derived — see
 * {@link requestTitle}. The trades come first when there are any, because that
 * is the line a contractor scans to decide whether the job is theirs.
 */
export function RequestCard({
  request,
  index = 0,
}: {
  request: AskedServiceModel;
  index?: number;
}) {
  const budget = budgetLabel(request);
  const posted = postedLabel(request);
  const open = request.status === "open";

  // Free: this card already holds the whole document.
  const { readiness } = requestCompleteness(request);

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={`/requests/${requestSlug(request)}`}
        className="panel lift flex h-full flex-col p-6"
      >
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-[17px] font-bold leading-snug text-ink">
            {requestTitle(request)}
          </h3>
          {request.isUrgent && (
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

        {request.serviceDetails && (
          <p className="mt-2.5 line-clamp-2 leading-relaxed text-ink-muted">
            {request.serviceDetails}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line/60 pt-4 text-xs text-ink-faint">
          <span>{locationLabel(request)}</span>
          {posted && <span>· {posted}</span>}
          {budget && <span className="font-medium text-accent">· {budget}</span>}
          {request.applicationsCount > 0 && (
            <span>· {request.applicationsCount} عرض</span>
          )}
          {request.views > 0 && <span>· {request.views} مشاهدة</span>}
          {request.images.length > 0 && (
            <span>· {request.images.length} صورة</span>
          )}
        </div>
      </CardLink>
    </li>
  );
}
