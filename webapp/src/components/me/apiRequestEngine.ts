// منصة مقاولون — the new backend's project composer (W-2k), as the app's API build sends a project
// (mobile-app/lib/data/api/requests_writes.dart, photo_uploads.dart): each photo re-encoded at the app's three sizes and
// put straight to the store (U1, the PUTs, U2); the project drafted as requestDraftToApi drafts it and sent to D3,
// born pending. A moderator opens it, and the database announces it then (0264) and tells the applicants of an edit
// (0299), so nothing here rings anyone. A refused project reads as the app's project form reads it: by its reason,
// else its code, in the app's words, else the form's own line; a refused photo as every photo path reads one
// (photoMessage, W-2i).
import type { ApiError } from "@/lib/api/client";
import { lookUpTrades } from "@/lib/api/catalogues";
import { mapsUrlOrEmpty } from "@/lib/api/mapsUrl";
import { SIGN_IN_CONFLICTS, SIGN_IN_MESSAGES, photoMessage } from "@/lib/api/messages";
import { placeIdsFor } from "@/lib/api/placeIds";
import { myRequestWhole, myRequests, patchRequest, postRequest, setRequestStatus, withdrawRequest } from "@/lib/api/requests";
import { EDIT_DETAILS, detailsEditBody, type MineWhole } from "@/lib/models/boardOwn";
import { uploadPhoto } from "@/lib/api/uploads";
import { MAX_REQUEST_IMAGES } from "@/lib/models/askedService";
import { ladderPhoto } from "@/lib/photoLadder";
import { UploadRefused } from "@/lib/uploadRefused";
import { collapse, type RequestEngine, type RequestFields, type RequestKept, type RequestSaveResult } from "./requestEngine";

const MAX_TRADES = 5;

/** The app's project form's line for a refusal its table does not name (request_form_page.dart's _failureText). */
export const SAVE_FAILED = "تعذّر حفظ الطلب، حاول مرة أخرى";
/** The app's lines for a close or reopen, and for a withdrawal, its table does not name (asked_service_status.dart,
 *  my_requests_page.dart). */
export const STATUS_FAILED = "تعذر تحديث حالة الطلب، حاول مرة أخرى";
export const WITHDRAW_FAILED = "تعذر حذف المشروع، حاول مرة أخرى";

/** A refusal in the app's words by its reason, else its code (`lastRequestFailure`), else — a conflict's reason only
 *  the conflict table words, as `request_hired` and `request_cancelled` (0390) — that table's, else the action's own line. */
const appWords = (e: Pick<ApiError, "code" | "reason">, line: string): string => {
  const key = typeof e.reason === "string" ? e.reason : e.code;
  if (Object.hasOwn(SIGN_IN_MESSAGES, key)) return SIGN_IN_MESSAGES[key];
  return e.code === "conflict" && Object.hasOwn(SIGN_IN_CONFLICTS, key) ? SIGN_IN_CONFLICTS[key] : line;
};

/**
 * A refusal as the app's project form reads it (request_form_page.dart's _failureText, over `e.reason ?? e.code`): by
 * the reason it carries, else its code, in kApiMessages' words — the same project posted in the last day, a trade the
 * catalogue does not know — else the form's own line.
 */
export function requestMessage(e: Pick<ApiError, "code" | "reason">): string {
  return appWords(e, SAVE_FAILED);
}

type Drafted = { ok: true; body: Record<string, unknown> } | { ok: false; message: string };

/** A photo as an edit sends it (the app's editPhotosToApi, H4i): its upload, or — with none behind it, as the migration
 *  carried it over — kept by its address. */
const editPhoto = (p: { url: string; uploadId: string | null }) => (p.uploadId ? { uploadId: p.uploadId } : { keep: p.url });

/**
 * The composer's answers as D3's or D4's body (`DRAFT_BODY`), as requestDraftToApi drafts them: the details trimmed, the
 * city by the catalogue's id, the maps link through the app's own filter, the type and the scope by key (none as null),
 * the budget and the urgency as answered, the specs as answered, the trades (at most five, trimmed) by the catalogue's
 * ids. A new project: no district and no pin (the form asks neither), every site photo as the upload behind it — it
 * holds nothing to keep — and each reference photo the same way (what «اطلب هذا» handed over, copied as the customer's at
 * the publish: the app's 3947bb6e). An edit (`kept`, W-2m): the district
 * as it was read (the pin is the form's own, `RequestFields`), and each gallery as one ordered list, each photo by its upload or kept by its address
 * (the app's `edit: true`), the reference photos the form holds. Refused here, before a byte is sent, as the app refuses them: a trade or a city the
 * catalogue does not know (a project with no city is announced to every matching contractor in the Kingdom, so a
 * drifted name is never sent as none), and a new project's photo with no upload behind it — an edit's is the server's
 * to judge, which knows whether the project holds that address.
 */
