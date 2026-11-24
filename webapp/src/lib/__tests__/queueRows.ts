// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The four moderator queues' rows as core's history reads give them, whole (round 18, batch T): what the tiles, the person line and the
// advert's view are drawn from. Each takes the fields a test changes. The phone-shaped values are ones `known-numbers.txt` declares.
import type { QueuedProperty } from "../../../../backend/core/src/property-write.ts";
import type { QueuedListing } from "../../../../backend/core/src/listing-write.ts";
import type { QueuedAd } from "../../../../backend/core/src/ad-write.ts";
import type { QueuedRequest } from "../../../../backend/core/src/request-admin.ts";
import type { RowNames } from "@/lib/models/queueTile";

export const PID = "01890a5d-ac96-774b-bcce-b302099d0011";
export const LID = "01890a5d-ac96-774b-bcce-b302099d0031";
export const AID = "01890a5d-ac96-774b-bcce-b302099d0041";
export const RID = "01890a5d-ac96-774b-bcce-b302099d0021";
/** The account behind each row: the id the person line's tap opens the profile through. */
export const WHO = "01890a5d-ac96-774b-bcce-b302099d00a1";

export const NAMES: RowNames = { city: "الرياض", district: "النرجس", trades: ["سباكة", "بلاط"] };

export const queuedProperty = (over: Partial<QueuedProperty> = {}): QueuedProperty => ({
  id: PID, slug: "villa-narjis", title: "فيلا واسعة في حي النرجس",
  description: "أربع غرف ومجلس", propertyType: "villa", offerType: "sale", offerGroup: "sale", price: 1800000, area: 400,
  rooms: 5, bedrooms: null, bathrooms: 4, floors: 2, status: "approved", dealStatus: "available", reviewNote: "", cityId: 3, districtId: 7,
  lat: 24.8075, lng: 46.6355, contactPhone: "+966552170093", hasDisputes: true, rightsNotes: "نزاع على حد الأرض مع الجار",
  adLicenseNumber: "7000012345", adLicenseExpiry: "2027-06-30", licenceLapsed: false,
  checks: { adLicenceChecked: true, falVerified: false, nafathVerified: true, falHidden: false }, advertiserRole: "broker",
  falLicenseNumber: "1100012345", photos: ["https://files.mokawlon.com/public/p1.webp", "https://files.mokawlon.com/public/p2.webp"],
  ownerId: WHO, ownerName: "مكتب النرجس العقاري", ownerImageUrl: "https://files.mokawlon.com/public/owner.webp",
  postedAt: "2026-10-27T00:00:00.000Z", updatedAt: "2026-10-28T00:00:00.000Z",
  ...over,
});

export const queuedListing = (over: Partial<QueuedListing> = {}): QueuedListing => ({
  id: LID, slug: "cement-50", title: "أسمنت بورتلاندي", description: "تسليم فوري", categoryKey: "cement", offerType: "sale", price: 22.5,
  priceText: "", priceUnit: "perUnit", quantity: 50, unitKey: "كيس", unitRaw: null, condition: "isNew", status: "approved",
  dealStatus: "available", reviewNote: "", cityId: 3, photos: ["https://files.mokawlon.com/public/a.webp", "https://files.mokawlon.com/public/b.webp"],
  sellerId: WHO, sellerName: "مؤسسة البناء", sellerImageUrl: null, postedAt: "2026-10-27T00:00:00.000Z", updatedAt: "2026-10-28T00:00:00.000Z",
  ...over,
});

export const queuedAd = (over: Partial<QueuedAd> = {}): QueuedAd => ({
  id: AID, slug: "ad-1", title: "خصم على الدهانات", details: "خصم ٢٠٪ على الدهانات الداخلية", kind: "offering", priceText: "ابتداءً من 500", price: null,
  status: "approved", reviewNote: "", isActive: true, ownerVisible: true, cityId: 3, tradeIds: [4, 9],
  photos: [{ uploadId: "u-1", url: "https://files.mokawlon.com/public/ad.webp" }], views: 0, postedAt: "2026-10-27T00:00:00.000Z", expiresAt: null,
  contactPhone: "+966552170093", takenDown: false, publisherId: WHO, publisherName: "مؤسسة الدهانات", publisherImageUrl: "https://files.mokawlon.com/public/pub.webp",
  updatedAt: "2026-10-28T00:00:00.000Z",
  ...over,
});

export const queuedRequest = (over: Partial<QueuedRequest> = {}): QueuedRequest => ({
  id: RID, slug: "tarmeem-1", details: "ترميم مطبخ كامل مع تمديدات\nوبلاط جديد", status: "open", reviewNote: "", cityId: 3, districtId: 7,
  projectTypeKey: "renovation", contractScope: "labourAndMaterials", budgetMin: 15000, budgetMax: 40000, isUrgent: true, tradeIds: [4, 9],
  sitePhotos: ["https://files.mokawlon.com/public/s1.webp"], inspirationPhotos: ["https://files.mokawlon.com/public/i1.webp"],
  customerId: WHO, customerName: "أبو فهد", customerImageUrl: null,
  postedAt: "2026-10-26T22:30:00.000Z", updatedAt: "2026-10-28T00:00:00.000Z", previous: null,
  ...over,
});
