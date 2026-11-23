// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * One of the customer's own projects, read for one of its three pages: the project page (design F), «العروض على هذا
 * المشروع» and «العرض المقبول» (the app's FullAskedServicePage, ProjectOffersPage and AcceptedOfferPage; 01541695,
 * 22b6aef7). Server-only.
 *
 * Everything is scoped to the visitor, never to a value from the URL: on Firebase `myRequest` and `requestOffers` are
 * addressed by `users/{me}/askedServices/{date}`; on the new backend (W-2o) the segment is the project's id, read as its
 * owner in one transaction (core's myRequestById, D10), and a project that is not the visitor's reads as none.
 *
 * Each page reads only what it draws (core calls per page, besides readMe and myRequestById):
 * - `project`: approvedQuote (the hire's completion card needs its contractor) and the place and trade catalogues (the
 *   city, the trades by name). No quotes: the project page draws none (the owner, 17 Nov 2026: «show the user all the
 *   offers» on «a new page for the offers»). And while the work is under way, where the hire's close stands (A-a; the
 *   owner, 19 Nov 2026; the app's 231f6dbcf): the page of the chat its close is asked in, D10's hireChatId — core's
 *   threadMilestones (the hire by its chat, its row, at most 50 milestones, at most 50 open asks), only for a project in
 *   progress whose hire has a chat, as the app's section reads it on opening and on every read again. And, for a project with
 *   an accepted offer, where the customer stands on reviewing its contractor (core's myReview, F2: their review, and
 *   can_review), in progress or ended, as the app's `_askReviewStanding` asks on every read: +2 statements, a hire's alone.
 * - `offers`: listQuotes (D11: fifty a page, newest first, by D11's own cursor: D11-PAGE, rev11's FR14-a) and
 *   approvedQuote (the accepted one wherever it sits). No catalogue: design C draws no project card.
 * - `hired`: approvedQuote alone — the app's `hiredOnly` reads the hired quote and nothing else of the list.
 */
import { currentPhone } from "@/lib/auth/server";
import { asVisitor } from "@/lib/auth/account";
import { myRequest, requestOffers, type RequestRow } from "@/lib/data/me";
import { requestRowFromMine } from "@/lib/data/myRequestDetail";
import { applicationFromQuote } from "@/lib/data/myQuotes";
import type { Application } from "@/lib/models/application";
import type { Budget } from "@/lib/models/projectOffers";
import { UUID_PATTERN } from "../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../backend/core/src/me.ts";
import { placeCatalogue, placeNamesOf, tradeCatalogue } from "../../../../backend/core/src/places.ts";
import { myRequestById, myRequestOrTakedownById, replacementOf, type MyRequest } from "../../../../backend/core/src/request-write.ts";
import { approvedQuote, listQuotes, QUOTES_PAGE } from "../../../../backend/core/src/application-read.ts";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import { threadMilestones } from "../../../../backend/core/src/milestones.ts";
import { myReview } from "../../../../backend/core/src/reviews-write.ts";
import type { ReviewStanding } from "@/lib/models/hireClose";
import { milestonesPage, type MilestonesPage } from "@/lib/models/projectMilestones";

/** A project's id as the API takes one (core's UUID_PATTERN, which D10 and D11 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

export type ProjectPage = "project" | "offers" | "hired";

export interface MyProject {
  phone: string;
  request: RequestRow;
  /** The new backend's own row (its photos and budget); null on Firebase. */
  mine: MyRequest | null;
  /** The page of offers (`offers`), Firebase's whole list, or none (`project`, `hired` on the new backend). */
  offers: Application[];
  /** The cursor for the next page: null after the last, and always on Firebase, which pages none. */
  next: string | null;
  /** The accepted offer, wherever it sits in the list. */
  approved: Application | null;
  /** How many offers the project has: the project's own count, not the page's. */
  total: number;
  /** The customer's budget, for each offer's verdict: none on Firebase's row. */
  budget: Budget;
  /** Whether the project names its trades: which hint «لا توجد عروض بعد» carries. */
  hasTrades: boolean;
  /** The customer's own picture, for the publisher block on their project's page (design F: the app's
   *  `projectPosterPicture` on the viewer's own project); "" on Firebase. */
  picture: string;
  /** The project's district by the catalogue's name (the place line); null where none, and off the project page. */
  district: string | null;
  /** Where the hire's close stands, for «إنجاز المشروع» (A-a): the chat its close is asked in (D10's hireChatId, null while the
   *  pair has none) and that chat's page as the visitor reads it (null with no chat, or none there for them: a block closed
   *  it). On the new backend's project page alone, for a project in progress; absent everywhere else. */
  hire?: { chatId: string | null; page: MilestonesPage | null };
  /** Where the visitor stands on reviewing the accepted offer's contractor for this project (F2): on the new backend's project
   *  page alone, for a project with an accepted offer whose contractor has an account; absent everywhere else. */
  review?: ReviewStanding;
}

/** null for nobody signed in, "none" for no such project of the visitor's, "again" for a cursor that is not D11's or is
 *  past quotes since removed. */
export type MyProjectRead = null | "none" | "again" | MyProject;

