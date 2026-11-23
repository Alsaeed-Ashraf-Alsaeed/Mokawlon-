// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { keepDigits } from "@/lib/digits";

import { ImagePicker } from "@/components/ImagePicker";
import { UploadWaitLine } from "@/components/UploadWaitLine";
import { UPLOAD_WAIT, useUploadWait } from "@/lib/uploadWait";
import { SendButton, sendPhase } from "./SendButton";
import { SENT_FACE, SENT_TOAST, editToast, sentFace } from "@/lib/models/sendWords";
import { toast } from "@/components/ui/toastStore";
import { SpecInput, type SpecValue } from "@/components/catalogue/SpecInput";
import { isDistrictOf, isPlace } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import {
  LISTING_GROUPS,
  LISTING_FAMILY_LABEL,
  LISTING_OFFERS,
  LISTING_TYPES,
  MAX_LISTING_IMAGES,
  MIN_LISTING_IMAGES,
  fieldsFor,
  groupInfo,
  offerInfo,
  typeSpec,
  typesInGroup,
} from "@/lib/generated/listingSchema";
import {
  LISTING_LIMITS,
  listingTextRefusal,
  conditionFromOption,
  deliveryScopeFromOption,
  type Listing,
} from "@/lib/models/listing";
import { loadListingEngine } from "./listingChoice";
import type { ListingFields } from "./listingEngine";
import { requireNafath } from "@/components/me/nafath/requireNafath";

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
 *
 * ## Two stores
 *
 * The form asks its engine (listingChoice.ts, W-13a) to send a photo and to
 * save: Firebase's writes the document as this form once did, the new
 * backend's sends the listing to the API, as the app's API build does.
 */
