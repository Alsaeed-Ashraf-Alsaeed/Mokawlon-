// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Publishing — or re-publishing — one property listing, mirroring the app's
 * five-step `PropertyFormPage` as five sections of one scrolling form (the
 * web has room; the phone had a keyboard war). Same questions, same order,
 * same Arabic, same ceilings (`PROPERTY_LIMITS` — KEEP IN SYNC with the
 * Dart `_Limits` and `firestore.rules`), and the same one-message
 * validation: the first thing wrong, at the top, in red.
 *
 * What a save writes is the build's engine's (`./propertyChoice`, W-2i):
 * Firebase's document with the CLIENT SDK — the rules are the boundary,
 * exactly as the app's write is governed — at status 'pending' with the review
 * machinery absent; or the new backend's G7, as the app's API build sends it.
 * Editing an existing listing resubmits through review; renewing one whose
 * licence lapsed starts the licence fields empty, because a REGA licence is
 * per-advertisement.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  offerInfo,
  typeSpec,
  MAX_PROPERTY_IMAGES,
  MIN_PROPERTY_IMAGES,
  OFFER_TYPES,
  PROPERTY_GROUPS,
  PROPERTY_TYPES,
} from "@/lib/generated/propertySchema";
import {
  ADVERTISER_ROLE_LABEL,
  isLicenceExpired,
  licenceDayBounds,
  licenceInputDay,
  PROPERTY_LIMITS,
  propertyTextRefusal,
  type AdvertiserRole,
  type CheckedProperty,
} from "@/lib/models/property";
import {
  isDistrictOf,
  isPlace,
} from "@/lib/cities";
import { PLACE_FIELD_WORDS } from "@/lib/models/locationPickerWords";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { ImagePicker } from "@/components/ImagePicker";
import { UploadWaitLine } from "@/components/UploadWaitLine";
import { UPLOAD_WAIT, useUploadWait } from "@/lib/uploadWait";
import { keepDigits } from "@/lib/digits";
import { LocationPicker } from "@/components/map/LocationPicker";
import { placeFilledBy } from "@/lib/mapbox/placeGeo";
import { insideKingdom, mapsConfigured } from "@/lib/maps";
import type { SpecValue } from "@/components/catalogue/SpecInput";
import { validatePropertySpecs } from "@/lib/models/propertySpecs";
import { areaProblem, areaQuestion, areaToSend, askedAnswers, askedFields, askedRule } from "@/lib/models/propertyAsked";
import { extraLicenceHint, FORM_HINTS, offerLine, priceHint, specHint, typeDescription } from "@/lib/models/propertyHints";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { placeIdsFor } from "@/lib/api/placeIds";
import {
  adCheckKey, adLicenceAnswerText, adOkText, checkAdLicence, regaFailureText, REGA_WORDS, type FalView,
} from "@/lib/rega";
import { loadPropertyEngine } from "./propertyChoice";
import { MAX_PENDING_PROPERTIES, TOO_MANY_PENDING_PROPERTIES } from "./propertyCap";
import type { PropertyFields, PropertyOwner } from "./propertyEngine";
import { FalCheckCard } from "./FalCheckCard";
import { RegaCheckRow } from "./RegaCheckRow";
import { clearDraft, DRAFT_SAVE_AFTER_MS, draftOf, readDraft, writeDraft, type DraftFields } from "./propertyDraft";
import { LAST_STEP, StepNav, StepPanel, StepProgress } from "./PropertySteps";
import { PropertyPreview } from "./PropertyPreview";
import { ChosenLine, FieldHeading, SpecQuestion } from "./FieldHints";
import { previewCardOf } from "./previewCard";
import { NafathSheet } from "@/components/me/nafath/NafathSheet";
import { ShownAgain } from "./ShownAgain";
import { currentAttempt, NAFATH_SHEET_WORDS } from "@/lib/nafathMfa";
import type { NafathGate } from "@/lib/nafath";

/** A valid «تحقق الآن», with what it was for (`adCheckKey`) and when (the draft keeps it 24 h: AD_CHECK_KEPT_FOR_MS). */
export interface AdCheck { checkId: string; expiresOn: string | null; key: string; at: number }

/**
 * 0484 (the owner, 18 Nov 2026), on a build for the new backend, as property_form_page.dart decides it: the ad licence is
 * checked at REGA for the number, type and city the ad is sent with; the edited ad's own check stands while those are
 * its own and its licence is live; a broker's FAL is asked once per account, when an ad BECOMES a broker's (a new one, or
 * an owner's turned broker's), never on a «مطلوب»; «مفوّض عن المالك» is offered only on an ad that already has it.
 */
export function licenceState(a: {
  existing?: Pick<CheckedProperty, "adLicenceChecked" | "adLicenseNumber" | "propertyType" | "city" | "advertiserRole"
    | "offerGroup" | "adLicenseExpiry">;
  number: string; typeKey: string; city: string; role: AdvertiserRole; isWanted: boolean;
  check: AdCheck | null; fal: FalView | null; now?: number;
}) {
  const key = adCheckKey(a.number, a.typeKey, a.city);
  const e = a.existing;
  const stands = Boolean(e && e.adLicenceChecked && !isLicenceExpired(e as CheckedProperty, a.now)
    && e.adLicenseNumber.trim() === a.number.trim() && e.propertyType === a.typeKey && e.city.trim() === a.city.trim());
  const fits = a.check !== null && a.check.key === key;
  const roles: AdvertiserRole[] = ["owner", "broker", ...(e?.advertiserRole === "agent" ? ["agent" as const] : [])];
  return {
    key, stands, fits, adOk: stands || fits, roles,
    falNeeded: !a.isWanted && a.role === "broker" && e?.advertiserRole !== "broker",
    falOk: a.fal?.current === true,
    /** What the send names: null when the edited ad's own check stands, or for none that fits. */
    checkId: a.isWanted || stands || !fits ? null : (a.check as AdCheck).checkId,
  };
}

/** For `useSyncExternalStore` over a value that only changes with the day: nothing to subscribe to. */
const noSubscription = () => () => {};