export async function requestBody(f: RequestFields, kept?: RequestKept): Promise<Drafted> {
  const photos = f.photos.slice(0, MAX_REQUEST_IMAGES);
  const references = (f.inspiration ?? kept?.inspiration ?? []).slice(0, MAX_REQUEST_IMAGES);
  if (!kept && [...photos, ...references].some((p) => !p.uploadId)) return { ok: false, message: requestMessage({ code: "photo_not_uploaded" }) };
  const trades = await lookUpTrades(f.services.slice(0, MAX_TRADES));
  if (!trades) return { ok: false, message: requestMessage({ code: "network" }) };
  if (trades.unknown > 0) return { ok: false, message: requestMessage({ code: "unknown_trade" }) };
  const place = await placeIdsFor(f.city, "");
  if (!place.ok) return { ok: false, message: requestMessage({ code: place.code }) };
  if (place.cityId === null) return { ok: false, message: requestMessage({ code: "unknown_city" }) };
  return {
    ok: true,
    body: {
      details: f.details.trim(),
      cityId: place.cityId,
      districtId: kept?.districtId ?? null,
      // The form's pin: a new one, the one the edit opened on (`kept`), moved, or none.
      lat: f.lat,
      lng: f.lng,
      locationUrl: mapsUrlOrEmpty(f.locationUrl),
      projectTypeKey: f.typeKey.trim() || null,
      contractScope: f.scope.trim() || null,
      budgetMin: Number(f.budgetMin) || 0,
      budgetMax: Number(f.budgetMax) || 0,
      isUrgent: f.isUrgent,
      specs: f.specs,
      tradeIds: trades.ids,
      ...(kept
        ? { sitePhotos: photos.map(editPhoto), inspirationPhotos: references.map(editPhoto) }
        : { siteUploadIds: photos.map((p) => p.uploadId), inspirationUploadIds: references.map((p) => p.uploadId) }),
    },
  };
}

export const apiRequestEngine: RequestEngine = {
  // The customer's list, wired on the new backend in W-2n (until then the hub: the W-2k review's note B).
  landing: "/me/requests",
  async upload(file) {
    const laddered = await ladderPhoto(file);
    if (!laddered.ok) throw new UploadRefused(photoMessage({ code: laddered.code }));
    const up = await uploadPhoto({ contentType: laddered.contentType, full: laddered.full, rungs: laddered.rungs });
    if (!up.ok) throw new UploadRefused(photoMessage(up.error));
    return { url: up.data.url, uploadId: up.data.id };
  },

  // The warning reads the customer's ten newest projects, as Firebase's read its ten newest documents: one open with
  // the same words is asked about. The server refuses the same project posted within a day on its own
  // (`duplicate_request`); this is the warning before that, and a guard that could not run is no reason to refuse.
  async similarOpen(details) {
    const mine = await myRequests(10);
    if (!mine.ok) return false;
    const typed = collapse(details);
    return mine.data.items.some((r) => r.status === "open" && collapse(r.details) === typed);
  },

  async publish(fields): Promise<RequestSaveResult> {
    const drafted = await requestBody(fields);
    if (!drafted.ok) return drafted;
    const sent = await postRequest(drafted.body);
    return sent.ok ? { ok: true } : { ok: false, message: requestMessage(sent.error), refusal: { status: sent.status, error: sent.error } };
  },

  // D4, as the app's API build sends an edit (RequestsWritesApi.updateContent): the project as it now stands, with what
  // the edit carries back unasked. It keeps its status, and the database tells everyone who priced it (0299).
  async save(existing, fields, _owner, kept): Promise<RequestSaveResult> {
    // An edit opened with nothing carried back is no edit this build read: sent, its galleries would replace the
    // project's with nothing (the app says not_found before a byte for a project it has no address for).
    if (!kept) return { ok: false, message: requestMessage({ code: "not_found" }) };
    const drafted = await requestBody(fields, kept);
    if (!drafted.ok) return drafted;
    const sent = await patchRequest(existing.date, drafted.body);
    return sent.ok ? { ok: true } : { ok: false, message: requestMessage(sent.error), refusal: { status: sent.status, error: sent.error } };
  },

  // D5 and D7, as the app's API build sends them (RequestsWritesApi.setOpen and .withdraw); the database tells the
  // applicants of a close, a reopen and a withdrawal itself (0264, 0300).
  async setOpen(project, open): Promise<RequestSaveResult> {
    const sent = await setRequestStatus(project.id, open);
    return sent.ok ? { ok: true } : { ok: false, message: appWords(sent.error, STATUS_FAILED) };
  },

  async withdraw(project): Promise<RequestSaveResult> {
    const sent = await withdrawRequest(project.id);
    return sent.ok ? { ok: true } : { ok: false, message: appWords(sent.error, WITHDRAW_FAILED) };
  },
};

/**
 * The board's «تعديل»: the description alone, as the app's API build sends it (the cubit's `editAskedSeriveDetails`): the
 * project read whole as its owner (D10), the description changed and nothing else (`detailsEditBody`), and the whole sent
 * back through D4, which tells everyone who priced it (0299). A refusal in the app's words by its reason, else its code,
 * else «تعذر تعديل الطلب، حاول مرة أخرى»; `hired` when D4 said `edit_hired` (E-a), for the board to read itself again.
 */
export async function editDetails(id: string, details: string): Promise<{ ok: true } | { ok: false; message: string; hired: boolean }> {
  const read = await myRequestWhole<MineWhole>(id);
  if (!read.ok) return { ok: false, message: appWords(read.error, EDIT_DETAILS.failed), hired: false };
  const sent = await patchRequest(id, detailsEditBody(read.data, details));
  if (sent.ok) return { ok: true };
  return { ok: false, message: appWords(sent.error, EDIT_DETAILS.failed), hired: sent.error.reason === "edit_hired" };
}
