// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
 * Writes with the CLIENT SDK — the rules are the boundary, exactly as the
 * app's write is governed — at status 'pending' with the review machinery
 * absent. Editing an existing listing resubmits through review; renewing one
 * whose licence lapsed starts the licence fields empty, because a REGA
 * licence is per-advertisement.
 */
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, doc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import {
  fieldsFor,
  offerInfo,
  typeSpec,
  MAX_PROPERTY_IMAGES,
  MAX_SPEC_ENTRIES,
  MIN_PROPERTY_IMAGES,
  OFFER_TYPES,
  PROPERTY_DURATION_DAYS,
  PROPERTY_GROUPS,
  PROPERTY_TYPES,
  type SpecField,
} from "@/lib/generated/propertySchema";
import {
  ADVERTISER_ROLE_LABEL,
  isLicenceExpired,
  PROPERTY_LIMITS,
  type AdvertiserRole,
  type Property,
} from "@/lib/models/property";
import { PLACES, canonicalCity, isPlace, placeTagsFor, regionOf } from "@/lib/cities";
import { ImagePicker } from "@/components/ImagePicker";
import { riyadhStamp } from "@/lib/models/askedService";
import { keepDigits } from "@/lib/digits";
import { LocationPicker } from "@/components/map/LocationPicker";
import { insideKingdom, mapsConfigured } from "@/lib/maps";

type SpecValue = string | number | boolean | string[];

