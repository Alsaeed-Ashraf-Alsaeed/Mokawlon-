// منصة مقاولون — what the project composer (/me/requests/new and its edit) asks of the sign-in the build runs (W-2k): to
// send a photo, to say whether a like project is already open, to publish a new project, and to save an edit. Firebase's
// engine writes the document as the form did; the new backend's asks the API. Chosen by requestChoice.ts.
import type { SpecValue } from "@/components/catalogue/SpecInput";
import type { AskedServiceModel } from "@/lib/models/askedService";
import type { RequestRefusal } from "@/lib/models/requestDraftRules";

/** The composer's answers as the form holds them, the specs already stripped of empty answers. */
export interface RequestFields {
  typeKey: string;
  scope: string;
  specs: Record<string, unknown>;
  city: string;
  locationUrl: string;
  /** The pin on the map (the app's `PropertyLocationPicker` on its project form), or none. */
  lat: number | null;
  lng: number | null;
  budgetMin: string;
  budgetMax: string;
  services: string[];
  isUrgent: boolean;
  details: string;
  /** In the form's order: each site photo's address, beside the upload behind it on the new backend (null in Firebase's). */
  photos: { url: string; uploadId: string | null }[];
  /** The reference photos the form holds, as `photos` (the app's inspiration gallery): what an idea or a book handed
   *  over, or an edit's as read. None given, an edit sends back what it read (`RequestKept`) and a create sends none. */
  inspiration?: { url: string; uploadId: string | null }[];
}

/** Firebase's snapshot of the customer, written into the project. The new backend knows the customer by the sign-in. */
export interface RequestOwner {
  phone: string;
  name: string;
  imageUrl: string;
}

/** What an edit on the new backend sends back unasked (W-2m): D4 replaces the row, so the district the form never asks,
 *  and the inspiration photos it never shows (each with the upload behind it), go back as they were read. The pin is
 *  the form's own now (the parity sweep of 9 Nov): it opens on the one read here, and the form sends what it holds. */
export interface RequestKept {
  districtId: number | null;
  lat: number | null;
  lng: number | null;
  inspiration: { url: string; uploadId: string | null }[];
}

/** A refused save: the line the form says when the refusal names no field, and — from the new backend — the refusal
 *  itself, which names the fields it is about (problemsFromApi, the app's 0e727bc7). An edit that landed carries the NEW project's
 *  id (0511: «عدّل وأعد الإرسال» makes a new project and deletes the old one): the page opens THAT id. */
export type RequestSaveResult =
  /** `recovered`: the save's answer never came and the replacement was READ to have gone through (APP-FAIL-TIMEOUT, 0511), so the
   *  page opens the new project and says «تم الإرسال», not the save's own line. */
  | { ok: true; id?: string; recovered?: boolean }
  /** `reread`: the refusal was a 409 — the project is not what the page held (put back, hired, already replaced) — so the page reads
   *  it again, once; never for a 429, which is a wait, not a change. */
  | { ok: false; message: string; refusal?: RequestRefusal; reread?: boolean };

/** A project a close, a reopen or a delete is asked of. */
export interface ProjectRef {
  phone: string;
  id: string;
  /** A report's takedown hid it and it still stands (0384): READ-ONLY. */
  takenDown?: boolean;
}

export interface RequestEngine {
  /** Where the form opens once a project is saved: the customer's list, where this build has one. */
  readonly landing: string;
  /** One photo sent: its address, and the upload behind it on the new backend. Throws when it does not go up. */
  upload(file: File): Promise<{ url: string; uploadId: string | null }>;
  /** Whether an open project of the customer's has these details: a warning before a new one, never a block. */
  similarOpen(details: string, owner: RequestOwner | null): Promise<boolean>;
  /** A new project, born pending. */
  publish(fields: RequestFields, owner: RequestOwner | null): Promise<RequestSaveResult>;
  /** The customer's edit of a project a moderator refused or took down (0511): a NEW pending project in its place, whose id it
   *  answers; on the new backend with what it carries back unasked. */
  save(existing: AskedServiceModel, fields: RequestFields, owner: RequestOwner | null, kept?: RequestKept): Promise<RequestSaveResult>;
  /** An open project closed, or a closed one reopened (W-2n). `id` is the project's own: Firebase's stamp under the
   *  customer's number, the new backend's id. `takenDown`: a report's takedown hid it (0384): READ-ONLY, so nothing is sent for it
   *  (0511: its one action is «عدّل وأعد الإرسال»). */
  setOpen(project: ProjectRef, open: boolean): Promise<RequestSaveResult>;
  /** The project taken down for good (W-2n); nothing is sent for one a report's takedown hid. */
  withdraw(project: ProjectRef): Promise<RequestSaveResult>;
}

/** The same words, however they were spaced: what «the same details» means here. */
export const collapse = (t: string) => t.replace(/\s+/g, " ").trim();

export type { SpecValue };
