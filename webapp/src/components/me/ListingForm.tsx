// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, doc, setDoc, updateDoc } from "firebase/firestore";

import { db } from "@/lib/firebase/client";
import { ImagePicker } from "@/components/ImagePicker";
import { SpecInput, type SpecValue } from "@/components/catalogue/SpecInput";
import { riyadhStamp } from "@/lib/models/askedService";
import { MODERATOR_PHONES } from "@/lib/auth/moderators";
import { listingSubmitted } from "@/lib/notifications/events";
import { notifyMany } from "@/lib/notifications/send";
import { isDistrictOf, isPlace, placeTagsFor, regionOf } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import {
  LISTING_GROUPS,
  LISTING_FAMILY_LABEL,
  LISTING_OFFERS,
  LISTING_TYPES,
  MAX_LISTING_IMAGES,
  MIN_LISTING_IMAGES,
  LISTING_DURATION_DAYS,
  fieldsFor,
  groupInfo,
  offerInfo,
  typeSpec,
  typesInGroup,
} from "@/lib/generated/listingSchema";
import {
  LISTING_LIMITS,
  conditionFromOption,
  deliveryAvailableFor,
  deliveryScopeFromOption,
  type Listing,
} from "@/lib/models/listing";

/**
 * Publishing one thing into سوق المواد والمعدات.
 *
 * ## What it replaces
 *
 * A single flat form of six inputs, beside a Flutter bottom sheet of three
 * that hardcoded `comment: 'comment'` as the description. Between them they
 * could not record how much of a thing there is, what unit it is sold in,
 * whether it is new, whether it is delivered, or whether it is for sale at
 * all — and every one of those is the first question a buyer asks.
 *
 * ## Five sections, and why they are sections and not pages
 *
 * The Flutter form is a `PageView` with the swipe disabled so navigation
 * cannot skip a gate. The web has room and no keyboard war, so the same five
 * steps are five `<section>`s of one scrolling form — the arrangement
 * `PropertyForm` already uses, for the same reason.
 *
 * ## The generated step
 *
 * Section 3 is the point of the whole catalogue: pick a type, get that type's
 * questions. `fieldsFor` composes on two axes — the family decides whether the
 * thing is counted in units or described as a machine, the offer group decides
 * whether it is being supplied, hired, or asked for — so a bag of cement is
 * never asked its operating hours and a مطلوب post is never asked whether it
 * is in stock.
 */
