// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { askedServiceFromJson, type AskedServiceModel } from "@/lib/models/askedService";
import type { RequestKept } from "@/components/me/requestEngine";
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
    applicationsCount: m.applicationsCount, views: 0, services, budgetMin: m.budgetMin, budgetMax: m.budgetMax,
    images: site.map((p) => p.url), inspirationImages: inspiration.map((p) => p.url), isUrgent: m.isUrgent,
    locationUrl: m.locationUrl, projectType: m.projectTypeKey ?? "", contractScope: m.contractScope ?? "",
    specs: m.specs,
  }, { id: m.id, customerPhone: phone });
  return {
    request,
    uploads: Object.fromEntries(site.flatMap((p) => (p.uploadId ? [[p.url, p.uploadId]] : []))),
    link: m.locationUrl,
    kept: { districtId: m.districtId, lat: m.lat, lng: m.lng, inspiration },
  };
}
