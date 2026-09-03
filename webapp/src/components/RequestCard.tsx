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

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={`/requests/${requestSlug(request)}`}
        className="card block h-full p-4 transition-all duration-fast hover:-translate-y-0.5 hover:shadow-md"
      >
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 font-semibold leading-snug text-ink">
            {requestTitle(request)}
          </h3>
          {request.isUrgent && (
            <span className="shrink-0 rounded-pill bg-accent px-2 py-0.5 text-xs font-medium text-white">
              عاجل
            </span>
          )}
          {!open && (
            <span className="shrink-0 rounded-pill bg-black/5 px-2 py-0.5 text-xs text-ink-faint">
              {STATUS_LABEL[request.status]}
            </span>
          )}
        </div>

        {request.serviceDetails && (
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-muted">
            {request.serviceDetails}
          </p>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-faint">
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