async function firebaseProject(serviceDate: string): Promise<MyProjectRead> {
  const phone = await currentPhone();
  if (!phone) return null;
  const [request, offers] = await Promise.all([myRequest(phone, serviceDate), requestOffers(phone, serviceDate)]);
  if (!request) return "none";
  return {
    phone, request, mine: null, offers, next: null, approved: offers.find((o) => o.status === "approved") ?? null,
    total: offers.length, budget: { budgetMin: 0, budgetMax: 0 }, hasTrades: request.services.length > 0,
    picture: "", district: null,
  };
}

async function apiProject(id: string, page: ProjectPage, cursor: string | null): Promise<MyProjectRead> {
  const found = await asVisitor(async (tx) => {
    const me = await readMe(tx);
    // The project's own page reads through D10's route (myRequestOrTakedownById: the project, and one a report's takedown hid that still
    // stands, which its owner sees READ-ONLY, 0384/0511); the offers and accepted pages keep `myRequestById`, which reads no hidden
    // project, so a takedown reaches neither (their reads are unchanged).
    const mine = AN_ID.test(id) ? await (page === "project" ? myRequestOrTakedownById(tx, id) : myRequestById(tx, id)) : null;
    if (!me || !mine) return { me, mine: null };
    let quotes = null;
    if (page === "offers") {
      try {
        quotes = (await listQuotes(tx, id, { cursor, limit: QUOTES_PAGE })) ?? { items: [], nextCursor: null };
      } catch (error) {
        if (error instanceof BadCursorError) return { me, mine, again: true as const };
        throw error;
      }
    }
    // READ-ONLY (a takedown): no offer, no hire and no review is read for it — it has none to act on, and only «عدّل وأعد الإرسال» is drawn.
    const won = mine.takenDown ? null : await approvedQuote(tx, id);
    if (page !== "project") return { me, mine, quotes, won, city: null, district: null, labels: new Map<number, string>() };
    const { city, district } = placeNamesOf(await placeCatalogue(tx), { cityId: mine.cityId, districtId: mine.districtId });
    const labels = new Map((await tradeCatalogue(tx)).map((t) => [t.id, t.label] as const));
    if (mine.takenDown) return { me, mine, quotes, won, city, district, labels };
    // A-a: the hire's page, from the chat its close is asked in, only while the work is under way and that chat is known.
    const hireChatId = mine.status === "inProgress" ? mine.hireChatId : null;
    const hirePage = hireChatId ? await threadMilestones(tx, hireChatId) : null;
    // The review of the hired contractor (F2), asked for a hire whatever its state: the store says when it opens.
    const review = won?.contractor.id ? await myReview(tx, won.contractor.id, id) : null;
    return { me, mine, quotes, won, city, district, labels, hire: { chatId: hireChatId, page: hirePage }, review };
  });
  if (!found?.value.me) return null;
  const v = found.value;
  if (!v.mine) return "none";
  // A cursor that is not D11's, or one past quotes since removed, starts again from the first page.
  if ("again" in v || (cursor !== null && (v.quotes?.items.length ?? 0) === 0)) return "again";
  const phone = v.me.phone ?? "";
  return {
    phone, request: requestRowFromMine(v.mine, v.city, v.labels, phone), mine: v.mine,
    offers: (v.quotes?.items ?? []).map(applicationFromQuote), next: v.quotes?.nextCursor ?? null,
    approved: v.won ? applicationFromQuote(v.won) : null, total: v.mine.applicationsCount,
    budget: { budgetMin: v.mine.budgetMin, budgetMax: v.mine.budgetMax }, hasTrades: v.mine.tradeIds.length > 0,
    picture: v.me.imageUrl, district: v.district,
    ...("hire" in v && v.hire ? { hire: { chatId: v.hire.chatId, page: v.hire.page ? milestonesPage(v.hire.page) : null } } : {}),
    ...("review" in v && v.review ? { review: { written: v.review.review !== null, mayWrite: v.review.canReview } } : {}),
  };
}

/** The project for `page`, from whichever sign-in this build runs (`onNewBackend`). */
export function readMyProject(
  serviceDate: string, page: ProjectPage, { onNewBackend, cursor = null }: { onNewBackend: boolean; cursor?: string | null },
): Promise<MyProjectRead> {
  return onNewBackend ? apiProject(serviceDate, page, page === "offers" ? cursor : null) : firebaseProject(serviceDate);
}

/**
 * Where a REPLACED project went (0511; the app's `fetchMineDetail` follows the server's `error.replacedBy`): the id of the visitor's
 * own live replacement of `id` — the last of a chain — or null. Asked by the project's page after its read answered none, so a
 * customer's own old link or notice opens the replacement; one more key read (core's replacementOf, owner-only: a stranger and a
 * contractor learn nothing), on that miss alone. The offers, plan and accepted pages keep `myRequestById`, which is read as before.
 */
export async function replacedProjectOf(id: string): Promise<string | null> {
  if (!AN_ID.test(id)) return null;
  const found = await asVisitor((tx) => replacementOf(tx, id));
  return found?.value ?? null;
}
