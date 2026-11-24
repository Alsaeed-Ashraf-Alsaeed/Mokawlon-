// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE HEAD OF BOTH PROJECT RATING BOXES (the app's `RatingBoxHeader`, review_widgets.dart; the owner, 24 Nov 2026, fix 14: «the contractor's
 * box named nobody and no project, where the customer's names both»): the title «قيّم <the person rated>», the line saying what the rating
 * is for, and — when the project's title is known — the chip naming which job is being asked about, for a person who worked on the same
 * account twice. One widget there so the two boxes cannot drift; one here for the contractor's box («قيّم <العميل>»: the chat's, the
 * project card's and the payment plan's, where the page that mounts the plan hands it the customer's name and the project's label: the contractor's
 * /me/offers/[id]/plan reads them from D2 once its box can open, with the function the project card's page uses (`ratingNamesOf`), and the box says
 * «قيّم العميل» with no chip only where D2 answers nothing) and its chip, which the customer's box in the chat's shell draws too. Nothing below it:
 * the stars and the rest are the boxes' own. The app's grabber is the sheet's, and the site's dialog has its own handle.
 */

/** The app's `Icons.work_outline` before the project's line, at its 13 px. */
function WorkMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"
      className="mt-[3px] size-[13px] shrink-0 text-accent">
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
    </svg>
  );
}

/** The project's one line as a chip (`rating-box-project`): two lines at most, an ellipsis after. None when the summary is blank. */
export function ProjectChip({ summary }: { summary: string }) {
  if (summary.trim() === "") return null;
  return (
    <p data-rating-box="project" className="flex min-w-0 items-start gap-1.5 rounded-[10px] bg-tint/35 px-2.5 py-[7px] text-xs leading-normal text-ink-muted">
      <WorkMark />
      <span className="line-clamp-2 min-w-0 flex-1">{summary}</span>
    </p>
  );
}

export function RatingBoxHeader({
  title, purpose, projectSummary = "", headingId,
}: {
  title: string;
  purpose: string;
  /** A one-line excerpt of the project; no chip when empty. */
  projectSummary?: string;
  /** The dialog's label, when this heading is what it is named by. */
  headingId?: string;
}) {
  return (
    <div className="min-w-0 flex-1">
      <h2 id={headingId} data-rating-box="title" className="text-h3 font-extrabold text-ink">{title}</h2>
      <p data-rating-box="purpose" className="mt-1 text-sm text-ink-faint">{purpose}</p>
      {projectSummary.trim() !== "" && (
        <div className="mt-2.5">
          <ProjectChip summary={projectSummary} />
        </div>
      )}
    </div>
  );
}
