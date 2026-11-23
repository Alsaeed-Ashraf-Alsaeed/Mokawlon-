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
 *    «3-fix it», the app's ba3d5395d), and then «تعديل» (`mayEdit = isMine && ownerMayEdit(askedService)`, E-a: not once an
 *    offer is accepted), in a row under the card. A guest owns nothing. A board card names no customer, so the site learns
 *    which are the visitor's from the visitor's own projects (D9), read once for the whole board (BoardOwnDoors.tsx).
 *  - «إلغاء المشروع» is the project page's own cancel, one helper in the app (`cancelProjectFromCard`) and on the site the
 *    cancel «مشاريعي»'s menu and the project page use (CancelProject.tsx's `cancelSteps`, `cancelAnswer` and `sendCancel`;
 *    `hiredContractor`): the hired contractor's name read once from the project's offers on the tap («المقاول» if that
 *    read fails), the two steps, the cancel door, «تم إلغاء المشروع», and the project then shown «ملغي» with «حذف» back.
 *  - «حذف» asks first, with no title: «هل تريد حذف المشروع ؟», «لا» or a red «نعم» (`_confirmDelete`); the project then
 *    leaves the board (the cubit drops it from the list, with no toast), and a refusal is the app's alert toast, by its
 *    code, else «تعذر حذف المشروع، حاول مرة أخرى».
 *  - «تعديل» is the description alone, in a box (`_EditDetailsDialog`): «تعديل تفاصيل المشروع», the field with its count,
 *    «التفاصيل مطلوبة» or «التفاصيل قصيرة جداً» while it is not between 10 and 1000 characters, «إلغاء» and «نشر» (only
 *    while it is). The project is read whole first and sent back whole with the new description (the cubit's
 *    `editAskedSeriveDetails`: D10, then D4, «change the details and nothing else»); «تم تعديل الطلب», or the refusal's
 *    words else «تعذر تعديل الطلب، حاول مرة أخرى», and after `edit_hired` the board read again.
 *  - WHO SEES THE BOARD: a guest, and a signed-in account the server says is not a customer's; a customer never does
 *    (the owner, 12 Nov 2026: «projects listing should not appear to the normal user»). A customer's projects are
 *    «مشاريعي» on «حسابي» (home_page.dart: the customer's «طلباتي» left the bar for it, 16 Nov 2026).
 */
import type { ApiResult } from "@/lib/api/client";
import { mapsUrlOrEmpty } from "@/lib/api/mapsUrl";
import { MAX_REQUEST_IMAGES } from "./askedService";
import { ownerMayEdit, workUnderWay } from "./myProject";

/** The doors under the card, in the app's order: «حذف» or, while the work is under way, «إلغاء المشروع»
 *  (`kCancelProjectButton`), then «تعديل». */
export const BOARD_OWN = { delete: "حذف", cancel: "إلغاء المشروع", edit: "تعديل" } as const;

/** `_confirmDelete`: the question (the dialog's only words; it has no title), the refusal and the red yes. */
export const BOARD_DELETE_ASK = { question: "هل تريد حذف المشروع ؟", no: "لا", yes: "نعم" } as const;

/** `_confirmDelete`'s line for a refusal kApiMessages does not name. */
export const BOARD_DELETE_FAILED = "تعذر حذف المشروع، حاول مرة أخرى";

/** `kCancelProjectFailed` (applications_section.dart), the line of a cancel that could not be made. «إلغاء المشروع» loads its words
 *  (CancelProject.tsx, `CANCEL_FAILED`) on the first tap; this copy is for the one time that load fails, so it needs no chunk. */
export const BOARD_CANCEL_FAILED = "تعذر إلغاء المشروع، حاول مرة أخرى";

/** `_EditDetailsDialog` and `_editDetails`: the box's title, its answers, the field's two errors and the two toasts. */
export const EDIT_DETAILS = {
  title: "تعديل تفاصيل المشروع",
  cancel: "إلغاء",
  publish: "نشر",
  required: "التفاصيل مطلوبة",
  short: "التفاصيل قصيرة جداً",
  done: "تم تعديل الطلب",
  failed: "تعذر تعديل الطلب، حاول مرة أخرى",
} as const;

/** The box's bounds (`_maxLength`, «matches the publish form's own cap», and the 10 its `valid` asks). */
export const EDIT_DETAILS_MAX = 1000;
export const EDIT_DETAILS_MIN = 10;

/** Where a customer is sent instead of the board: «مشاريعي». */
export const CUSTOMER_PROJECTS = "/me/requests";

/**
 * What the box says under its field, of the text as typed: the app trims it (`controller.text.trim()`), then «التفاصيل
 * مطلوبة» for none, «التفاصيل قصيرة جداً» under ten; nothing between ten and the cap. Counted as Dart's `length` counts, in
 * UTF-16 units, which is JavaScript's too.
 */
export function detailsProblem(typed: string): string | null {
  const text = typed.trim();
  if (text.length === 0) return EDIT_DETAILS.required;
  if (text.length < EDIT_DETAILS_MIN) return EDIT_DETAILS.short;
  return null;
}

/** Whether «نشر» takes the text (`valid`): ten characters at least and the cap at most, trimmed. */
export function detailsValid(typed: string): boolean {
  const n = typed.trim().length;
  return n >= EDIT_DETAILS_MIN && n <= EDIT_DETAILS_MAX;
}

/** The count under the field (`counterText`): the trimmed text's length over the cap. */
export function detailsCount(typed: string): string {
  return `${typed.trim().length}/${EDIT_DETAILS_MAX}`;
}

/** One of the visitor's own projects as the board's doors need it: its state, and whether it was cancelled (0390). */
export interface OwnProject {
  status: string;
  cancelled: boolean;
}

/** The doors one card draws (`_row`): none for a card that is not the visitor's; for theirs «حذف» (`canDelete = isMine &&
 *  !underWay`) or, while the work is under way (`underWay = isMine && isInProgress`), «إلغاء المشروع» (`canCancel`), and
 *  «تعديل» while ownerMayEdit lets it. A cancelled project is closed, not in progress: «حذف» is back. */
export function boardDoors(own: OwnProject | undefined): { canDelete: boolean; canCancel: boolean; mayEdit: boolean } {
  if (!own) return { canDelete: false, canCancel: false, mayEdit: false };
  const underWay = workUnderWay(own.status);
  return { canDelete: !underWay, canCancel: underWay, mayEdit: ownerMayEdit(own.status, own.cancelled) };
}

/** The visitor's own projects, by id, from D9's answer (GET /me/requests): none for a refusal or a shape it is not. */
export function ownProjectsFrom(r: ApiResult<unknown>): Map<string, OwnProject> | null {
  if (!r.ok) return null;
  const items = (r.data as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  const own = new Map<string, OwnProject>();
  for (const row of items as Array<Record<string, unknown> | null>) {
    if (typeof row?.id !== "string" || typeof row.status !== "string") continue;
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

/** A photo of one of the visitor's own projects, as D10 answers it. */
interface MinePhoto {
  uploadId: string | null;
  url: string;
}

/** One of the visitor's own projects, whole, as D10 answers it (GET /me/requests/:id): what D4 takes back. */
export interface MineWhole {
  cityId: number | null;
  districtId: number | null;
  lat: number | null;
  lng: number | null;
  locationUrl: string;
  projectTypeKey: string | null;
  contractScope: string | null;
  budgetMin: number;
  budgetMax: number;
  isUrgent: boolean;
  specs: Record<string, unknown>;
  tradeIds: number[];
  sitePhotos: MinePhoto[];
  inspirationPhotos: MinePhoto[];
}

/** A migrated address held twice is sent once, across both galleries (requestFromMine's `photosOnce`): a photo with an
 *  upload is its own; one with none is kept by its address, the first time it is met. */
function once(photos: readonly MinePhoto[], seen: Set<string>): MinePhoto[] {
  return photos.filter((p) => p.uploadId !== null || (!seen.has(p.url) && Boolean(seen.add(p.url))));
}

/** A photo as an edit sends it back (the app's editPhotosToApi): its upload, or kept by its address. */
const sentBack = (p: MinePhoto) => (p.uploadId ? { uploadId: p.uploadId } : { keep: p.url });

/**
 * D4's body for the description alone (the cubit's `editAskedSeriveDetails` through requestDraftToApi's `edit: true`): the
 * project as D10 read it, every field sent back as it stands, the new description trimmed in place of the old. The place
 * and the trades go back by the ids they were read by, so nothing but the description can change; the maps link through
 * the app's filter, a blank type or scope as none, each gallery capped as the form caps it and each photo by its upload
 * or kept by its address.
 */
export function detailsEditBody(whole: MineWhole, details: string): Record<string, unknown> {
  const seen = new Set<string>();
  const site = once(whole.sitePhotos, seen).slice(0, MAX_REQUEST_IMAGES);
  const references = once(whole.inspirationPhotos, seen).slice(0, MAX_REQUEST_IMAGES);
  return {
    details: details.trim(),
    cityId: whole.cityId,
    districtId: whole.districtId,
    lat: whole.lat,
    lng: whole.lng,
    locationUrl: mapsUrlOrEmpty(whole.locationUrl),
    projectTypeKey: (whole.projectTypeKey ?? "").trim() || null,
    contractScope: (whole.contractScope ?? "").trim() || null,
    budgetMin: whole.budgetMin,
    budgetMax: whole.budgetMax,
    isUrgent: whole.isUrgent,
    specs: { ...whole.specs },
    tradeIds: [...new Set(whole.tradeIds)],
    sitePhotos: site.map(sentBack),
    inspirationPhotos: references.map(sentBack),
  };
}
