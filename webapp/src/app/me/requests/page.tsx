// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import { redirect } from "next/navigation";
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { myRequests, type RequestRow } from "@/lib/data/me";
import { requestRowFromMine } from "@/lib/data/myRequestDetail";
import { readMe } from "../../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf, tradeCatalogue } from "../../../../../backend/core/src/places.ts";
import { BadCursorError, myRequests as myOwnRequests } from "../../../../../backend/core/src/request-write.ts";
import { MeShell } from "@/components/me/MeShell";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { requestSlugFor, type AskedServiceStatus } from "@/lib/models/askedService";
import { MyRequestActions } from "@/components/me/MyRequestActions";
import { MyProjectsFilter } from "@/components/me/MyProjectsFilter";
import { AddProjectFab } from "@/components/me/AddProjectFab";
import { TakenDownCard } from "@/components/me/TakenDownCard";
import { TAP_BAND } from "@/components/tapBand";
import { arabicRelativeTime } from "@/lib/models/time";
import {
  MY_PROJECTS_EMPTY, MY_PROJECTS_TITLE, MY_PROJECT_NO_BUDGET, ownerMayEdit, projectNotices, projectSearchText, type MyProjectNotice,
} from "@/lib/models/myProject";
import { safeImageUrl } from "@/lib/safe";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  pending: "قيد المراجعة",
  open: "مفتوح",
  inProgress: "قيد التنفيذ",
  closed: "مغلق",
  completed: "مكتمل",
  rejected: "مرفوض",
  cancelled: "ملغي",
};

/** How many projects a page draws: D9's largest page. */
const SHOWN = 50;

/** A page of the customer's projects, from whichever sign-in this build runs, and the cursor for the next (null after
 *  the last, and always on Firebase); null for nobody signed in. */
type Listed = { phone: string; rows: RequestRow[]; next: string | null } | null;

async function firebaseRows(): Promise<Listed> {
  const phone = await currentPhone();
  if (!phone) return null;
  return { phone, rows: await myRequests(phone), next: null };
}

/**
 * The same on the new backend (W-2n): one transaction as the signed-in visitor — readMe, core's myRequests (D9, what
 * the API's GET /me/requests answers: the visitor's own projects in every state, fifty to a page and the next page by
 * D9's cursor, `?cursor=`, MINE-CURSOR), and, when there is one, the catalogues that name their cities and trades — each
 * row read as the app's API build reads its list (requestRowFromMine).
 */
async function apiRows(cursor: string | null): Promise<Listed | "again"> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    let mine;
    try {
      mine = await myOwnRequests(tx, { cursor, limit: SHOWN });
    } catch (error) {
      if (error instanceof BadCursorError) return { me, rows: [] as RequestRow[], next: null, again: true };
      throw error;
    }
    // A cursor past projects since removed starts again from the first page, as one that is not D9's does.
    const again = cursor !== null && mine.items.length === 0;
    if (!me || mine.items.length === 0) return { me, rows: [] as RequestRow[], next: null, again };
    const places = await placeCatalogue(tx);
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    // The city and the district by name, for design D's place line («توريد وتنفيذ · الرياض، الملقا»).
    const named = (m: { cityId: number | null; districtId: number | null }) => placeNamesOf(places, m);
    return {
      me,
      rows: mine.items.map((m) => {
        const { city, district } = named(m);
        return requestRowFromMine(m, city, labels, me.phone ?? "", district);
      }),
      next: mine.nextCursor,
      again,
    };
  });
  if (!found?.value.me) return null;
  if (found.value.again) return "again";
  return { phone: found.value.me.phone ?? "", rows: found.value.rows, next: found.value.next };
}

