// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The projects board's own doors, and who is shown the board at all: the app's `AskedServicesPage._row`
 * (`mobile-app/lib/ui/pages/asked_services_page.dart`) and `seesProjectsBoard` (`logic/users_cubit/projects_board.dart`).
 * The words are the Dart's, held to it by boardOwn.test.ts.
 *
 *  - WHOSE: a card of the visitor's own project (`isMine`: the project's customer is the reader) draws «حذف» (`canDelete`,
 *    its customer's alone, and not while the work is under way) or, while it is (`underWay = isMine && isInProgress`),
 *    «إلغاء المشروع» in its place (the server refuses a hired project's delete, `request_hired`; the owner, 22 Nov 2026,
 *    «3-fix it», the app's ba3d5395d), in a row under the card. NO «تعديل» (0511; the owner, 23 Nov 2026: «a user can't edit a
 *    project unless a moderator took it down»): the board shows open and closed projects, which nobody edits; a project a
 *    moderator refused or took down is on no board, and its «عدّل وأعد الإرسال» is on «مشاريعي»'s card and its own page. The
 *    one-field box that used to sit here (`_EditDetailsDialog`) is gone with the cubit's `editAskedSeriveDetails`. A guest owns
 *    nothing. A board card names no customer, so the site learns which are the visitor's from the visitor's own projects (D9),
 *    read once for the whole board (BoardOwnDoors.tsx).
 *  - «إلغاء المشروع» is the project page's own cancel, one helper in the app (`cancelProjectFromCard`) and on the site the
 *    cancel «مشاريعي»'s menu and the project page use (CancelProject.tsx's `cancelSteps`, `cancelAnswer` and `sendCancel`;
 *    `hiredContractor`): the hired contractor's name read once from the project's offers on the tap («المقاول» if that
 *    read fails), the two steps, the cancel door, «تم إلغاء المشروع», and the project then shown «ملغي» with «حذف» back.
 *  - «حذف» asks first, with no title: «هل تريد حذف المشروع ؟», «لا» or a red «نعم» (`_confirmDelete`); the project then
 *    leaves the board (the cubit drops it from the list, with no toast), and a refusal is the app's alert toast, by its
 *    code, else «تعذر حذف المشروع، حاول مرة أخرى».
 *  - WHO SEES THE BOARD: a guest, and a signed-in account the server says is not a customer's; a customer never does
 *    (the owner, 12 Nov 2026: «projects listing should not appear to the normal user»). A customer's projects are
 *    «مشاريعي» on «حسابي» (home_page.dart: the customer's «طلباتي» left the bar for it, 16 Nov 2026).
 */
import type { ApiResult } from "@/lib/api/client";
import { workUnderWay } from "./myProject";

/** The doors under the card, in the app's order: «حذف» or, while the work is under way, «إلغاء المشروع»
 *  (`kCancelProjectButton`). */
export const BOARD_OWN = { delete: "حذف", cancel: "إلغاء المشروع" } as const;

/** `_confirmDelete`: the question (the dialog's only words; it has no title), the refusal and the red yes. */
export const BOARD_DELETE_ASK = { question: "هل تريد حذف المشروع ؟", no: "لا", yes: "نعم" } as const;

/** `_confirmDelete`'s line for a refusal kApiMessages does not name. */
export const BOARD_DELETE_FAILED = "تعذر حذف المشروع، حاول مرة أخرى";

/** `kCancelProjectFailed` (applications_section.dart), the line of a cancel that could not be made. «إلغاء المشروع» loads its words
 *  (CancelProject.tsx, `CANCEL_FAILED`) on the first tap; this copy is for the one time that load fails, so it needs no chunk. */
export const BOARD_CANCEL_FAILED = "تعذر إلغاء المشروع، حاول مرة أخرى";

/** Where a customer is sent instead of the board: «مشاريعي». */
export const CUSTOMER_PROJECTS = "/me/requests";

/** One of the visitor's own projects as the board's doors need it: its state, and whether it was cancelled (0390). */
export interface OwnProject {
  status: string;
  cancelled: boolean;
}

/** The doors one card draws (`_row`): none for a card that is not the visitor's; for theirs «حذف» (`canDelete = isMine &&
 *  !underWay`) or, while the work is under way (`underWay = isMine && isInProgress`), «إلغاء المشروع» (`canCancel`), and no
 *  edit at all (0511). A cancelled project is closed, not in progress: «حذف» is back. */
export function boardDoors(own: OwnProject | undefined): { canDelete: boolean; canCancel: boolean } {
  if (!own) return { canDelete: false, canCancel: false };
  const underWay = workUnderWay(own.status);
  return { canDelete: !underWay, canCancel: underWay };
}

/** The visitor's own projects, by id, from D9's answer (GET /me/requests): none for a refusal or a shape it is not. A project a report's
 *  takedown hid (`takenDown: true`) is READ-ONLY (0384, 0511: only «عدّل وأعد الإرسال», on «مشاريعي» and its own page): it is none of the
 *  visitor's here, so the board draws neither «حذف» nor «إلغاء المشروع» under a card that names its id. */
export function ownProjectsFrom(r: ApiResult<unknown>): Map<string, OwnProject> | null {
  if (!r.ok) return null;
  const items = (r.data as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  const own = new Map<string, OwnProject>();
  for (const row of items as Array<Record<string, unknown> | null>) {
    if (typeof row?.id !== "string" || typeof row.status !== "string" || row.takenDown === true) continue;
    own.set(row.id, { status: row.status, cancelled: typeof row.cancelledAt === "string" && row.cancelledAt !== "" });
  }
  return own;
}

/**
 * Who the board is for, from the visitor's own account (B1, GET /me): `board` for an account that is not a customer's
 * (me_api.dart: `wasCustomer` is `role == 'customer'`), `customer` for a customer's, and `null` when the account did not
 * answer: nothing is decided on a failure, so a contractor whose read failed is not sent away.
 */
export function boardViewerOf(r: ApiResult<unknown>): "board" | "customer" | null {
  if (!r.ok || r.status !== 200) return null;
  const me = r.data as { role?: unknown } | null;
  if (me === null || typeof me !== "object" || typeof me.role !== "string") return null;
  return me.role === "customer" ? "customer" : "board";
}