export function ListingForm({
  phone,
  existing,
  existingUploads,
}: {
  /** The seller's own number: the contact field starts with it, as the app's form does in both builds. */
  phone: string;
  existing?: Listing;
  /** On the new backend, the upload behind each of the edited listing's photos, by its address. */
  existingUploads?: Readonly<Record<string, string>>;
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
  // The upload behind each photo sent since the form opened, by its address: the new backend takes the upload, never
  // an address from a client (0235). Firebase's photos have none.
  const uploads = useRef(new Map<string, string>(Object.entries(existingUploads ?? {})));
  const [busy, setBusy] = useState(false);
  /** In: the ✓ stays while the page moves on, and the form takes no second send. */
  // Once the save is in, the ✓ face it earned (`sentFace`): null until then.
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState("");
  /** Photos still uploading (the app's 10875792): the send reads «جارٍ رفع الصور…», and a tap meanwhile is held. */
  const wait = useUploadWait();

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
   * `kSupplyFields`, so nothing is lost by dropping the box. Firebase's engine
   * stores the boolean from the scope (`deliveryAvailableFor`); the new
   * backend derives it from the column itself.
   */
  const deliveryScope = deliveryScopeFromOption(specs.deliveryScope as string | undefined);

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

  /** One photo sent through the build's engine, the upload behind it kept beside its address. */
  async function pickPhoto(file: File): Promise<{ url: string }> {
    const engine = await loadListingEngine();
    const sent = await engine.upload(file);
    if (sent.uploadId) uploads.current.set(sent.url, sent.uploadId);
    return { url: sent.url };
  }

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
    // listing_form_page.dart's price check, word for word: digits only as typed, and the ceiling it names.
    if (price.trim()) {
      const n = Number(price.trim());
      if (!Number.isFinite(n) || n < 0 || n > 100000000000) {
        return "أدخل سعراً صحيحاً بالريال، أو اتركه فارغاً («السعر عند الطلب»)";
      }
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
    // The app's gate on every public field of the listing (listing_form_page.dart's last step).
    const obscene = listingTextRefusal({ title, description, brand, model, district });
    if (obscene) return obscene;
    return "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // The guard is here and not only on `disabled`, because a fast double-tap's
    // second event fires before React has re-rendered the disabled button.
    if (busy || sent) return;
    // A photo joins the list only once its upload is done, so a send now would go without it (listing_form_page.dart).
    if (wait.holds()) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    // Nafath before the write (requireNafath; 0498): a new good and an edit alike (an edit sends it back to review), the
    // sheet over the form, which goes on once verified.
    if (!(await requireNafath())) return;
    setBusy(true);
    setError("");

    const clean: Record<string, SpecValue> = {};
    for (const f of fields) {
      const v = specs[f.key];
      if (v === undefined || v === null) continue;
      if (typeof v === "string" && !v.trim()) continue;
      if (Array.isArray(v) && !v.length) continue;
      clean[f.key] = v;
    }

    try {
      const sending: ListingFields = {
        category, offerType, specs: clean,
        condition: (specs.condition as string) ? conditionFromOption(specs.condition as string) : "",
        // No tax is asked (the app's 36c9ebfd; the owner, 18 Nov 2026): «السعر شامل ضريبة القيمة المضافة» left the catalogue,
        // so a new advert files none and an edit keeps what the advert already held, as listing_form_page.dart does.
        deliveryScope, vatIncluded: existing?.vatIncluded ?? false,
        title, description, quantity, unit, minOrder, price, priceUnit, priceNegotiable, brand, model,
        city, district, contactPhone,
        photos: images.map((url) => ({ url, uploadId: uploads.current.get(url) ?? null })),
      };
      const engine = await loadListingEngine();
      const done = existing
        ? await engine.resubmit(existing, sending, phone)
        : await engine.publish(sending, phone);
      if (done.ok) {
        // What became of it, in the site's toast as the app's showDoneToast (listing_form_page.dart): a new advert's own
        // line; an edit's the cubit's — back into review, or, nothing changed, kept as it was (R22-W13-1).
        toast(existing ? editToast("listing", done) : SENT_TOAST.listing);
        setSent(sentFace(Boolean(existing), done));
        router.push("/me/goods");
        router.refresh();
        return;
      }
      setError(done.message);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      // The engine itself did not arrive (its chunk failed to load): nothing was written.
      setError("تعذّر الحفظ، حاول مرة أخرى.");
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
        <p className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {/* ١ — what it is */}
      <section>
        <StepHeading n={stepNo()}>الصنف ونوع العرض</StepHeading>

        <label className="mt-4 block">
          <span className="mb-2 block text-sm font-bold text-ink-muted">
            القسم <span className="text-danger">*</span>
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
              الصنف <span className="text-danger">*</span>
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
              نوع العرض <span className="text-danger">*</span>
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
            {/* A «مطلوب» post is asked the same three, each optional, as the app's supply step asks them. */}
            {isWanted && (
              <p className="sm:col-span-2 rounded-xl bg-tint px-4 py-3 text-sm text-ink-muted">
                عرض «مطلوب» — الكمية والسعر اختياريان، اكتب ما تبحث عنه وميزانيتك إن أردت.
              </p>
            )}
            <>
                <label className="block">
                  <span className="mb-2 block text-sm font-bold text-ink-muted">
                    وحدة البيع {!isWanted && <span className="text-danger">*</span>}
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
                {/* The app's three supply fields take digits only (`digitsOnly`), at its lengths. */}
                <Field label="الكمية المتوفرة" required={!isWanted}>
                  <input
                    className={input}
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={9}
                    placeholder="مثال: 200"
                    value={quantity}
                    disabled={busy}
                    onChange={(e) => setQuantity(keepDigits(e.target.value))}
                  />
                </Field>
                <Field label="أقل كمية للطلب">
                  <input
                    className={input}
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={9}
                    placeholder="مثال: 10"
                    value={minOrder}
                    disabled={busy}
                    onChange={(e) => setMinOrder(keepDigits(e.target.value))}
                  />
                </Field>
            </>

            <Field label="السعر">
              <input
                className={input}
                dir="ltr"
                inputMode="numeric"
                maxLength={12}
                placeholder="اتركه فارغاً ليظهر «السعر عند الطلب»"
                value={price}
                disabled={busy}
                onChange={(e) => setPrice(keepDigits(e.target.value))}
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
                upload={pickPhoto}
                onUploadingChanged={wait.reporter("photos")}
              />
            )}

            <p className="rounded-xl bg-tint px-4 py-3 text-sm text-ink-muted">
              يُراجع الفريق كل عرض قبل نشره، فلا يظهر في السوق فور الإرسال.
            </p>

            <SendButton
              phase={sendPhase({ sent: sent !== null, busy, uploading: wait.uploading > 0 })}
              label={existing ? "إعادة الإرسال للمراجعة" : "إرسال للمراجعة"}
              busyLabel="جارٍ الإرسال…"
              doneLabel={sent ?? SENT_FACE.sent}
            />
            <UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.listing}</UploadWaitLine>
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
        {required && <span className="text-danger"> *</span>}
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