export function PropertyForm({
  phone,
  ownerName,
  ownerImageUrl,
  existing,
}: {
  phone: string;
  ownerName: string;
  ownerImageUrl: string;
  existing?: Property;
}) {
  const router = useRouter();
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
  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [role, setRole] = useState<AdvertiserRole>(existing?.advertiserRole ?? "owner");
  const [contactPhone, setContactPhone] = useState(existing?.contactPhone ?? "");
  const [adLicense, setAdLicense] = useState(
    freshLicence ? "" : existing?.adLicenseNumber ?? "",
  );
  const [adLicenseExpiry, setAdLicenseExpiry] = useState(() => {
    if (freshLicence || !existing?.adLicenseExpiry) return "";
    const d = new Date(existing.adLicenseExpiry.replace(" ", "T"));
    return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
  });
  const [falLicense, setFalLicense] = useState(existing?.falLicenseNumber ?? "");
  const [extraLicense, setExtraLicense] = useState(existing?.extraLicenseNumber ?? "");
  const [hasDisputes, setHasDisputes] = useState(existing?.hasDisputes ?? false);
  const [rightsNotes, setRightsNotes] = useState(existing?.rightsNotes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const spec = typeKey ? typeSpec(typeKey) : undefined;
  const offerMeta = offer ? offerInfo(offer) : undefined;
  const isWanted = offerMeta?.group === "wanted";
  const fields = useMemo(
    () => (spec && offer ? fieldsFor(spec, offer) : []),
    [spec, offer],
  );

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

  /** The first thing wrong, or null — one message, like every form here. */
  function validate(): string | null {
    if (!typeKey || !spec) return "اختر نوع العقار";
    if (!offer) return "اختر نوع العرض";
    if (!city || !PLACES.includes(city)) return "اختر المدينة من القائمة";
    for (const f of fields) {
      const v = specs[f.key];
      const missing =
        v === undefined ||
        v === "" ||
        (Array.isArray(v) && v.length === 0);
      if (missing) {
        if (f.required) return `أدخل ${f.label}`;
        continue;
      }
      if ((f.kind === "integer" || f.kind === "decimal") && typeof v === "number") {
        if (f.min !== undefined && v < f.min) return `${f.label}: أقل قيمة ${f.min}`;
        if (f.max !== undefined && v > f.max) return `${f.label}: أعلى قيمة ${f.max}`;
      }
    }
    if (Object.keys(specs).length > MAX_SPEC_ENTRIES) {
      return "عدد المواصفات أكبر من المسموح";
    }
    if (price.trim()) {
      const n = Number(price.trim());
      if (!Number.isFinite(n) || n < 0 || n > 100000000000) {
        return "أدخل سعرًا صحيحًا بالريال، أو اتركه فارغًا («على السوم»)";
      }
    }
    if (area.trim()) {
      const n = Number(area.trim());
      if (!Number.isFinite(n) || n < 0 || n > 10000000) {
        return "أدخل مساحة صحيحة بالمتر المربع";
      }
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
    if (!isWanted && images.length < MIN_PROPERTY_IMAGES) {
      return `أضف ${MIN_PROPERTY_IMAGES} صور على الأقل توضح العقار`;
    }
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
      if (!adLicenseExpiry) return "حدد تاريخ انتهاء ترخيص الإعلان";
      // Noon-anchored, as the write below is. A bare `YYYY-MM-DD` parses as
      // UTC midnight, which for a Riyadh user (UTC+3) is 3 a.m. their time —
      // so a licence expiring today was refused as expired for the first
      // three hours of that day.
      if (new Date(`${adLicenseExpiry}T12:00:00`).getTime() <= Date.now()) {
        return "ترخيص الإعلان منتهي الصلاحية — أصدر ترخيصًا جديدًا";
      }
    }
    if (role !== "owner" && !falLicense.trim()) {
      return "رقم رخصة فال مطلوب للوسطاء والمفوضين";
    }
    if (offerMeta?.extraLicenceLabel && !extraLicense.trim()) {
      return `${offerMeta.extraLicenceLabel} مطلوب لهذا النوع من العروض`;
    }
    if (hasDisputes && !rightsNotes.trim()) {
      return "اذكر تفاصيل النزاع أو الحقوق المرتبطة بالعقار — الإفصاح مطلوب نظامًا";
    }
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // `disabled={busy}` on the button is set by a state update that has not
    // landed when a fast double-tap's second event fires; two submits here
    // create two listings under two ids, both in the review queue.
    if (busy) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const now = new Date();
      const expires = new Date(
        now.getTime() + PROPERTY_DURATION_DAYS * 24 * 60 * 60 * 1000,
      );
      const licenceExpiryStamp = adLicenseExpiry
        ? riyadhStamp(new Date(`${adLicenseExpiry}T12:00:00`))
        : "";
      const data = {
        title: title.trim(),
        description: description.trim(),
        ownerPhone: phone,
        ownerName,
        ownerImageUrl,
        contactPhone: contactPhone.trim(),
        advertiserRole: role,
        propertyType: typeKey,
        offerType: offer,
        offerGroup: offerMeta?.group ?? "sale",
        // Both derived from the city, so a listing cannot claim a region its
        // city is not in; `firestore.rules` pins `city in placeTags`.
        region: regionOf(city),
        city,
        placeTags: placeTagsFor(city),
        district: district.trim(),
        locationUrl: locationUrl.trim(),
        // The pin. `null` never reaches Firestore — the rules only check the
        // range when the field exists, and a listing without a pin is allowed.
        ...(lat !== null && lng !== null ? { lat, lng } : {}),
        nationalAddress: "",
        area: area.trim() ? Number(area.trim()) : 0,
        price: price.trim() ? Number(price.trim()) : 0,
        priceNegotiable: negotiable,
        images: isWanted ? [] : images.slice(0, MAX_PROPERTY_IMAGES),
        specs,
        adLicenseNumber: isWanted ? "" : adLicense.trim(),
        adLicenseExpiry: isWanted ? "" : licenceExpiryStamp,
        falLicenseNumber: falLicense.trim(),
        extraLicenseNumber: extraLicense.trim(),
        hasDisputes,
        rightsNotes: rightsNotes.trim(),
        // An edit keeps its original date — no queue jumping; the run restarts.
        date: existing?.date ?? riyadhStamp(now),
        expiresAt: riyadhStamp(expires),
        status: "pending",
        dealStatus: existing?.dealStatus ?? "available",
        isActive: existing?.isActive ?? true,
        // views / reviewNote / reviewedAt / reviewedBy intentionally NOT
        // written on create: the rules require their absence. On edit the
        // review fields are cleared explicitly below.
      };
      if (existing) {
        await updateDoc(doc(db, "properties", existing.id), {
          ...data,
          reviewNote: "",
          reviewedAt: "",
          reviewedBy: "",
        });
      } else {
        const id = doc(collection(db, "properties")).id;
        await setDoc(doc(db, "properties", id), data);
      }
      router.replace("/me/properties");
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(
        code === "permission-denied"
          ? "تعذر النشر: تأكد من تسجيل الدخول ومن اكتمال البيانات المطلوبة (ومنها ترخيص الإعلان)"
          : "تعذر النشر، برجاء المحاولة مرة أخرى",
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setBusy(false);
    }
  }

  // `border-edge` was a dead class: no `--color-edge` token exists, Tailwind
  // generated no rule for it, and `border` alone falls back to `currentColor` —
  // so every input and chip in the site's most important form was drawing a
  // near-black 1px border in the text colour instead of the intended hairline.
  // `--color-line` is the token that exists.
  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";
  const label = "mb-2 block text-sm font-bold text-ink-muted";
  const section = "card mt-6 p-7";

  // Section 3 renders only once a property type is chosen, so a fixed set of
  // labels showed "١ ٢ ٤ ٥" on the composer's first paint — a form that looks
  // like it has lost a step before you have filled in anything. The numbers are
  // positions, so they are counted from what is actually on the page.
  const hasSpecStep = Boolean(spec && offer);
  const AR = ["١", "٢", "٣", "٤", "٥"];
  const stepNo = (index: number) => AR[hasSpecStep || index < 2 ? index : index - 1];
  const chip = (active: boolean) =>
    `rounded-full border px-4 py-2 text-sm font-medium transition-colors duration-fast ${
      active
        ? "border-accent bg-accent text-white"
        : "border-line bg-surface text-ink-muted hover:border-accent/50 hover:text-accent"
    }`;

  return (
    <form noValidate onSubmit={submit}>
      {error && (
        <p className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-red-800">
          {error}
        </p>
      )}

      {/* 1 — النوع والعرض */}
      <section className={section}>
        <StepHeading n={stepNo(0)}>النوع والعرض</StepHeading>
        <p className={`${label} mt-3`}>التصنيف</p>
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
        <p className={`${label} mt-4`}>نوع العقار</p>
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
        {spec && (
          <>
            <p className={`${label} mt-4`}>نوع العرض</p>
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
            {isWanted && (
              <p className="mt-3 rounded-2xl bg-accent-soft p-4 text-xs leading-relaxed text-accent">
                إعلان «مطلوب» يصف ما تبحث عنه — لا يحتاج صورًا ولا ترخيص إعلان
                عقاري.
              </p>
            )}
          </>
        )}
      </section>

      {/* 2 — الموقع */}
      <section className={section}>
        <StepHeading n={stepNo(1)}>الموقع</StepHeading>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="prop-city">
              المدينة
            </label>
            <select
              id="prop-city"
              className={input}
              value={city}
              disabled={busy}
              onChange={(e) => setCity(e.target.value)}
            >
              <option value="">اختر المدينة</option>
              {PLACES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="prop-district">
              الحي
            </label>
            <input
              id="prop-district"
              className={input}
              value={district}
              disabled={busy}
              maxLength={PROPERTY_LIMITS.district}
              placeholder="مثال: النرجس"
              onChange={(e) => setDistrict(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-3">
          <label className={label} htmlFor="prop-maps">
            رابط الموقع من الخرائط{" "}
            <span className="font-normal text-ink-faint">
              (اختياري — من خرائط قوقل أو آبل)
            </span>
          </label>
          <input
            id="prop-maps"
            className={input}
            dir="ltr"
            value={locationUrl}
            disabled={busy}
            maxLength={500}
            placeholder="https://maps.app.goo.gl/…"
            onChange={(e) => setLocationUrl(e.target.value)}
          />
        </div>

        <LocationPicker
          lat={lat}
          lng={lng}
          required={!isWanted}
          disabled={busy}
          onChange={(picked) => {
            setLat(picked.lat);
            setLng(picked.lng);
            // A picked suggestion fills the two text fields it knows about —
            // and only when they are empty, so a district the author already
            // typed is not overwritten by Mapbox's idea of it. The city is
            // accepted only if it is one the product knows: a Mapbox place
            // name that is not in PLACES would be invisible to every filter.
            if (picked.place) {
              const known = canonicalCity(picked.place);
              if (!city && isPlace(known)) setCity(known);
            }
            if (picked.neighborhood && !district) {
              setDistrict(picked.neighborhood.slice(0, PROPERTY_LIMITS.district));
            }
          }}
        />
      </section>

      {/* 3 — المواصفات */}
      {spec && offer && (
        <section className={section}>
          <StepHeading n={stepNo(2)}>مواصفات {spec.label}</StepHeading>
          <p className="mt-1 text-xs text-ink-faint">
            الحقول المعلمة بـ * مطلوبة — البقية اختيارية وتزيد وضوح إعلانك
          </p>
          <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {fields.map((f) => (
              <SpecInput
                key={`${spec.key}|${f.key}`}
                field={f}
                value={specs[f.key]}
                disabled={busy}
                onChange={(v) => setSpec(f.key, v)}
              />
            ))}
          </div>
        </section>
      )}

      {/* 4 — السعر والصور */}
      <section className={section}>
        <StepHeading n={stepNo(3)}>السعر والصور</StepHeading>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="prop-price">
              {offerMeta?.group === "rent" ? "قيمة الإيجار" : "السعر"}{" "}
              <span className="font-normal text-ink-faint">
                ({offerMeta?.priceUnitLabel ?? "ريال"} — فارغ = «على السوم»)
              </span>
            </label>
            <input
              id="prop-price"
              className={input}
              dir="ltr"
              inputMode="numeric"
              value={price}
              disabled={busy}
              maxLength={12}
              placeholder="850000"
              onChange={(e) => setPrice(keepDigits(e.target.value))}
            />
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={negotiable}
                disabled={busy}
                onChange={(e) => setNegotiable(e.target.checked)}
              />
              السعر قابل للتفاوض
            </label>
          </div>
          <div>
            <label className={label} htmlFor="prop-area">
              المساحة <span className="font-normal text-ink-faint">(م²)</span>
            </label>
            <input
              id="prop-area"
              className={input}
              dir="ltr"
              inputMode="numeric"
              value={area}
              disabled={busy}
              maxLength={9}
              placeholder="180"
              onChange={(e) => setArea(keepDigits(e.target.value))}
            />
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
            />
          </div>
        )}
      </section>

      {/* 5 — الترخيص والإرسال */}
      <section className={section}>
        <StepHeading n={stepNo(4)}>العنوان والترخيص</StepHeading>
        <div className="mt-3">
          <label className={label} htmlFor="prop-title">
            عنوان الإعلان
          </label>
          <input
            id="prop-title"
            className={input}
            value={title}
            disabled={busy}
            maxLength={PROPERTY_LIMITS.title}
            placeholder="مثال: شقة 3 غرف حي النرجس — دور أول مع مصعد"
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="mt-3">
          <label className={label} htmlFor="prop-desc">
            وصف العقار
          </label>
          <textarea
            id="prop-desc"
            className={`${input} min-h-28`}
            value={description}
            disabled={busy}
            maxLength={PROPERTY_LIMITS.description}
            placeholder="اشرح حالة العقار وما يميزه وما حوله من خدمات…"
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <p className={`${label} mt-4`}>صفة المعلن</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(ADVERTISER_ROLE_LABEL) as AdvertiserRole[]).map((r) => (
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

        {!isWanted && (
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
                disabled={busy}
                onChange={(e) => setAdLicenseExpiry(e.target.value)}
              />
            </div>
          </div>
        )}

        {role !== "owner" && (
          <div className="mt-3">
            <label className={label} htmlFor="prop-fal">
              رقم رخصة فال للوساطة العقارية
            </label>
            <input
              id="prop-fal"
              className={input}
              dir="ltr"
              value={falLicense}
              disabled={busy}
              maxLength={PROPERTY_LIMITS.licence}
              placeholder="1100012345"
              onChange={(e) => setFalLicense(e.target.value)}
            />
          </div>
        )}

        {offerMeta?.extraLicenceLabel && (
          <div className="mt-3">
            <label className={label} htmlFor="prop-extra">
              {offerMeta.extraLicenceLabel}
            </label>
            <input
              id="prop-extra"
              className={input}
              dir="ltr"
              value={extraLicense}
              disabled={busy}
              maxLength={PROPERTY_LIMITS.licence}
              onChange={(e) => setExtraLicense(e.target.value)}
            />
          </div>
        )}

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

        <label className="mt-4 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={hasDisputes}
            disabled={busy}
            onChange={(e) => setHasDisputes(e.target.checked)}
          />
          <span>
            يوجد نزاع أو حقوق على العقار
            <span className="block text-xs text-ink-faint">
              يشترط النظام الإفصاح عن النزاعات والحقوق المرتبطة بالعقار
            </span>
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
      </section>

      <button
        type="submit"
        disabled={busy}
        className="btn btn-primary mt-5 w-full disabled:opacity-60"
      >
        {busy
          ? "جارٍ الإرسال…"
          : existing
            ? "إعادة الإرسال للمراجعة"
            : "إرسال للمراجعة"}
      </button>
      <p className="mt-3 text-center text-xs leading-relaxed text-ink-faint">
        تتم مراجعة كل إعلان قبل نشره. بإرسال الإعلان فإنك تقر بصحة البيانات
        وبمسؤوليتك النظامية عن الإعلان وترخيصه، وتوافق على شروط الاستخدام.
      </p>
    </form>
  );
}

/** One generated question — the web `SpecFieldInput`. */
/** A numbered section heading. The step number was part of the heading string
 *  ("١ · الموقع"), which reads as decoration; as its own badge it reads as
 *  progress through a long form. */
function StepHeading({ n, children }: { n: string; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 text-h3 font-bold">
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent"
      >
        {n}
      </span>
      {children}
    </h2>
  );
}

function SpecInput({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SpecField;
  value: SpecValue | undefined;
  disabled: boolean;
  onChange: (v: SpecValue | null) => void;
}) {
  const label = (
    <span className="mb-2 block text-sm font-bold text-ink-muted">
      {field.label}
      {field.required && <span className="text-red-600"> *</span>}
      {field.unit && (
        <span className="font-normal text-ink-faint"> ({field.unit})</span>
      )}
    </span>
  );
  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

  if (field.kind === "boolean") {
    return (
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="font-semibold text-ink-muted">{field.label}</span>
        <input
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
    );
  }
  if (field.kind === "choice") {
    return (
      <div>
        {label}
        <select
          className={input}
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">—</option>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      </div>
    );
  }
  if (field.kind === "multiChoice") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div className="sm:col-span-2">
        {label}
        <div className="flex flex-wrap gap-2">
          {(field.options ?? []).map((o) => {
            const active = selected.includes(o);
            return (
              <button
                key={o}
                type="button"
                disabled={disabled}
                className={`rounded-pill border px-3 py-1 text-xs transition-colors ${
                  active
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-surface text-ink-muted"
                }`}
                onClick={() =>
                  onChange(
                    active
                      ? selected.filter((x) => x !== o)
                      : [...selected, o],
                  )
                }
              >
                {o}
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  const numeric = field.kind !== "text";
  return (
    <div>
      {label}
      <input
        className={input}
        dir={numeric ? "ltr" : "rtl"}
        inputMode={numeric ? "decimal" : undefined}
        maxLength={numeric ? 12 : 120}
        value={value === undefined ? "" : String(value)}
        disabled={disabled}
        onChange={(e) => {
          const raw = e.target.value;
          if (!numeric) return onChange(raw || null);
          const cleaned = raw.replace(/[^0-9.]/g, "");
          if (!cleaned) return onChange(null);
          const n = Number(cleaned);
          onChange(Number.isFinite(n) ? n : null);
        }}
      />
    </div>
  );
}
