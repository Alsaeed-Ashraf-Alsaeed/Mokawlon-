// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property form's draft, as property_form_page.dart keeps it (`_draftJson`, `_saveDraft`, `_restoreDraft`, 83ddc56a):
// a NEW advertisement only (an edit keeps none), under `propertyDraft|<account>`, saved a moment after each change and on
// each step, kept 7 days, gone once sent. «مفوّض» is not offered on a new ad (0484), so a draft holding it comes back as
// the owner. A valid «تحقق الآن» rides along (A9) and comes back as ✓ only for the very number, type and city it was
// made for, and under the server's 24 hours; anything else is asked again, and the server still decides at the send.
//
// The site keys the draft by the account (the phone on a Firebase build, as the app does; the account's id on the new
// backend, whose form is handed no number). Every storage access is wrapped: a private window or blocked site data
// throws, and a draft that cannot be kept is no reason for a form to fail.
import { MAX_PROPERTY_IMAGES, typeSpec, OFFER_TYPES } from "@/lib/generated/propertySchema";
import { isPlace } from "@/lib/cities";
import { AD_CHECK_KEPT_FOR_MS, adCheckKey } from "@/lib/rega";
import type { AdvertiserRole } from "@/lib/models/property";
import type { SpecValue } from "@/components/catalogue/SpecInput";

/** kDraftSaveAfter: the draft is written this long after the last change. */
export const DRAFT_SAVE_AFTER_MS = 600;
/** `Duration(days: 7)`: an older draft is dropped when the form opens. */
export const DRAFT_KEPT_FOR_MS = 7 * 24 * 60 * 60 * 1000;

export const draftStorageKey = (account: string) => `propertyDraft|${account}`;

/** A valid «تحقق الآن» and what it was for (the form's AdCheck). */
export interface DraftCheck { checkId: string; expiresOn: string | null; key: string; at: number }

/** One photo: its address, and the upload behind it when it has one (PickedPhoto.toDraft). */
export type DraftPhoto = string | { url: string; uploadId: string };

/** What the form holds, as a draft keeps it. */
export interface DraftFields {
  typeKey: string;
  offer: string;
  title: string;
  description: string;
  city: string;
  district: string;
  lat: number | null;
  lng: number | null;
  locationUrl: string;
  specs: Record<string, SpecValue>;
  price: string;
  area: string;
  negotiable: boolean;
  photos: { url: string; uploadId: string | null }[];
  role: AdvertiserRole;
  adLicense: string;
  falLicense: string;
  extraLicense: string;
  rightsNotes: string;
  hasDisputes: boolean;
}

/** What comes back: the fields, and the kept check when it still fits. */
export interface Restored extends DraftFields { group: string | null; adCheck: DraftCheck | null }

/**
 * `_draftJson`, or null for a form not worth keeping (no type, no title, no photo). The check rides along only while it
 * fits the number, type and city typed now (`_adCheckFits`).
 */
export function draftOf(f: DraftFields, check: DraftCheck | null, now: number): Record<string, unknown> | null {
  if (!f.typeKey && !f.title.trim() && f.photos.length === 0) return null;
  const fits = check !== null && check.key === adCheckKey(f.adLicense, f.typeKey, f.city);
  return {
    savedAt: new Date(now).toISOString(),
    typeKey: f.typeKey || null,
    offer: f.offer || null,
    title: f.title,
    description: f.description,
    city: f.city,
    district: f.district,
    lat: f.lat,
    lng: f.lng,
    locationUrl: f.locationUrl,
    specs: f.specs,
    price: f.price,
    area: f.area,
    negotiable: f.negotiable,
    images: f.photos.map((p): DraftPhoto => (p.uploadId ? { url: p.url, uploadId: p.uploadId } : p.url)),
    role: f.role,
    adLicense: f.adLicense,
    falLicense: f.falLicense,
    extraLicense: f.extraLicense,
    rightsNotes: f.rightsNotes,
    hasDisputes: f.hasDisputes,
    ...(fits ? { adCheck: { checkId: check.checkId, expiresOn: check.expiresOn, key: check.key, at: new Date(check.at).toISOString() } } : {}),
  };
}

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** PickedPhoto.fromDraft: either shape; anything else is no photo. */
function photoOf(raw: unknown): { url: string; uploadId: string | null } | null {
  if (typeof raw === "string") return raw.trim() ? { url: raw, uploadId: null } : null;
  if (raw && typeof raw === "object") {
    const { url, uploadId } = raw as Record<string, unknown>;
    if (typeof url === "string" && url.trim()) {
      return { url, uploadId: typeof uploadId === "string" && uploadId !== "" ? uploadId : null };
    }
  }
  return null;
}

