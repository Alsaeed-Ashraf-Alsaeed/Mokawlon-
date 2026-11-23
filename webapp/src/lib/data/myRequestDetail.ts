// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { askedServiceFromJson, awaitingReview, type AskedServiceModel } from "@/lib/models/askedService";
import { projectCardPlace, projectCardTitle, projectPriceSentence } from "@/lib/models/requestCard";
import type { RequestKept } from "@/components/me/requestEngine";
import type { RequestRow } from "./me";
import type { MyRequest } from "../../../../backend/core/src/request-write.ts";
import { photosOnce } from "./myPropertyDetail";

/** One of the visitor's own projects as the composer's edit takes it on the new backend (W-2m). */
export interface MyRequestForEdit {
  /** The site's model of it: `date` is the project's id, the address its edit is sent to. */
  request: AskedServiceModel;
  /** The upload behind each site photo, by its address: a photo kept travels as its upload. */
  uploads: Record<string, string>;
  /** The maps link as stored. The model holds only what its render will show (`safeMapsUrl`), and the form saves what
   *  it was opened with: from the model, an Apple Maps or an http link the app's filter keeps would be saved as none. */
  link: string;
  /** What the edit sends back unasked: D4 replaces the row. */
  kept: RequestKept;
  /** A report's takedown hid it and it still stands (0384, 0511): its edit is the same «عدّل وأعد الإرسال», on the takedown's own reason. A prop of
   *  the form, not a field of the model: the model is held to the requests table field for field (backend/db 0040_requests). */
  takenDown: boolean;
}

/**
 * One of the visitor's own projects, whole (core's myRequestById, D10 — the API's GET /me/requests/:id), as the app's
 * API build reads it for its edit form (requests_owner.dart's requestJsonFromMine): the city by the catalogue's name,
 * the trades by its labels (an id it does not know dropped), the status as it is, each gallery by address with a
 * migrated address held twice drawn once — across both galleries, the site's copy kept, as the server counts a repeat
 * — and the customer the visitor, whose number keys the draft. The district and the pin, which the form never asks,
 * and the inspiration photos, which it never shows, are carried back as they were read, so a save cannot wipe them.
 */
export function requestFromMine(
  m: MyRequest, city: string | null, labels: ReadonlyMap<number, string>, phone: string,
): MyRequestForEdit {
  const seen = new Set<string>();
  const site = photosOnce(m.sitePhotos, seen);
  const inspiration = photosOnce(m.inspirationPhotos, seen);
  const services = [...new Set(m.tradeIds.flatMap((id) => labels.get(id) ?? []))];
  const request = askedServiceFromJson({
    customerName: "", customerImageUrl: "", serviceDetails: m.details, location: city ?? "",
    isOpen: m.status === "open", status: m.status, completedAt: m.completedAt ?? "", reviewNote: m.reviewNote,
    applicationsCount: m.applicationsCount, views: m.views, services, budgetMin: m.budgetMin, budgetMax: m.budgetMax,
    images: site.map((p) => p.url), inspirationImages: inspiration.map((p) => p.url), isUrgent: m.isUrgent,
    locationUrl: m.locationUrl, lat: m.lat, lng: m.lng, projectType: m.projectTypeKey ?? "",
    contractScope: m.contractScope ?? "", specs: m.specs,
  }, { id: m.id, customerPhone: phone });
  return {
    request,
    uploads: Object.fromEntries(site.flatMap((p) => (p.uploadId ? [[p.url, p.uploadId]] : []))),
    link: m.locationUrl,
    kept: { districtId: m.districtId, lat: m.lat, lng: m.lng, inspiration },
    takenDown: m.takenDown,
  };
}

/**
 * One of the visitor's own projects as «طلباتي» lists it (W-2n): core's myRequests row (D9 — the API's GET
 * /me/requests: every state, the ones no board shows included) read as the app's API build reads its list
 * (requestJsonFromMine), into the list's row — the city and the trades by name, the status as it is, and D8's view
 * count, which D9 serves its owner (VIEW-COUNTS). No readiness: the app's «مشاريعي» draws none, and the owner took
 * readiness off the publisher's own views (16 Nov), so nothing on the list reads one.
 */
export function requestRowFromMine(
  m: MyRequest, city: string | null, labels: ReadonlyMap<number, string>, phone: string, district: string | null = null,
): RequestRow {
  const { request } = requestFromMine(m, city, labels, phone);
  return {
    id: m.id, serviceDetails: m.details, location: city ?? "", date: m.postedAt, isOpen: m.status === "open",
    status: m.status, applicationsCount: m.applicationsCount, views: m.views, services: request.services,
    isUrgent: m.isUrgent, reviewNote: m.reviewNote,
    // The public page's own address, the slug (the API's canonicalPath, as /me/properties and /me/goods link theirs):
    // by the id the page answers a redirect, and a prefetched redirect looped (the W-2n review's F1). None where the
    // public page shows none (its N1): awaiting review, turned down, or hidden by a report's takedown (0384: its page is gone).
    publicPath: awaitingReview(request.status) || m.takenDown ? null : `/requests/${encodeURIComponent(m.slug)}`,
    takenDown: m.takenDown,
    cancelled: m.cancelledAt !== null,
    // «مشاريعي»'s card (design D): the board card's own rules over the owner's row; the photo the first SITE photo,
    // as the app's `_photo` takes it, never an inspiration picture.
    card: {
      title: projectCardTitle(m.projectTypeKey, request.services),
      price: projectPriceSentence(m.budgetMin, m.budgetMax),
      placeLine: projectCardPlace(m.contractScope, city ?? "مدينة غير محددة", district),
      photo: m.sitePhotos[0]?.url ?? null,
    },
  };
}