export function PropertyForm({
  phone,
  owner,
  existing,
  existingUploads,
  pendingCount = 0,
  draftKey,
  nafathVerified = false,
  nafathGate,
}: {
  /**
   * The advertiser's own number. In a Firebase build, the contact field's placeholder, which an empty field stands for
   * there (the app's Firebase pages dial it); a build for the new backend shows none, since an advert without a number
   * has no call or WhatsApp button (W-5d) and only «مراسلة» (W-14c).
   */
  phone: string;
  /** Firebase's snapshot of the advertiser, written into the ad; none on the new backend, which knows them. */
  owner: PropertyOwner | null;
  /** The ad an edit opens with, and what the publisher checks say of it (0484): its own licence check stands while it fits. */
  existing?: CheckedProperty;
  /**
   * On the new backend, the upload behind each of the edited ad's photos, by its address: an edit sends each photo
   * by its upload, or keeps one the migration carried over by its address alone (W-2j). None in Firebase's.
   */
  existingUploads?: Readonly<Record<string, string>>;
  /** The visitor's ads waiting for review, read with the page (a new ad, on the new backend): the cap is said first. */
  pendingCount?: number;
  /**
   * Whose draft this form keeps (`propertyDraft|<draftKey>`): the phone on a Firebase build, as the app keys it; the
   * account's id on the new backend, whose form is handed no number. None: no draft. An edit keeps none either way.
   */
  draftKey?: string;
  /** The new backend's: whether the account is verified through Nafath, and the server's gate (ff096127's last step). */
  nafathVerified?: boolean;
  nafathGate?: NafathGate;
}) {
  const router = useRouter();
  // The checks at الهيئة العامة للعقار are the new backend's (0484): a Firebase build keeps its date and its FAL field.
  const api = builtSignIn === "api";
  const freshLicence = existing ? isLicenceExpired(existing) : false;

  const [group, setGroup] = useState(
    existing ? typeSpec(existing.propertyType)?.group ?? "residential" : "residential",
  );
  const [typeKey, setTypeKey] = useState(existing?.propertyType ?? "");
  const [offer, setOffer] = useState(existing?.offerType ?? "");
  const [city, setCity] = useState(existing?.city ?? "");
  const [district, setDistrict] = useState(existing?.district ?? "");
  const [locationUrl, setLocationUrl] = useState(existing?.locationUrl ?? "");
  const [lat, setLat] = useState<number | null>(existing?.lat ?? null);
  const [lng, setLng] = useState<number | null>(existing?.lng ?? null);
  const [specs, setSpecs] = useState<Record<string, SpecValue>>(
    () => (existing?.specs as Record<string, SpecValue>) ?? {},
  );
  const [price, setPrice] = useState(
    existing && existing.price > 0 ? String(Math.trunc(existing.price)) : "",
  );
  const [negotiable, setNegotiable] = useState(existing?.priceNegotiable ?? false);
  const [area, setArea] = useState(
    existing && existing.area > 0 ? String(Math.trunc(existing.area)) : "",
  );
  const [images, setImages] = useState<string[]>(existing?.images ?? []);
  // The upload behind each photo sent since the form opened, by its address: the new backend takes the upload, never
  // an address from a client (0235). Firebase's photos have none.
  const uploads = useRef(new Map<string, string>(Object.entries(existingUploads ?? {})));
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [role, setRole] = useState<AdvertiserRole>(existing?.advertiserRole ?? "owner");
  const [contactPhone, setContactPhone] = useState(existing?.contactPhone ?? "");
  const [adLicense, setAdLicense] = useState(
    freshLicence ? "" : existing?.adLicenseNumber ?? "",
  );
  const [adLicenseExpiry, setAdLicenseExpiry] = useState(() => {
    if (freshLicence || !existing?.adLicenseExpiry) return "";
    return licenceInputDay(existing.adLicenseExpiry);
  });
  const [falLicense, setFalLicense] = useState(existing?.falLicenseNumber ?? "");
  const [extraLicense, setExtraLicense] = useState(existing?.extraLicenseNumber ?? "");
  const [hasDisputes, setHasDisputes] = useState(existing?.hasDisputes ?? false);
  const [rightsNotes, setRightsNotes] = useState(existing?.rightsNotes ?? "");
  // The picker's bounds are the visitor's own days, so the server renders none and the client draws them once
  // hydrated: a server's clock in another zone would otherwise put a different day in the HTML than the client's.
  const licenceMin = useSyncExternalStore(noSubscription, () => licenceDayBounds().min, () => undefined);
  const licenceMax = useSyncExternalStore(noSubscription, () => licenceDayBounds().max, () => undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // «تحقق الآن» (0484): the check that came back valid, what REGA said otherwise, and the account's FAL as its card read it.
  const [adCheck, setAdCheck] = useState<AdCheck | null>(null);
  const [adAnswer, setAdAnswer] = useState<string | null>(null);
  const [adChecking, setAdChecking] = useState(false);
  const [fal, setFal] = useState<FalView | null>(null);
  // Nafath at the last step (ff096127; the owner, 18 Nov 2026: «at the last step ask them to verify through nafath to
  // continue»), on the new backend: for a new ad while the server offers Nafath in the app (`_nafathOffered`: only
  // `not_configured` says it is off) or its gate asks it, and for an EDIT too while the gate asks it (c4013f8db, 0498: an
  // edit sends the ad back to review, and the server refuses it as it refuses a new one; `_nafathBlocks`). Verified by the
  // account's flag or by the sheet just now. The send opens the sheet first, and asks a new ad's cap again after it.
  const nafathAsked = api && !existing;
  const [nafathOffered, setNafathOffered] = useState(false);
  const [nafathHere, setNafathHere] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetDone = useRef<((ok: boolean) => void) | null>(null);
  const nafathDone = nafathVerified || nafathHere;
  const nafathBlocks = api && !nafathDone && (Boolean(nafathGate?.requiredForPublishers) || (nafathAsked && nafathOffered));
  // The cap as the page last read it: a refresh after the sheet (another ad sent meanwhile) is what the send asks again.
  const pendingNow = useRef(pendingCount);
  useEffect(() => { pendingNow.current = pendingCount; }, [pendingCount]);
  // Whether Nafath is on (`_loadNafathOffer`), when the form opens and each time the page is shown again (<ShownAgain>,
  // D's helper), with the account read again then (`readAgain`: a Nafath decided elsewhere). What was typed stays. Only the
  // latest answer counts, and none once Nafath no longer asks.
  const offerAsk = useRef(0);
  const askNafathOffer = async () => {
    const n = ++offerAsk.current;
    const r = await currentAttempt();
    if (n === offerAsk.current) setNafathOffered(r.ok || r.code !== "not_configured");
  };
  useEffect(() => {
    if (!nafathAsked || nafathDone) return;
    void askNafathOffer();
    return () => {
      offerAsk.current++;
    };
    // The ask reads only a ref and a setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nafathAsked, nafathDone]);
  const nafathShownAgain = () => {
    if (!api || nafathDone) return;
    router.refresh();
    if (nafathAsked) void askNafathOffer();
  };

  /** The Nafath sheet over the form (the draft stays as it is): true once verified (`_verifyNafath`). */
  function verifyNafath(): Promise<boolean> {
    return new Promise((resolve) => {
      sheetDone.current = resolve;
      setSheetOpen(true);
    });
  }

  function sheetClosed(ok: boolean) {
    setSheetOpen(false);
    if (ok) {
      setNafathHere(true);
      setError(null);
    }
    const done = sheetDone.current;
    sheetDone.current = null;
    done?.(ok);
  }

  // The five steps (`_step`), and which way the last move went: a panel slides in from the side the visitor travels to.
  const [step, setStep] = useState(0);
  const [travel, setTravel] = useState<1 | -1>(1);
  /** Photos still uploading (the app's 10875792): the send reads «جارٍ رفع الصور…», and a tap meanwhile is held. */
  const wait = useUploadWait();

  const spec = typeKey ? typeSpec(typeKey) : undefined;
  const offerMeta = offer ? offerInfo(offer) : undefined;
  const isWanted = offerMeta?.group === "wanted";
  // What this type is asked under this offer, given the answers so far (`askedFields`): a «نعم» to مسبح opens مسبح مدفأ.
  const fields = useMemo(
    () => (spec && offer ? askedFields(spec, offer, specs) : []),
    [spec, offer, specs],
  );
  // The area question «المواصفات» opens with, in the type's words; the seeker's for a «مطلوب» ad; none for a bed.
  const areaQ = spec && offer ? areaQuestion(spec, offer) : null;
  // The answers this write sends and step 3 checks (`_askedSpecs`): only what it asked, and never an empty one.
  const askedSpecs = useMemo(
    () => spec && offer
      ? Object.fromEntries(Object.entries(askedAnswers(spec, offer, specs)).filter(([, v]) => v !== null && v !== undefined))
      : {},
    [spec, offer, specs],
  );
  const licence = licenceState({ existing, number: adLicense, typeKey, city, role, isWanted, check: adCheck, fal });
  // The key the ad is sent with now, for an answer that lands after the number, type or city changed.
  const keyNow = useRef(licence.key);
  useEffect(() => { keyNow.current = licence.key; }, [licence.key]);

  // The draft (`_saveDraft`, `_restoreDraft`): a new ad's only, under the account's key; `sent` is `_draftDone`.
  const drafts = !existing && draftKey ? draftKey : null;
  const sent = useRef(false);
  const draftFields: DraftFields = {
    typeKey, offer, title, description, city, district, lat, lng, locationUrl, specs, price, area, negotiable,
    photos: images.map((url) => ({ url, uploadId: uploads.current.get(url) ?? null })),
    role, adLicense, falLicense, extraLicense, rightsNotes, hasDisputes,
  };
  const saveDraft = () => {
    if (drafts && !sent.current) writeDraft(drafts, draftOf(draftFields, adCheck, Date.now()));
  };
  const saveLatest = useRef(saveDraft);
  useEffect(() => { saveLatest.current = saveDraft; });
  // Kept as it is typed, a moment after the last change (`_saveSoon`): a tab closed on the last step loses nothing.
  const typed = drafts ? JSON.stringify([draftFields, adCheck]) : "";
  useEffect(() => {
    if (!typed) return;
    const soon = window.setTimeout(() => saveLatest.current(), DRAFT_SAVE_AFTER_MS);
    return () => window.clearTimeout(soon);
  }, [typed]);
  // Leaving the page, or closing the tab, keeps what the last moment typed (`dispose` saves).
  useEffect(() => {
    if (!drafts) return;
    const flush = () => saveLatest.current();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [drafts]);
  // Back as it was left (7 days at most); «مفوّض» comes back as the owner, a kept check only while it fits (A9).
  useEffect(() => {
    if (!drafts) return;
    const d = readDraft(drafts, Date.now());
    if (!d) return;
    if (d.typeKey) {
      setTypeKey(d.typeKey);
      if (d.group) setGroup(d.group);
    }
    if (d.offer) setOffer(d.offer);
    setTitle(d.title);
    setDescription(d.description);
    if (d.city) setCity(d.city);
    setDistrict(d.district);
    setLat(d.lat);
    setLng(d.lng);
    setLocationUrl(d.locationUrl);
    setSpecs((now) => ({ ...now, ...d.specs }));
    setPrice(d.price);
    setArea(d.area);
    setNegotiable(d.negotiable);
    for (const p of d.photos) if (p.uploadId) uploads.current.set(p.url, p.uploadId);
    setImages(d.photos.map((p) => p.url));
    setRole(d.role);
    setAdLicense(d.adLicense);
    setFalLicense(d.falLicense);
    setExtraLicense(d.extraLicense);
    setRightsNotes(d.rightsNotes);
    setHasDisputes(d.hasDisputes);
    if (d.adCheck) setAdCheck(d.adCheck);
  }, [drafts]);

  /** «تحقق الآن» on the ad licence: for the number, type and city id it is sent with; an edit names its ad. */
  async function checkAd() {
    const number = adLicense.trim();
    if (!number || !typeKey) {
      setAdAnswer(REGA_WORDS.adFirst);
      return;
    }
    const key = licence.key;
    setAdChecking(true);
    setAdAnswer(null);
    let answer: string | null = null;
    let valid: AdCheck | null = null;
    try {
      const place = city.trim() ? await placeIdsFor(city, "") : null;
      const r = await checkAdLicence({
        number, propertyType: typeKey, cityId: place?.ok ? place.cityId : null, propertyId: existing?.id ?? null,
      });
      if (!r.ok) answer = adLicenceAnswerText(r.code);
      else if (r.value.status !== "valid") answer = adLicenceAnswerText(r.value.status);
      else valid = { checkId: r.value.checkId, expiresOn: r.value.expiresOn, key, at: Date.now() };
    } catch {
      answer = regaFailureText("unavailable");
    }
    setAdChecking(false);
    // The answer is for the number it was asked about: one typed meanwhile asks again.
    if (key !== keyNow.current) return;
    setAdCheck(valid);
    setAdAnswer(answer);
    if (valid) setError(null);
  }

  function falNow(next: FalView | null) {
    setFal(next);
    if (next?.current) setError((e) => (e === REGA_WORDS.falUnchecked ? null : e));
  }

  function setSpec(key: string, value: SpecValue | null) {
    setSpecs((prev) => {
      const next = { ...prev };
      if (value === null || value === "" || (Array.isArray(value) && !value.length)) {
        delete next[key];
      } else {
        next[key] = value;
      }
      return next;
    });
  }

  /** One photo sent through the build's engine, the upload behind it kept beside its address. */
  async function pickPhoto(file: File): Promise<{ url: string }> {
    const engine = await loadPropertyEngine();
    const sent = await engine.upload(file);
    if (sent.uploadId) uploads.current.set(sent.url, sent.uploadId);
    return { url: sent.url };
  }

  /** The first thing wrong with one step (`_validateStep`), or null — one message, like every form here. */
  function validateStep(n: number): string | null {
    switch (n) {
      case 0:
        if (!typeKey || !spec) return "اختر نوع العقار";
        if (!offer) return "اختر نوع العرض";
        return null;
      case 1: return placeProblem();
      case 2: return specProblem();
      case 3: return pricePhotoProblem();
      default: return licenceProblem();
    }
  }

  function placeProblem(): string | null {
    if (!city || !isPlace(city)) return "اختر المدينة من القائمة";
    // A district that is not one of the city's listed ones cannot have come
    // from the picker — it is a stale value left over from an edit whose city
    // changed, and stored it would be a `placeTags` entry no filter produces.
    if (district && !isDistrictOf(city, district)) {
      return `اختر حياً من أحياء ${city}`;
    }
    // The pin, not the city, is what puts a listing on the map.
    //
    // It used to be optional, and the write below simply omitted lat/lng when
    // it was missing. A seller who skipped the map got a listing that looked
    // published everywhere except the one place buyers browse — and nothing
    // ever told them. «مطلوب» is exempt for the same reason it is exempt from
    // the photo floor and the ad licence: there is no property yet to point at.
    // `mapsConfigured()` guards the guard: `LocationPicker` renders nothing
    // without a token, and a required field that is not on the screen is an
    // unsubmittable form with no way out.
    if (!isWanted && mapsConfigured() && !insideKingdom(lat, lng)) {
      return "حدد موقع العقار على الخريطة — بالبحث عن العنوان أو بالضغط على الخريطة";
    }
    return null;
  }

  /** Step 3 (`_validateStep`'s case 2): the app's `validateSpecs`, «أخرى» answers included. */
  function specProblem(): string | null {
    if (!spec || !offer) return "اختر نوع العقار أولًا";
    // In the order the step draws them: the area first.
    return areaProblem(areaQ, area) ?? validatePropertySpecs(spec, offer, askedSpecs);
  }

  function pricePhotoProblem(): string | null {
    if (price.trim()) {
      const n = Number(price.trim());
      if (!Number.isFinite(n) || n < 0 || n > 100000000000) {
        return "أدخل سعرًا صحيحًا بالريال، أو اتركه فارغًا («على السوم»)";
      }
    }
    if (!isWanted && images.length < MIN_PROPERTY_IMAGES) {
      return `أضف ${MIN_PROPERTY_IMAGES} صور على الأقل توضح العقار`;
    }
    return null;
  }

  function licenceProblem(): string | null {
    if (title.trim().length < PROPERTY_LIMITS.titleMin) {
      return `اكتب عنوانًا واضحًا للإعلان — ${PROPERTY_LIMITS.titleMin} أحرف على الأقل`;
    }
    if (description.trim().length < 20) {
      return "اكتب وصفًا للعقار — 20 حرفًا على الأقل";
    }
    if (!isWanted) {
      if (!adLicense.trim()) {
        return "رقم ترخيص الإعلان العقاري مطلوب نظامًا — أصدره مجانًا من منصة الهيئة العامة للعقار ثم أدخله هنا";
      }
    }
    if (api) {
      if (!isWanted && !licence.adOk) return REGA_WORDS.adUnchecked;
      if (!isWanted && licence.falNeeded && !licence.falOk) return REGA_WORDS.falUnchecked;
      // An ad that already has «مفوّض» keeps its typed FAL number (0484 checks only a broker's).
      if (role === "agent" && !falLicense.trim()) return "رقم رخصة فال مطلوب للمفوّض عن المالك";
    } else if (!isWanted) {
      if (!adLicenseExpiry) return "حدد تاريخ انتهاء ترخيص الإعلان";
      // Noon-anchored, as the write below is. A bare `YYYY-MM-DD` parses as
      // UTC midnight, which for a Riyadh user (UTC+3) is 3 a.m. their time —
      // so a licence expiring today was refused as expired for the first
      // three hours of that day.
      if (new Date(`${adLicenseExpiry}T12:00:00`).getTime() <= Date.now()) {
        return "ترخيص الإعلان منتهي الصلاحية — أصدر ترخيصًا جديدًا";
      }
      // Past the app's picker's last day (`licenceDayBounds`): a typed date the app could not have picked. A
      // stored expiry left as it was is not asked again.
      const kept = existing !== undefined && adLicenseExpiry === licenceInputDay(existing.adLicenseExpiry);
      if (!kept && adLicenseExpiry > licenceDayBounds().max) return "حدد تاريخ انتهاء ترخيص الإعلان";
    }
    if (!api && role !== "owner" && !falLicense.trim()) {
      return "رقم رخصة فال مطلوب للوسطاء والمفوضين";
    }
    if (offerMeta?.extraLicenceLabel && !extraLicense.trim()) {
      return `${offerMeta.extraLicenceLabel} مطلوب لهذا النوع من العروض`;
    }
    if (hasDisputes && !rightsNotes.trim()) {
      return "اذكر تفاصيل النزاع أو الحقوق المرتبطة بالعقار — الإفصاح مطلوب نظامًا";
    }
    // The app's gate on every public field of the advert (property_form_page.dart's step 5).
    const obscene = propertyTextRefusal({ title, description, district, rightsNotes });
    if (obscene) return obscene;
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // `disabled={busy}` on the button is set by a state update that has not
    // landed when a fast double-tap's second event fires; two submits here
    // create two listings under two ids, both in the review queue.
    if (busy) return;
    // A photo joins the list only once its upload is done, so a send now would go without it (property_form_page.dart's
    // _submit asks it first, before the cap).
    if (wait.holds()) return;
    // The cap of five waiting ads FIRST, as the server asks it (83ddc56a): a publisher at the cap is told so before being
    // sent to verify a licence at REGA for an ad that cannot go.
    if (api && !existing && pendingCount >= MAX_PENDING_PROPERTIES) {
      setError(TOO_MANY_PENDING_PROPERTIES);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    // Every step, not just the last — a restored draft can carry a stale answer behind a step already passed — and the
    // form goes back to the first one that is wrong (`_submit`).
    for (let n = 0; n <= LAST_STEP; n++) {
      const problem = validateStep(n);
      if (problem) {
        setError(problem);
        if (n !== step) goTo(n, problem);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    // Not verified: the Nafath sheet first, over the form, and the send goes on once it says verified (`_submit`).
    if (nafathBlocks && !(await verifyNafath())) {
      setError(NAFATH_SHEET_WORDS.sendRefused);
      return;
    }
    // Asked again after the sheet: an ad sent from another tab meanwhile counts too.
    if (nafathBlocks && !existing && pendingNow.current >= MAX_PENDING_PROPERTIES) {
      setError(TOO_MANY_PENDING_PROPERTIES);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fields: PropertyFields = {
        typeKey, offer, city, district, locationUrl, lat, lng, specs: askedSpecs, price, negotiable,
        // A type with no area question sends none; an edit of the same type keeps the one the advert holds, unseen.
        area: String(areaToSend(areaQ, area, typeKey, existing ?? null)),
        photos: images.map((url) => ({ url, uploadId: uploads.current.get(url) ?? null })),
        title, description, role,
        // No field asks for a number on the new backend (owner, 10 Nov 2026: contact through the app only): a new ad
        // carries none, and an edit re-sends the stored one.
        contactPhone: api ? existing?.contactPhone ?? "" : contactPhone,
        adLicense,
        // REGA's end date comes with the check, on the server: the new backend's form asks none.
        adLicenseExpiry: api ? "" : adLicenseExpiry,
        adLicenceCheckId: api ? licence.checkId : null,
        // A broker's FAL is the account's, checked once; only an old «مفوّض» ad sends a typed one.
        falLicense: api && role !== "agent" ? "" : falLicense,
        extraLicense, hasDisputes, rightsNotes,
      };
      const engine = await loadPropertyEngine();
      const done = existing
        ? await engine.resubmit(existing, fields, owner)
        : await engine.publish(fields, owner);
      if (done.ok) {
        // Sent: the draft is gone for good, and neither a pending save nor leaving the page writes it back.
        sent.current = true;
        if (drafts) clearDraft(drafts);
        router.replace("/me/properties");
        return;
      }
      setError(done.message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      // The engine itself did not arrive (its chunk failed to load): nothing was written.
      setError("تعذر النشر، برجاء المحاولة مرة أخرى");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  /** To another step (`_goTo`): the error goes (unless the move is the send's, which says why), the draft is kept. */
  function goTo(n: number, why: string | null = null) {
    setTravel(n >= step ? 1 : -1);
    setStep(n);
    setError(why);
    saveDraft();
    if (why === null) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** «التالي» (`_next`): this step's first problem, or the next step. */
  function next() {
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }
    if (step < LAST_STEP) goTo(step + 1);
  }

  // `border-edge` was a dead class: no `--color-edge` token exists, Tailwind
  // generated no rule for it, and `border` alone falls back to `currentColor` —
  // so every input and chip in the site's most important form was drawing a
  // near-black 1px border in the text colour instead of the intended hairline.
  // `--color-line` is the token that exists.
  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";
  const label = "mb-2 block text-sm font-bold text-ink-muted";
  const panel = { step, travel };
  const chip = (active: boolean) =>
    `rounded-full border px-4 py-2 text-sm font-medium max-sm:min-h-11 transition-[color,background-color,border-color,scale] duration-fast active:scale-[0.97] ${
      active
        ? "border-accent bg-accent text-white"
        : "border-line bg-surface text-ink-muted hover:border-accent/50 hover:text-accent"
    }`;

  return (
    <form noValidate onSubmit={submit}>
      <StepProgress step={step} />
      {error && (
        <p
          key={error}
          role="alert"
          className="rise-in mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-red-800"
        >
          {error}
        </p>
      )}

      {/* 1 — النوع والعرض */}
      <StepPanel index={0} {...panel}>
        <FieldHeading hint={FORM_HINTS.group}>التصنيف</FieldHeading>
        <div className="flex flex-wrap gap-2">
          {PROPERTY_GROUPS.map((g) => (
            <button
              key={g.key}
              type="button"
              disabled={busy}
              className={chip(group === g.key)}
              onClick={() => {
                setGroup(g.key);
                if (spec && spec.group !== g.key) {
                  setTypeKey("");
                  setOffer("");
                  setSpecs({});
                }
              }}
            >
              {g.label}
            </button>
          ))}
        </div>
        <FieldHeading className="mt-4" hint={FORM_HINTS.type}>نوع العقار</FieldHeading>
        <div className="flex flex-wrap gap-2">
          {PROPERTY_TYPES.filter((t) => t.group === group).map((t) => (
            <button
              key={t.key}
              type="button"
              disabled={busy}
              className={chip(typeKey === t.key)}
              onClick={() => {
                if (typeKey !== t.key) {
                  setSpecs({});
                  if (offer && !t.offerTypes.includes(offer)) setOffer("");
                }
                setTypeKey(t.key);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        {/* What the picked type is (PropertyTypeSpec.description), under its chips; a new pick rises in afresh. */}
        {spec && typeDescription(spec.key) && (
          <ChosenLine key={spec.key} name="type">{typeDescription(spec.key)}</ChosenLine>
        )}
        {spec && (
          <>
            <FieldHeading className="mt-4" hint={FORM_HINTS.offer}>نوع العرض</FieldHeading>
            <div className="flex flex-wrap gap-2">
              {spec.offerTypes.map((key) => {
                const o = OFFER_TYPES.find((x) => x.key === key);
                if (!o) return null;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={busy}
                    className={chip(offer === key)}
                    onClick={() => setOffer(key)}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
            {/* What the picked offer means; none on «مطلوب», whose own box below says the same and more. */}
            {offerLine(offer, isWanted) && (
              <ChosenLine key={offer} name="offer">{offerLine(offer, isWanted)!}</ChosenLine>
            )}
            {isWanted && (
              <p className="mt-3 rounded-2xl bg-accent-soft p-4 text-xs leading-relaxed text-accent">
                إعلان «مطلوب» يصف ما تبحث عنه — لا يحتاج صورًا ولا ترخيص إعلان
                عقاري.
              </p>
            )}
          </>
        )}
      </StepPanel>

      {/* 2 — الموقع */}
      <StepPanel index={1} {...panel}>
        {/* Picked, never typed — all three rungs. The district was a free-text
            box, which is the same defect the city field was fixed for one level
            down: «النرجس», «حي النرجس» and «النرجس » are three districts to an
            equality filter and one to the person typing them, so a listing
            filed under a typo is invisible to the search that wants it. */}
        {/* The app's place field (place_picker.dart's `PlaceField`, as location_picker.dart words it): its label over the field,
            and its hint where the field says nothing yet, which is while no place is picked. */}
        <p className={label}>{PLACE_FIELD_WORDS.label}</p>
        {!city && <p className="-mt-1 mb-2 text-sm text-ink-faint">{PLACE_FIELD_WORDS.hint}</p>}
        <PlaceCascade
          mode="form"
          disabled={busy}
          selectClassName={input}
          labelClassName={label}
          value={{ city, district }}
          onChange={(next) => {
            setCity(next.city);
            setDistrict(next.district);
          }}
        />
        {/* No pasted maps link: the pin is the location (the app's property form asks for none: the owner, 10 Nov 2026, «remove
            google maps link from there too»). A link a stored advert already carries is kept as it is, through an edit and a draft
            (`locationUrl` stays in the state, the draft and the send), and the page builds «افتح في الخرائط» from the pin when
            there is none. */}
        <LocationPicker
          lat={lat}
          lng={lng}
          // The camera follows the city the author just picked. Without this
          // the map sat on Riyadh while somebody in جازان scrolled a thousand
          // kilometres by hand to find their own plot — which is why so few
          // listings carried a pin at all.
          city={city}
          district={district}
          required={!isWanted}
          disabled={busy}
          // «إزالة», as the app's pin row has it, and what «إزالة الدبوس» does when the place picked above changes under
          // a pin that no longer fits (location_picker.dart's `_pinRow` and `_recheckPin`).
          onClear={() => {
            setLat(null);
            setLng(null);
          }}
          // This form fills its city and district from a chosen result (below), as the app's property form does
          // (`showPlaceField`): so a result's pin is judged against the city it is about to fill.
          fillsPlace
          onChange={(picked) => {
            setLat(picked.lat);
            setLng(picked.lng);
            // A picked suggestion fills the two text fields it knows about — and only when they are empty, so a
            // district the author already typed is not overwritten by Mapbox's idea of it. The city is the
            // vocabulary's spelling of the result's, or nothing (a name that is not in PLACES would be invisible to
            // every filter); the district is one of THAT city's listed districts, and only when the result lies in it
            // (`belongsTo`): «الروضة، المجمعه» is not Riyadh's الروضة. It used to be written through verbatim, which is
            // how a `placeTags` entry no filter can produce got there — the district is a vocabulary now, not a
            // caption (location_picker.dart's `_pickSuggestion`).
            const filled = placeFilledBy({ city, district }, picked);
            if (filled.city !== city) setCity(filled.city);
            if (filled.district !== district) setDistrict(filled.district);
          }}
        />
      </StepPanel>

      {/* 3 — المواصفات */}
      <StepPanel index={2} {...panel}>
      {spec && offer ? (
        <>
          <h3 className="text-h3 font-bold">{isWanted ? `مواصفات ${spec.label} المطلوب` : `مواصفات ${spec.label}`}</h3>
          {/* «مطلوب» requires nothing, so it draws no «*» to explain. */}
          <p className="mt-1 text-xs text-ink-faint">
            {isWanted
              ? "كل الحقول اختيارية — اذكر ما يهمك فيما تبحث عنه"
              : "الحقول المعلمة بـ * مطلوبة — البقية اختيارية وتزيد وضوح إعلانك"}
          </p>
          {areaQ && (
            <div data-question="area" className="mt-3 sm:max-w-sm">
              <FieldHeading htmlFor="prop-area" hintId="prop-area-hint" hint={areaQ.hint}>
                {areaQ.label}
                {areaQ.required && <span className="text-danger"> *</span>}{" "}
                <span className="font-normal text-ink-faint">(م²)</span>
              </FieldHeading>
              <input
                id="prop-area"
                className={input}
                dir="ltr"
                inputMode="numeric"
                aria-describedby="prop-area-hint"
                aria-required={areaQ.required === true}
                value={area}
                disabled={busy}
                maxLength={9}
                placeholder="مثال: 180"
                onChange={(e) => setArea(keepDigits(e.target.value))}
              />
            </div>
          )}
          <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {fields.map((f) => (
              <SpecQuestion
                key={`${spec.key}|${f.key}`}
                field={f}
                hint={specHint(spec.key, f.key)}
                value={specs[f.key]}
                disabled={busy}
                onChange={(v) => setSpec(f.key, v)}
                optional={isWanted}
                retired={askedRule(spec.key, f.key).retired}
              />
            ))}
          </div>
        </>
      ) : (
        <p className="py-10 text-center text-sm text-ink-muted">اختر نوع العقار ونوع العرض أولًا</p>
      )}
      </StepPanel>

      {/* 4 — السعر والصور */}
      <StepPanel index={3} {...panel}>
        {/* Two columns on a wide screen, their label, line and box on shared rows (subgrid), so two lines of
            different lengths never stagger the boxes. */}
        <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2 sm:grid-rows-[auto_auto_auto]">
          <div className="sm:row-span-3 sm:grid sm:grid-rows-subgrid">
            <FieldHeading htmlFor="prop-price" hintId="prop-price-hint" hint={priceHint(typeKey, offer)}>
              {offerMeta?.group === "rent" ? "قيمة الإيجار" : "السعر"}{" "}
              <span className="font-normal text-ink-faint">({offerMeta?.priceUnitLabel ?? "ريال"})</span>
            </FieldHeading>
            <input
              id="prop-price"
              className={input}
              dir="ltr"
              inputMode="numeric"
              aria-describedby="prop-price-hint"
              value={price}
              disabled={busy}
              maxLength={12}
              placeholder="مثال: 850000"
              onChange={(e) => setPrice(keepDigits(e.target.value))}
            />
            <label className="mt-2 flex items-start gap-2 text-sm max-sm:min-h-11">
              <input
                type="checkbox"
                className="mt-1"
                checked={negotiable}
                disabled={busy}
                onChange={(e) => setNegotiable(e.target.checked)}
              />
              <span>
                السعر قابل للتفاوض
                <span className="block text-xs text-ink-faint">{FORM_HINTS.negotiable}</span>
              </span>
            </label>
          </div>
        </div>
        {!isWanted && (
          <div className="mt-4">
            <ImagePicker
              value={images}
              onChange={setImages}
              max={MAX_PROPERTY_IMAGES}
              label="إضافة صور العقار"
              hint={`${MIN_PROPERTY_IMAGES} صور على الأقل وحتى ${MAX_PROPERTY_IMAGES} — صور واضحة من الداخل والخارج تسرّع اعتماد الإعلان`}
              disabled={busy}
              upload={pickPhoto}
              onUploadingChanged={wait.reporter("photos")}
            />
          </div>
        )}
      </StepPanel>

      {/* 5 — الترخيص والإرسال */}
      <StepPanel index={4} {...panel}>
        {nafathAsked && nafathDone && (
          <p data-nafath="verified" className="rise-in mb-4 flex items-center gap-2 font-bold text-green-800">
            <span aria-hidden="true" className="grid size-6 place-items-center rounded-full bg-green-100 text-sm text-green-700">✓</span>
            {NAFATH_SHEET_WORDS.verifiedLine}
          </p>
        )}
        {nafathBlocks && (
          <div data-nafath="card" className="rise-in mb-5 rounded-2xl border border-orange-200 bg-orange-50 p-4">
            <p className="font-bold text-orange-900">{NAFATH_SHEET_WORDS.cardTitle}</p>
            <p className="mt-1.5 text-xs leading-relaxed text-orange-900/80">{NAFATH_SHEET_WORDS.cardBody}</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void verifyNafath()}
              className="btn btn-primary mt-3 transition-transform duration-fast active:scale-[0.98] disabled:opacity-60"
            >
              {NAFATH_SHEET_WORDS.cardCta}
            </button>
          </div>
        )}
        <div>
          <FieldHeading htmlFor="prop-title" hintId="prop-title-hint" hint={FORM_HINTS.title}>
            عنوان الإعلان
          </FieldHeading>
          <input
            id="prop-title"
            className={input}
            aria-describedby="prop-title-hint"
            value={title}
            disabled={busy}
            maxLength={PROPERTY_LIMITS.title}
            placeholder="مثال: شقة 3 غرف حي النرجس — دور أول مع مصعد"
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="mt-3">
          <FieldHeading htmlFor="prop-desc" hintId="prop-desc-hint" hint={FORM_HINTS.description}>
            وصف العقار
          </FieldHeading>
          <textarea
            id="prop-desc"
            className={`${input} min-h-28`}
            aria-describedby="prop-desc-hint"
            value={description}
            disabled={busy}
            maxLength={PROPERTY_LIMITS.description}
            placeholder="اشرح حالة العقار وما يميزه وما حوله من خدمات…"
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <FieldHeading className="mt-4" hint={FORM_HINTS.role}>صفة المعلن</FieldHeading>
        <div className="flex flex-wrap gap-2">
          {(api ? licence.roles : (Object.keys(ADVERTISER_ROLE_LABEL) as AdvertiserRole[])).map((r) => (
            <button
              key={r}
              type="button"
              disabled={busy}
              className={chip(role === r)}
              onClick={() => setRole(r)}
            >
              {ADVERTISER_ROLE_LABEL[r]}
            </button>
          ))}
        </div>

        {!isWanted && api && (
          <div className="mt-4" data-field="adLicence">
            <FieldHeading htmlFor="prop-licence" hintId="prop-licence-hint" hint={REGA_WORDS.adLabelHint}>
              رقم ترخيص الإعلان العقاري
            </FieldHeading>
            <input
              id="prop-licence"
              className={input}
              dir="ltr"
              aria-describedby="prop-licence-hint"
              value={adLicense}
              disabled={busy}
              maxLength={PROPERTY_LIMITS.licence}
              placeholder="مثال: 7200012345"
              onChange={(e) => {
                setAdLicense(e.target.value);
                setAdAnswer(null);
              }}
            />
            <RegaCheckRow
              name="adLicence"
              ok={licence.adOk}
              okText={adOkText(licence.fits ? adCheck?.expiresOn : existing?.adLicenseExpiry)}
              busy={adChecking}
              answer={adAnswer}
              disabled={busy}
              onCheck={checkAd}
            />
          </div>
        )}

        {api && licence.falNeeded && <FalCheckCard enabled={!busy} onChanged={falNow} />}

        {!isWanted && !api && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="prop-licence">
                رقم ترخيص الإعلان العقاري
              </label>
              <input
                id="prop-licence"
                className={input}
                dir="ltr"
                value={adLicense}
                disabled={busy}
                maxLength={PROPERTY_LIMITS.licence}
                placeholder="7200012345"
                onChange={(e) => setAdLicense(e.target.value)}
              />
              <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                إلزامي نظامًا لكل إعلان — يصدر مجانًا من منصة الهيئة العامة
                للعقار، ويظهر الرقم وتاريخ انتهائه على إعلانك.
              </p>
            </div>
            <div>
              <label className={label} htmlFor="prop-licence-expiry">
                تاريخ انتهاء الترخيص
              </label>
              <input
                id="prop-licence-expiry"
                type="date"
                className={input}
                dir="ltr"
                value={adLicenseExpiry}
                min={licenceMin}
                max={licenceMax}
                disabled={busy}
                onChange={(e) => setAdLicenseExpiry(e.target.value)}
              />
            </div>
          </div>
        )}

        {(api ? role === "agent" : role !== "owner") && (
          <div className="mt-3">
            <FieldHeading htmlFor="prop-fal" hintId="prop-fal-hint" hint={FORM_HINTS.fal}>
              رقم رخصة فال للوساطة العقارية
            </FieldHeading>
            <input
              id="prop-fal"
              className={input}
              dir="ltr"
              aria-describedby="prop-fal-hint"
              value={falLicense}
              disabled={busy}
              maxLength={PROPERTY_LIMITS.licence}
              placeholder={api ? "مثال: 1100012345" : "1100012345"}
              onChange={(e) => setFalLicense(e.target.value)}
            />
          </div>
        )}

        {offerMeta?.extraLicenceLabel && (
          <div className="mt-3">
            <FieldHeading htmlFor="prop-extra" hintId="prop-extra-hint" hint={extraLicenceHint(offer)}>
              {offerMeta.extraLicenceLabel}
            </FieldHeading>
            <input
              id="prop-extra"
              className={input}
              dir="ltr"
              aria-describedby="prop-extra-hint"
              value={extraLicense}
              disabled={busy}
              maxLength={PROPERTY_LIMITS.licence}
              placeholder="رقم الترخيص"
              onChange={(e) => setExtraLicense(e.target.value)}
            />
          </div>
        )}

        {/* The app's form asks no number (owner, 10 Nov 2026: contact is through the app only); a Firebase build
            still does, its pages dialling it. */}
        {!api && (
        <div className="mt-3">
          <label className={label} htmlFor="prop-contact">
            رقم التواصل{" "}
            <span className="font-normal text-ink-faint">
              (اختياري — اتركه فارغًا لاستخدام رقم حسابك)
            </span>
          </label>
          <input
            id="prop-contact"
            className={input}
            dir="ltr"
            inputMode="tel"
            value={contactPhone}
            disabled={busy}
            maxLength={PROPERTY_LIMITS.contact}
            placeholder={phone}
            onChange={(e) =>
              setContactPhone(e.target.value.replace(/[^0-9+]/g, ""))
            }
          />
        </div>
        )}

        <label className="mt-4 flex items-start gap-2 text-sm max-sm:min-h-11">
          <input
            type="checkbox"
            className="mt-1"
            checked={hasDisputes}
            disabled={busy}
            onChange={(e) => setHasDisputes(e.target.checked)}
          />
          <span>
            يوجد نزاع أو حقوق على العقار
            <span className="block text-xs text-ink-faint">{FORM_HINTS.disputes}</span>
          </span>
        </label>
        {hasDisputes && (
          <textarea
            className={`${input} mt-2 min-h-20`}
            value={rightsNotes}
            disabled={busy}
            maxLength={PROPERTY_LIMITS.rightsNotes}
            placeholder="مثال: رهن لصالح بنك، دعوى قائمة، حق انتفاع…"
            onChange={(e) => setRightsNotes(e.target.value)}
          />
        )}
        {/* «معاينة الإعلان» (`_preview()`): the board's card of the draft; the number and «إعلان موثّق» once checked. Only
            what this write sends: the asked answers, and the area typed under the type's own question (none for a bed). */}
        <PropertyPreview
          labelClass={label}
          card={previewCardOf({
            title, typeKey, offer, city, district, price, area: areaQ ? area : "", images, specs: askedSpecs,
            licence: {
              checked: licence.adOk,
              number: adLicense,
              expiry: licence.fits ? adCheck?.expiresOn ?? "" : existing?.adLicenseExpiry ?? "",
            },
          })}
        />
      </StepPanel>

      <ShownAgain read={nafathShownAgain} />
      {api && (
        <NafathSheet
          open={sheetOpen}
          onClose={sheetClosed}
          onVerified={() => {
            setNafathHere(true);
            router.refresh();
          }}
        />
      )}
      <div className="mt-3">
        <UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.property}</UploadWaitLine>
      </div>
      <StepNav
        step={step}
        busy={busy}
        sendLabel={busy ? "جارٍ الإرسال…" : wait.label(existing ? "إعادة الإرسال للمراجعة" : "إرسال للمراجعة")}
        onBack={() => goTo(step - 1)}
        onNext={next}
      />
      <p className="mt-3 text-center text-xs leading-relaxed text-ink-faint">
        تتم مراجعة كل إعلان قبل نشره. بإرسال الإعلان فإنك تقر بصحة البيانات
        وبمسؤوليتك النظامية عن الإعلان وترخيصه، وتوافق على شروط الاستخدام.
      </p>
    </form>
  );
}