const ROLES: readonly AdvertiserRole[] = ["owner", "broker", "agent"];

/**
 * `_restoreDraft` over what the store held: null for nothing, a broken one or one older than 7 days (`stale`: the caller
 * removes it). A type the catalogue does not hold, or a city that is not a place, is left unpicked.
 */
export function restoreDraft(raw: string | null, now: number): Restored | "stale" | null {
  if (raw === null) return null;
  let d: Record<string, unknown>;
  try {
    const decoded: unknown = JSON.parse(raw);
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) return null;
    d = decoded as Record<string, unknown>;
  } catch {
    return null;
  }
  const savedAt = Date.parse(str(d.savedAt));
  if (Number.isNaN(savedAt) || now - savedAt > DRAFT_KEPT_FOR_MS) return "stale";

  const spec = typeSpec(str(d.typeKey));
  const offer = str(d.offer);
  const city = str(d.city);
  const named = str(d.role);
  // A draft is a NEW advertisement's, and «مفوّض» is not offered on one (0484): it comes back as the owner.
  const role: AdvertiserRole = named === "agent" || !ROLES.includes(named as AdvertiserRole) ? "owner" : (named as AdvertiserRole);
  const fields: Restored = {
    typeKey: spec ? spec.key : "",
    group: spec ? spec.group : null,
    offer: OFFER_TYPES.some((o) => o.key === offer) ? offer : "",
    title: str(d.title),
    description: str(d.description),
    city: isPlace(city) ? city : "",
    district: str(d.district),
    lat: num(d.lat),
    lng: num(d.lng),
    locationUrl: str(d.locationUrl),
    specs: d.specs && typeof d.specs === "object" && !Array.isArray(d.specs) ? (d.specs as Record<string, SpecValue>) : {},
    price: str(d.price),
    area: str(d.area),
    negotiable: d.negotiable === true,
    photos: Array.isArray(d.images)
      ? d.images.map(photoOf).filter((p): p is { url: string; uploadId: string | null } => p !== null).slice(0, MAX_PROPERTY_IMAGES)
      : [],
    role,
    // No 'contact': the form asks no number now.
    adLicense: str(d.adLicense),
    falLicense: str(d.falLicense),
    extraLicense: str(d.extraLicense),
    rightsNotes: str(d.rightsNotes),
    hasDisputes: d.hasDisputes === true,
    adCheck: null,
  };
  // A9: the kept check, while it is for this very number, type and city and younger than the server's window.
  const kept = d.adCheck;
  if (kept && typeof kept === "object") {
    const { checkId, key, expiresOn, at } = kept as Record<string, unknown>;
    const when = Date.parse(str(at));
    if (typeof checkId === "string" && checkId !== "" && key === adCheckKey(fields.adLicense, fields.typeKey, fields.city)
      && !Number.isNaN(when) && now - when < AD_CHECK_KEPT_FOR_MS) {
      fields.adCheck = { checkId, expiresOn: typeof expiresOn === "string" ? expiresOn : null, key, at: when };
    }
  }
  return fields;
}

/** The store, or null where it cannot be reached (a private window, blocked site data, no window at all). */
function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readDraft(account: string, now: number): Restored | null {
  try {
    const s = store();
    if (!s) return null;
    const found = restoreDraft(s.getItem(draftStorageKey(account)), now);
    if (found === "stale") {
      s.removeItem(draftStorageKey(account));
      return null;
    }
    return found;
  } catch {
    return null;
  }
}

export function writeDraft(account: string, draft: Record<string, unknown> | null): void {
  if (!draft) return;
  try {
    store()?.setItem(draftStorageKey(account), JSON.stringify(draft));
  } catch {
    // Full, or blocked: the form goes on without its draft.
  }
}

export function clearDraft(account: string): void {
  try {
    store()?.removeItem(draftStorageKey(account));
  } catch {
    // Nothing to do.
  }
}