export function ListingForm({
  phone,
  existing,
}: {
  phone: string;
  existing?: Listing;
}) {
  const router = useRouter();

  const [group, setGroup] = useState(existing ? groupOfType(existing.category) : "");
  const [category, setCategory] = useState(existing?.category ?? "");
  const [offerType, setOfferType] = useState(existing?.offerType ?? "");
  const [specs, setSpecs] = useState<Record<string, SpecValue>>(
    (existing?.specs as Record<string, SpecValue>) ?? {},
  );

  const [title, setTitle] = useState(existing?.title ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [quantity, setQuantity] = useState(existing ? String(existing.quantity || "") : "");
  const [unit, setUnit] = useState(existing?.unit ?? "");
  const [minOrder, setMinOrder] = useState(existing ? String(existing.minOrder || "") : "");
  const [price, setPrice] = useState(existing ? String(existing.price || "") : "");
  const [priceUnit, setPriceUnit] = useState(existing?.priceUnit ?? "total");
  const [priceNegotiable, setNegotiable] = useState(existing?.priceNegotiable ?? false);
  const [brand, setBrand] = useState(existing?.brand ?? "");
  const [model, setModel] = useState(existing?.model ?? "");

  const [city, setCity] = useState(existing?.city ?? "");
  const [district, setDistrict] = useState(existing?.district ?? "");
  const [contactPhone, setContact] = useState(existing?.contactPhone ?? phone);

  const [images, setImages] = useState<string[]>(existing?.images ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const spec = useMemo(() => typeSpec(category), [category]);
  const family = useMemo(
    () => groupInfo(spec?.group ?? "")?.family,
    [spec],
  );
  const offer = useMemo(() => offerInfo(offerType), [offerType]);
  const isWanted = offer?.group === "wanted";

  /**
   * Derived from «نطاق التوصيل», never asked separately.
   *
   * There used to be a «التوصيل متاح» checkbox here as well, and the two could
   * disagree: the catalogue's scope answer is what the detail page prints, and
   * this boolean is what the board's delivery filter queries. A seller who
   * answered «بدون توصيل» and ticked the box got a listing that the filter
   * returned and the page contradicted — and the filter is the indexed half,
   * so it always won. One fact, one control. `deliveryScope` is `required` in
   * `kSupplyFields`, so nothing is lost by dropping the box.
   */
  const deliveryScope = deliveryScopeFromOption(specs.deliveryScope as string | undefined);
  const deliveryAvailable = deliveryAvailableFor(deliveryScope);

  const fields = useMemo(
    () => (spec && offerType ? fieldsFor(spec, offerType) : []),
    [spec, offerType],
  );

  const offersForType = useMemo(
    () =>
      spec
        ? LISTING_OFFERS.filter((o) => spec.offerTypes.includes(o.key))
        : [],
    [spec],
  );

  /** Section numbers shift so a form never shows «١ ٢ ٤ ٥». */
  const AR = ["١", "٢", "٣", "٤", "٥"];
  let shown = 0;
  const stepNo = () => AR[shown++] ?? "";

  function validate(): string {
    if (!group) return "اختر القسم";
    if (!category) return "اختر الصنف";
    if (!offerType) return "اختر نوع العرض";

    for (const f of fields) {
      const v = specs[f.key];
      const missing =
        v === undefined || v === null ||
        (typeof v === "string" && !v.trim()) ||
        (Array.isArray(v) && v.length === 0);
      if (missing) {
        if (f.required) return `أدخل ${f.label}`;
        continue;
      }
      if (f.kind === "integer" || f.kind === "decimal") {
        const n = Number(v);
        if (!Number.isFinite(n)) return `${f.label}: أدخل رقمًا صحيحًا`;
        if (f.min !== undefined && n < f.min) return `${f.label}: أقل قيمة ${f.min}`;
        if (f.max !== undefined && n > f.max) return `${f.label}: أعلى قيمة ${f.max}`;
      }
    }

    if (!isWanted) {
      if (!unit) return "اختر وحدة البيع";
      const q = Number(quantity);
      if (!Number.isFinite(q) || q <= 0) return "أدخل الكمية";
      const mo = minOrder ? Number(minOrder) : 0;
      // The one rule no single field can see. Also checked in the Dart
      // catalogue's validateListingSpecs, because both forms write the same
      // documents.
      if (mo > q) return "أقل كمية للطلب أكبر من الكمية المتوفرة";
    }

    if (!city || !isPlace(city)) return "اختر المنطقة والمدينة من القائمة";
    // A حي that is not one of the city's listed ones cannot have come from the
    // picker — it is a stale value left over from an edit whose city changed,
    // and stored it would be a `placeTags` entry no filter produces.
    if (district && !isDistrictOf(city, district)) {
      return `اختر حياً من أحياء ${city}`;
    }
    if (title.trim().length < LISTING_LIMITS.titleMin) {
      return `العنوان قصير جداً — ${LISTING_LIMITS.titleMin} أحرف على الأقل`;
    }
    if (!contactPhone.trim()) return "أدخل رقم التواصل";
    // A مطلوب post advertises a need, not a thing, so it is exempt — the same
    // exemption `listingPhotosOk()` makes in the rules.
    if (!isWanted && images.length < MIN_LISTING_IMAGES) {
      // «صورة واحدة», not «1 صورة» — the numeral reads as machine Arabic, and
      // the app says the same sentence. Still correct if the floor ever moves.
      return MIN_LISTING_IMAGES === 1
        ? "أضف صورة واحدة على الأقل"
        : `أضف ${MIN_LISTING_IMAGES} صور على الأقل`;
    }
    return "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // The guard is here and not only on `disabled`, because a fast double-tap's
    // second event fires before React has re-rendered the disabled button.
    if (busy) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setBusy(true);
    setError("");

    const now = new Date();
    const expires = new Date(now.getTime() + LISTING_DURATION_DAYS * 86400000);
    const clean: Record<string, SpecValue> = {};
    for (const f of fields) {
      const v = specs[f.key];
      if (v === undefined || v === null) continue;
      if (typeof v === "string" && !v.trim()) continue;
      if (Array.isArray(v) && !v.length) continue;
      clean[f.key] = v;
    }

    const data = {
      ownerPhone: phone,
      ownerName: existing?.ownerName ?? "",
      ownerImageUrl: existing?.ownerImageUrl ?? "",
      contactPhone: contactPhone.trim(),

      title: title.trim(),
      description: description.trim(),
      category,
      offerType,
      offerGroup: offer?.group ?? "sale",
      condition: (specs.condition as string) ? conditionFromOption(specs.condition as string) : "",
      brand: brand.trim(),
      model: model.trim(),

      quantity: Number(quantity) || 0,
      unit,
      minOrder: Number(minOrder) || 0,
      price: Number(price) || 0,
      priceUnit: Number(price) > 0 ? priceUnit : "",
      priceNegotiable,
      priceText: "",
      vatIncluded: specs.vatIncluded === true,

      region: regionOf(city),
      city,
      district: district.trim(),
      // The حي rides the same array as the city and the region, so one
      // `array-contains` answers all three rungs of the marketplace's place
      // filter at the cost of the coarsest one.
      placeTags: placeTagsFor(city, district),
      locationUrl: "",
      deliveryAvailable,
      deliveryScope,

      images: isWanted ? [] : images,
      specs: clean,
      date: existing?.date ?? riyadhStamp(now),
      expiresAt: riyadhStamp(expires),
      // Always back to pending. An edit can never keep an approval it was not
      // reviewed under — the rules refuse it otherwise.
      status: "pending" as const,
      dealStatus: existing?.dealStatus ?? ("available" as const),
      isActive: true,
      legacySlug: existing?.legacySlug ?? "",
    };

    try {
      let id: string;
      if (existing) {
        id = existing.id;
        await updateDoc(doc(db, "listings", id), {
          ...data,
          reviewNote: "",
          reviewedAt: "",
          reviewedBy: "",
        });
      } else {
        // `views` and the review fields are absent on purpose: the create rule
        // refuses the write if any of them is present.
        id = doc(collection(db, "listings")).id;
        await setDoc(doc(db, "listings", id), data);
      }

      // Same doorbell, same reason, as the property form: an edit resets
      // `status` to pending, so it re-enters the queue and has to ring. The
      // decision is `onListingDecided`'s to announce.
      void notifyMany(
        MODERATOR_PHONES,
        listingSubmitted({
          listingId: id,
          title: title.trim(),
          ownerName: data.ownerName,
          ownerPhone: phone,
        }),
      );
      router.push("/me/goods");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error && err.message.includes("permission")
          ? "رُفض الحفظ. تأكد من اكتمال الحقول المطلوبة."
          : "تعذّر الحفظ، حاول مرة أخرى.",
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      // In a `finally`, because a throw that leaves `busy` true is a form
      // nobody can submit and nobody can explain.
      setBusy(false);
    }
  }

  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

  return (
    <form onSubmit={submit} className="space-y-10">
      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* ١ — what it is */}
      <section>
        <StepHeading n={stepNo()}>الصنف ونوع العرض</StepHeading>

        <label className="mt-4 block">
          <span className="mb-2 block text-sm font-bold text-ink-muted">
            القسم <span className="text-red-600">*</span>
          </span>
          <select
            className={input}
            value={group}
            disabled={busy}
            onChange={(e) => {
              setGroup(e.target.value);
              setCategory("");
              setOfferType("");
              setSpecs({});
            }}
          >
            <option value="">—</option>
            {LISTING_GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label} · {LISTING_FAMILY_LABEL[g.family]}
              </option>
            ))}
          </select>
        </label>

        {group && (
          <label className="mt-4 block">
            <span className="mb-2 block text-sm font-bold text-ink-muted">
              الصنف <span className="text-red-600">*</span>
            </span>
            <select
              className={input}
              value={category}
              disabled={busy}
              onChange={(e) => {
                setCategory(e.target.value);
                setOfferType("");
                // The answers belong to the type that asked for them.
                setSpecs({});
                setUnit("");
              }}
            >
              <option value="">—</option>
              {typesInGroup(group).map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {spec && (
          <div className="mt-4">
            <span className="mb-2 block text-sm font-bold text-ink-muted">
              نوع العرض <span className="text-red-600">*</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {offersForType.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  disabled={busy}
                  onClick={() => setOfferType(o.key)}
                  className={`rounded-full border px-4 py-2 text-sm transition-colors duration-fast ${
                    offerType === o.key
                      ? "border-accent bg-accent text-white"
                      : "border-line text-ink-muted hover:border-accent"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {isWanted && (
              <p className="mt-3 rounded-xl bg-tint px-4 py-3 text-sm text-ink-muted">
                طلب: تصف ما تحتاجه، ولا يلزم رفع صور.
              </p>
            )}
          </div>
        )}
      </section>

      {/* ٢ — the generated questions */}
      {spec && offerType && fields.length > 0 && (
        <section>
          <StepHeading n={stepNo()}>مواصفات {spec.label}</StepHeading>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {fields.map((f) => (
              <div
                key={`${spec.key}|${f.key}`}
                className={f.kind === "multiChoice" ? "sm:col-span-2" : ""}
              >
                <SpecInput
                  field={f}
                  value={specs[f.key]}
                  disabled={busy}
                  onChange={(v) =>
                    setSpecs((prev) => {
                      const next = { ...prev };
                      if (v === null) delete next[f.key];
                      else next[f.key] = v;
                      return next;
                    })
                  }
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ٣ — how much, and for how much */}
      {spec && offerType && (
        <section>
          <StepHeading n={stepNo()}>الكمية والسعر</StepHeading>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {!isWanted && (
              <>
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-ink-muted">
                    وحدة البيع <span className="text-red-600">*</span>
                  </span>
                  <select
                    className={input}
                    value={unit}
                    disabled={busy}
                    onChange={(e) => setUnit(e.target.value)}
                  >
                    <option value="">—</option>
                    {spec.units.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </label>
                <Field label="الكمية" required>
                  <input
                    className={input}
                    dir="ltr"
                    inputMode="decimal"
                    maxLength={12}
                    value={quantity}
                    disabled={busy}
                    onChange={(e) => setQuantity(e.target.value.replace(/[^0-9.]/g, ""))}
                  />
                </Field>
                <Field label="أقل كمية للطلب">
                  <input
                    className={input}
                    dir="ltr"
                    inputMode="decimal"
                    maxLength={12}
                    value={minOrder}
                    disabled={busy}
                    onChange={(e) => setMinOrder(e.target.value.replace(/[^0-9.]/g, ""))}
                  />
                </Field>
              </>
            )}

            <Field label={isWanted ? "الميزانية" : "السعر"}>
              <input
                className={input}
                dir="ltr"
                inputMode="decimal"
                maxLength={12}
                placeholder="اتركه فارغاً للسعر عند الطلب"
                value={price}
                disabled={busy}
                onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))}
              />
            </Field>

            {Number(price) > 0 && (
              <Field label="السعر لكل">
                <select
                  className={input}
                  value={priceUnit}
                  disabled={busy}
                  onChange={(e) => setPriceUnit(e.target.value as typeof priceUnit)}
                >
                  <option value="total">الإجمالي</option>
                  <option value="perUnit">{unit ? `لكل ${unit}` : "لكل وحدة"}</option>
                  <option value="perHour">لكل ساعة</option>
                  <option value="perDay">لكل يوم</option>
                  <option value="perWeek">لكل أسبوع</option>
                  <option value="perMonth">لكل شهر</option>
                </select>
              </Field>
            )}

            <label className="flex items-center justify-between gap-3 self-end text-sm">
              <span className="font-semibold text-ink-muted">السعر قابل للتفاوض</span>
              <input
                type="checkbox"
                checked={priceNegotiable}
                disabled={busy}
                onChange={(e) => setNegotiable(e.target.checked)}
              />
            </label>

            {/* Every family, not equipment only. `brand` is a board filter
                and lives on the document; showing this box for machines
                alone left every materials listing with an empty indexed
                field, which is a brand filter that matches nothing. */}
            <Field label="الماركة أو المصنع">
              <input className={input} maxLength={LISTING_LIMITS.brand}
                value={brand} disabled={busy}
                onChange={(e) => setBrand(e.target.value)} />
            </Field>
            <Field label={family === "equipment" ? "الموديل" : "الصنف التجاري"}>
              <input className={input} maxLength={LISTING_LIMITS.model}
                value={model} disabled={busy}
                onChange={(e) => setModel(e.target.value)} />
            </Field>
          </div>
        </section>
      )}

      {/* ٤ — where */}
      {spec && offerType && (
        <section>
          <StepHeading n={stepNo()}>الموقع والتواصل</StepHeading>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {/* المنطقة ← المدينة ← الحي, picked. The حي was a free-text box
                here too, and a listing filed under «حي النرجس» is invisible to
                a filter for «النرجس» — the same defect the city field was
                fixed for, one level down. Spans both columns because it is
                three controls, not one. */}
            <div className="sm:col-span-2">
              <PlaceCascade
                mode="form"
                disabled={busy}
                selectClassName={input}
                value={{ city, district }}
                onChange={(next) => {
                  setCity(next.city);
                  setDistrict(next.district);
                }}
              />
            </div>
            <Field label="رقم التواصل" required>
              <input className={input} dir="ltr" type="tel"
                maxLength={LISTING_LIMITS.contact}
                value={contactPhone} disabled={busy}
                onChange={(e) => setContact(e.target.value)} />
            </Field>
          </div>
        </section>
      )}

      {/* ٥ — the words and the pictures */}
      {spec && offerType && (
        <section>
          <StepHeading n={stepNo()}>العنوان والصور</StepHeading>
          <div className="mt-4 space-y-4">
            <Field label="العنوان" required>
              <input className={input} maxLength={LISTING_LIMITS.title}
                value={title} disabled={busy}
                onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="الوصف">
              <textarea className={input} rows={5}
                maxLength={LISTING_LIMITS.description}
                value={description} disabled={busy}
                onChange={(e) => setDescription(e.target.value)} />
            </Field>

            {!isWanted && (
              <ImagePicker
                value={images}
                onChange={setImages}
                max={MAX_LISTING_IMAGES}
                hint={`من ${MIN_LISTING_IMAGES} إلى ${MAX_LISTING_IMAGES} صور توضح المعروض.`}
                disabled={busy}
              />
            )}

            <p className="rounded-xl bg-tint px-4 py-3 text-sm text-ink-muted">
              يُراجع الفريق كل عرض قبل نشره، فلا يظهر في السوق فور الإرسال.
            </p>

            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "جارٍ الإرسال…" : existing ? "حفظ وإعادة المراجعة" : "إرسال للمراجعة"}
            </button>
          </div>
        </section>
      )}
    </form>
  );
}

/** The group a stored type key belongs to, for the edit path. */
function groupOfType(key: string): string {
  return LISTING_TYPES.find((t) => t.key === key)?.group ?? "";
}

/** The Arabic answer stored in `specs.condition`, as the document's enum. */
function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-bold text-ink-muted">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {children}
    </label>
  );
}

function StepHeading({ n, children }: { n: string; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 text-h3 font-bold text-ink">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent/10 text-sm text-accent">
        {n}
      </span>
      {children}
    </h2>
  );
}