export default async function MyRequestsPage({ searchParams }: { searchParams: Promise<{ cursor?: string | string[] }> }) {
  const raw = (await searchParams).cursor;
  const cursor = typeof raw === "string" && raw !== "" ? raw : null;
  const onNewBackend = signInFrom(process.env) === "api";
  const listed = onNewBackend ? await apiRows(cursor) : await firebaseRows();
  if (!listed) redirect("/login?next=%2Fme%2Frequests");
  if (listed === "again") redirect("/me/requests");
  const { phone, rows, next } = listed;
  // A project's plan: on the new backend only for a project somebody was hired on — in progress, or completed after it
  // (W-2p) — where there is a second party to agree with; Firebase's list has always linked it on every card.
  const planPage = (r: RequestRow) => !onNewBackend || r.status === "inProgress" || r.status === "completed";

  return (
    <MeShell title={MY_PROJECTS_TITLE}>
      {rows.length === 0 ? (
        // No second way to a new project here: «أضف مشروع» floats over the page, the app's one (28a31f79).
        <div className="rounded-panel border border-dashed border-line px-6 py-14 text-center">
          <p className="font-bold text-ink">{MY_PROJECTS_EMPTY.title}</p>
          <p className="mt-2 text-sm text-ink-muted">{MY_PROJECTS_EMPTY.message}</p>
        </div>
      ) : (
        <MyProjectsFilter>
          {/* Design D (cab3fd12): each project one card, what the owner must read and every action INSIDE it. Room
              under the last card for the floating «أضف مشروع», as the app leaves 90 under its last. */}
          <ul className="grid grid-cols-1 gap-5 pb-24 xl:grid-cols-2">
            {rows.map((r, i) => r.takenDown ? (
              // ONE action under it, «عدّل وأعد الإرسال», where the app draws it (`_RequestCard`, 0511): not for a hired one.
              <TakenDownCard
                key={r.id}
                title={r.serviceDetails || "بدون وصف"}
                line={r.location || undefined}
                index={i}
                edit={ownerMayEdit(r.status, r.cancelled === true, true) ? `/me/requests/${requestSlugFor(r.id)}/edit` : undefined}
              />
            ) : (
              <li
                key={r.id}
                data-project=""
                data-open={r.isOpen ? "1" : "0"}
                data-search={projectSearchText(r)}
                className="rise-in"
                style={{ "--i": i % 6 } as React.CSSProperties}
              >
                {projectCard(r, phone, planPage(r))}
              </li>
            ))}
          </ul>
        </MyProjectsFilter>
      )}
      {next && (
        <div className="-mt-16 mb-24 text-center">
          <Link href={`/me/requests?cursor=${encodeURIComponent(next)}`} className="btn btn-quiet px-5 py-2 text-sm">
            طلبات أقدم
          </Link>
        </div>
      )}
      <AddProjectFab />
      {/* The list read again, quietly, when the page is shown again (the app's MyRequestsPage is ReadsAgainWhenShown). */}
      <ReadsAgainWhenShown />
    </MeShell>
  );
}

/** One row of the «إجراءات» menu: the project's other pages, beside the menu's own close and delete. 44px tall on a phone, its
 * words in the middle of it (a flex row: a block's words would sit at its top), as the menu's own buttons are. */
const MENU_ROW = "flex items-center rounded-lg px-3 py-2 text-[13px] font-medium text-ink max-sm:min-h-11 transition-colors duration-fast hover:bg-ground focus-visible:bg-ground";

/** The status chip's colours, the app's `askedServiceStatusColor` on its own 10% wash; «ملغي» reads as closed. */
const STATUS_COLOUR: Record<string, string> = {
  pending: "#B26A00", rejected: "#B3261E", open: "#2E7D32", inProgress: "#1565C0", completed: "#00695C", closed: "#616161",
};

/** A notice's colours (`MyProjectNotice`): the review amber, a refusal red, the offers waiting the brand's green. */
const NOTICE_TONE: Record<MyProjectNotice["kind"], string> = {
  review: "bg-[#FFF4E5] text-[#7A4A00]",
  rejected: "bg-[#FDEDED] text-[#7A1F1A]",
  offers: "bg-accent-soft text-accent",
};

/**
 * One project as design D draws it (`MyProjectCard`): the photo at the start, beside it the status, the title, the price,
 * the place and the age; under them what to read; last, one row with the offers and the views, then «عدّل وأعد الإرسال» (a refused project's alone) and the
 * «إجراءات» menu. No «حفظ» (nobody saves their own project), no brief or trades (the project's page has them). Called,
 * not mounted, so the page's tree holds its links and controls.
 */
function projectCard(r: RequestRow, phone: string, plan: boolean) {
  const statusKey = r.cancelled ? "closed" : r.status;
  const colour = STATUS_COLOUR[statusKey] ?? STATUS_COLOUR.closed;
  const posted = r.date ? new Date(r.date) : null;
  const age = posted && !Number.isNaN(posted.getTime()) ? arabicRelativeTime(posted) : null;
  const notices = projectNotices(r);
  const own = `/me/requests/${encodeURIComponent(r.id)}`;
  return (
    <article className="panel lift group/mine relative flex h-full flex-col overflow-hidden">
      <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
        <Link
          href={own}
          spinner={false}
          aria-label={r.card.title}
          className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-tint ring-1 ring-black/5 sm:size-26"
        >
          {r.card.photo ? (
            <Image
              src={safeImageUrl(r.card.photo)}
              alt=""
              width={208}
              height={208}
              sizes="104px"
              className="size-full object-cover transition-transform duration-slow ease-out group-hover/mine:scale-110"
            />
          ) : (
            <span aria-hidden="true" className="grid size-full place-items-center text-accent/60">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3.5 17.5a1.8 1.8 0 0 0 2.5 2.5l5.8-5.8a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.2-.3-.3-2.2z" />
              </svg>
            </span>
          )}
        </Link>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
          <div className="min-w-0">
            <span
              className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold"
              style={{ color: colour, backgroundColor: `${colour}1a` }}
            >
              {r.cancelled ? "ملغي" : STATUS_LABEL[r.status] ?? (r.isOpen ? "مفتوح" : "مغلق")}
            </span>
            {/* A 44px band over the 23px line for a phone's finger (TAP_BAND); the line truncates inside it, since a
                link that clips its own overflow would clip its band. */}
            <Link href={own} spinner={false} className={`${TAP_BAND} mt-1 block text-[15px] font-extrabold text-ink hover:text-accent`}>
              <span className="block truncate">{r.card.title}</span>
            </Link>
          </div>
          <div className="min-w-0">
            <p className={`truncate font-extrabold ${r.card.price ? "text-[14px] text-accent" : "text-[13px] text-ink-muted"}`}>
              {r.card.price ?? MY_PROJECT_NO_BUDGET}
            </p>
            <p className="truncate text-xs text-ink-muted">{r.card.placeLine}</p>
            {age && <p className="mt-0.5 text-[11px] text-ink-faint">{age}</p>}
          </div>
        </div>
      </div>

      {/* No readiness nudge here: the app's «مشاريعي» has none, and the owner took readiness off the publisher's own
          views (16 Nov, full_asked_service_page.dart); the lead's call, 19 Nov. */}
      {notices.length > 0 && (
        <div className="space-y-2 px-3 pb-3 sm:px-4">
          {notices.map((n) => (
            <p key={n.kind} className={`rounded-xl px-3 py-2 text-[12.5px] font-bold leading-relaxed ${NOTICE_TONE[n.kind]}`}>
              {n.text}
            </p>
          ))}
        </div>
      )}

      <div className="mt-auto flex min-h-12 items-center gap-2 border-t border-black/[0.07] ps-4 pe-1">
        <dl className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5 text-[12px] text-ink-muted">
          <div className="flex items-center gap-1">
            <dt>العروض</dt>
            <dd className="font-semibold tabular-nums text-ink">{r.applicationsCount}</dd>
          </div>
          {r.views !== null && (
            <div className="flex items-center gap-1">
              <dt>المشاهدات</dt>
              <dd className="tabular-nums">{r.views}</dd>
            </div>
          )}
        </dl>
        {/* «عدّل وأعد الإرسال» in sight, on a refused project alone; closing, reopening and deleting in «إجراءات», with the project's other pages: its offers, its
            public page, and its plan once somebody was hired on it. */}
        <MyRequestActions
          phone={phone}
          // The project's own id — the document's on Firebase, the row's on the new backend — never its `date` field,
          // which on the new backend is when it was posted (W-2n).
          date={r.id}
          status={r.status as AskedServiceStatus}
          cancelled={r.cancelled === true}
          applicationsCount={r.applicationsCount}
        >
          <Link href={own} spinner={false} role="menuitem" className={MENU_ROW}>
            العروض ({r.applicationsCount})
          </Link>
          {r.publicPath && (
            <Link href={r.publicPath} spinner={false} role="menuitem" className={MENU_ROW}>
              الصفحة العامة
            </Link>
          )}
          {plan && (
            <Link href={`${own}/plan`} spinner={false} role="menuitem" className={MENU_ROW}>
              خطة الدفعات
            </Link>
          )}
        </MyRequestActions>
      </div>
    </article>
  );
}
