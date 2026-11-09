// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePicker } from "@/components/ImagePicker";
import { SpecInput, type SpecValue } from "@/components/catalogue/SpecInput";
import { isPlace } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { LocationPicker } from "@/components/map/LocationPicker";
import { REQUEST_PIN_COPY as PIN } from "@/lib/models/requestPin";
import { OFFERS_BEFORE_EDIT_TITLE, offersBeforeEditLine } from "@/lib/models/offersBeforeEdit";
import { validateProjectSpecs } from "@/lib/models/projectBrief";
import { rejectionReasonForAll } from "@/lib/moderation/contentFilter";
import {
  clearRequestDraft,
  readRequestDraft,
  writeRequestDraft,
} from "@/lib/prefs";
import { TRADES } from "@/lib/generated/services";
import { MAX_REQUEST_IMAGES, type AskedServiceModel } from "@/lib/models/askedService";
import { mapsUrlOrEmpty } from "@/lib/api/mapsUrl";
import { tradesFromSaved, tradesOnTypeChange } from "@/lib/models/tradesFollowType";
import { loadRequestEngine } from "./requestChoice";
import type { RequestFields, RequestKept, RequestOwner } from "./requestEngine";
import {
  PROJECT_FAMILIES,
  PROJECT_FAMILY_LABEL,
  PROJECT_SCOPE_HINT,
  PROJECT_SCOPE_LABEL,
  PROJECT_TYPES,
  projectScopeFrom,
  sectionsFor,
  typesInFamily,
  type ProjectFamily,
  type ProjectScope,
} from "@/lib/generated/projectSchema";

const MAX_TRADES = 5;

/** The type a key names, or none: a key read back from a draft is the browser's, not the catalogue's. */
const typeOf = (key: string) => (Object.hasOwn(PROJECT_TYPES, key) ? PROJECT_TYPES[key] : undefined);
const MAX_DETAILS = 4000;
const MAX_LOCATION_URL = 500;
const BUDGET_CEILING = 100000000;

/**
 * The site's half of the project brief — the same six steps the phone asks, as
 * six sections of one scrolling form.
 *
 * The divergence from `RequestFormPage` is deliberate and is the same one
 * `ListingForm` makes against `listing_form_page.dart`: the app pages through
 * steps with the swipe disabled so navigation cannot skip a validation gate,
 * because a phone shows one screen and a keyboard covers half of it. The
 * browser has room and no keyboard war, so the steps are sections and the gate
 * is one `validate()` at submit. Same questions, same order, same Arabic, same
 * document.
 *
 * Three entry points, one component: `/me/requests/new`,
 * `/me/requests/[date]/edit`, and that same edit route with `?enrich=1` — the
 * follow-on from the four-question public funnel. A separate "enrich" form
 * would be a second write path for one document, and two write paths are how
 * the phone and the browser come to disagree about what they are storing.
 *
 * There is no form library here on purpose; the whole site has none.
 */
export function RequestForm({
  phone,
  owner,
  existing,
  existingLink,
  existingUploads,
  kept,
  enrich = false,
}: {
  /** The customer's own number: whose draft this browser keeps. */
  phone: string;
  /** Firebase's snapshot of the customer, written into the project; none on the new backend, which knows them. */
  owner: RequestOwner | null;
  existing?: AskedServiceModel;
  /** On an edit, the maps link as stored: the model keeps only what its render will show, and a link opened as none is
   *  saved as none (W-2m). */
  existingLink?: string;
  /** On the new backend's edit, the upload behind each of the project's site photos, by its address (W-2m). */
  existingUploads?: Record<string, string>;
  /** On the new backend's edit, what the save sends back unasked (W-2m). */
  kept?: RequestKept;
  /** Opened straight after the public funnel published a thin request. */
  enrich?: boolean;
}) {
  const router = useRouter();

  const [family, setFamily] = useState<ProjectFamily>(() => {
    const t = existing ? PROJECT_TYPES[existing.projectType] : undefined;
    return t?.family ?? "build";
  });
  const [typeKey, setTypeKey] = useState(
    existing && PROJECT_TYPES[existing.projectType] ? existing.projectType : "",
  );
  const [scope, setScope] = useState<ProjectScope | "">(
    existing?.contractScope ? projectScopeFrom(existing.contractScope) : "",
  );
  const [specs, setSpecs] = useState<Record<string, SpecValue>>(
    () => (existing?.specs as Record<string, SpecValue>) ?? {},
  );
  const [city, setCity] = useState(existing?.location ?? "");
  // The pin: the one the edit read (`kept`), or none; the app's project form holds it the same way.
  const [lat, setLat] = useState<number | null>(kept?.lat ?? null);
  const [lng, setLng] = useState<number | null>(kept?.lng ?? null);
  const [locationUrl, setLocationUrl] = useState(existingLink ?? existing?.locationUrl ?? "");
  const [budgetMin, setBudgetMin] = useState(
    existing && existing.budgetMin > 0 ? String(existing.budgetMin) : "",
  );
  const [budgetMax, setBudgetMax] = useState(
    existing && existing.budgetMax > 0 ? String(existing.budgetMax) : "",
  );
  // Checked against the type, as the app's edit is (tradesFromSaved): the old form could save another type's trades.
  const [services, setServices] = useState<string[]>(() =>
    tradesFromSaved({
      saved: existing?.services ?? [],
      type: existing ? typeOf(existing.projectType) : undefined,
      max: MAX_TRADES,
    }),
  );
  const [isUrgent, setIsUrgent] = useState(existing?.isUrgent ?? false);
  const [details, setDetails] = useState(existing?.serviceDetails ?? "");
  const [images, setImages] = useState<string[]>(existing?.images ?? []);
  // The upload behind each photo sent, by its address: the new backend takes the upload, never an address from a
  // client (0235). Kept in the draft beside the photos, so a restored draft's photos still travel as theirs (W-2k).
  const uploads = useRef(new Map<string, string>(Object.entries(existingUploads ?? {})));
  const [showAllTrades, setShowAllTrades] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  /** Set once, so a restore cannot fight the customer's own typing. */
  const restored = useRef(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Restore once, and never over an edit: `existing` is the stored document,
  // and a stale draft writing over it would silently revert a saved request.
  useEffect(() => {
    if (existing || restored.current) return;
    restored.current = true;
    const d = readRequestDraft(phone);
    if (!d) return;
    // Deferred a tick on purpose. Restoring a draft is a dozen setters, and
    // running them synchronously inside the effect makes React re-render
    // through each one — the cascade the lint rule is named after. A draft is
    // never urgent enough to pay for that.
    queueMicrotask(() => {
    const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
    const arr = (k: string) =>
      Array.isArray(d[k]) ? (d[k] as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const restoredType = typeof d.typeKey === "string" ? typeOf(d.typeKey) : undefined;
    if (restoredType) {
      setTypeKey(restoredType.key);
      setFamily(restoredType.family);
    }
    if (typeof d.scope === "string") setScope(projectScopeFrom(d.scope));
    if (d.specs && typeof d.specs === "object" && !Array.isArray(d.specs)) {
      setSpecs(d.specs as Record<string, SpecValue>);
    }
    setCity(str("city"));
    setLocationUrl(str("locationUrl"));
    if (typeof d.lat === "number" && typeof d.lng === "number") {
      setLat(d.lat);
      setLng(d.lng);
    }
    setBudgetMin(str("budgetMin"));
    setBudgetMax(str("budgetMax"));
    // Checked against the restored type, as the app's draft is: the old form could save another type's trades.
    setServices(tradesFromSaved({ saved: arr("services"), type: restoredType, max: MAX_TRADES }));
    setIsUrgent(d.isUrgent === true);
    setDetails(str("details"));
    setImages(arr("images").slice(0, MAX_REQUEST_IMAGES));
    if (d.imageUploads && typeof d.imageUploads === "object" && !Array.isArray(d.imageUploads)) {
      for (const [url, id] of Object.entries(d.imageUploads as Record<string, unknown>)) {
        if (typeof id === "string" && id) uploads.current.set(url, id);
      }
    }
      setDraftRestored(true);
    });
  }, [existing, phone]);

  // Saved on every change rather than on unload: `beforeunload` does not fire
  // reliably on mobile Safari, which is where a lost tab actually happens.
  useEffect(() => {
    if (existing || !restored.current) return;
    if (!typeKey && !details.trim() && images.length === 0) return;
    writeRequestDraft(phone, {
      typeKey, scope, specs, city, locationUrl, lat, lng,
      budgetMin, budgetMax, services, isUrgent, details, images,
      imageUploads: Object.fromEntries([...uploads.current].filter(([url]) => images.includes(url))),
    });
  }, [existing, phone, typeKey, scope, specs, city, locationUrl, lat, lng,
      budgetMin, budgetMax, services, isUrgent, details, images]);

  const spec = typeKey ? PROJECT_TYPES[typeKey] : undefined;
  const sections = useMemo(
    () => (spec && scope ? sectionsFor(spec, scope) : []),
    [spec, scope],
  );

  /** Section numbers shift so the form never shows «١ ٢ ٤ ٥». */
  const AR = ["١", "٢", "٣", "٤", "٥", "٦"];
  let shown = 0;
  const stepNo = () => AR[shown++] ?? "";

  /** Applies a type, its trades following it and the scope narrowing. */
  function pickType(key: string) {
    const next = typeOf(key);
    // «—» once a type is chosen: the type stays, as the app's tiles have no way to choose none.
    if (!next) return;
    const from = spec;
    setTypeKey(key);
    // The answers belong to the type that asked for them.
    setSpecs({});
    setScope((current) => {
      if (current && next.scopes.includes(current)) return current;
      return next.scopes.length === 1 ? next.scopes[0] : "";
    });
    // The trades follow the type, as the app's (tradesOnTypeChange): the old type's go, the new type's come, and any
    // added by hand stay first. Seeded, not forced: the customer edits them on the contract section. It also prevents
    // the empty list, which `onAskedServiceCreated` returns early on: a request published to nobody, silently.
    setServices((current) => tradesOnTypeChange({ current, from, to: next, max: MAX_TRADES }));
  }

  function toggleTrade(label: string) {
    setServices((current) =>
      current.includes(label)
        ? current.filter((t) => t !== label)
        : current.length >= MAX_TRADES
          ? current
          : [...current, label],
    );
  }

  /** One photo sent through the build's engine, the upload behind it kept beside its address. */
  async function pickPhoto(file: File): Promise<{ url: string }> {
    const engine = await loadRequestEngine();
    const sent = await engine.upload(file);
    if (sent.uploadId) uploads.current.set(sent.url, sent.uploadId);
    return { url: sent.url };
  }

  /**
   * The first problem, or "". Mirrors `validateProjectSpecs` and
   * `_validateStep` in the Dart — the messages are the settled dialect
   * `validateSpecField` produces, because they are what people have learned to
   * read.
   */
  function validate(): string {
    if (!spec) return "اختر نوع المشروع";
    if (!scope) return "اختر نطاق التعاقد";

    const specProblem = validateProjectSpecs(spec, scope, specs);
    if (specProblem) return specProblem;

    if (!city || !isPlace(city)) return "اختر منطقة ومدينة المشروع من القائمة";
    // The app's gate is the function its draft sends the link through (mapsUrlOrEmpty, request_form_page.dart step 2),
    // so a link the form accepts is a link the draft keeps: the W-2k review found a gate of its own here, whose silence
    // the draft then filled with nothing.
    if (locationUrl.trim() && mapsUrlOrEmpty(locationUrl) === "") {
      return "رابط الموقع يجب أن يكون رابطًا من خرائط قوقل أو خرائط آبل";
    }

    const min = Number(budgetMin) || 0;
    const max = Number(budgetMax) || 0;
    // Caught rather than swapped silently: a customer who typed 500,000 then
    // 300,000 meant something, and guessing puts a number they never chose in
    // front of every contractor.
    if (min > 0 && max > 0 && min > max) {
      return "أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية";
    }
    if (min > BUDGET_CEILING || max > BUDGET_CEILING) {
      return "الميزانية أكبر من المسموح";
    }
    if (services.length === 0) {
      return "اختر تخصصاً واحداً على الأقل ليصل طلبك للمقاولين";
    }
    if (wordCount(details) < 3) {
      return "لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات";
    }
    // Guideline 1.2, and the same gate `RequestFormPage._validateStep` applies.
    // Every free-text answer, not only the description: a catalogue `text`
    // field is as publishable as the paragraph under it.
    const freeText = [details, ...Object.values(specs).filter(
      (v): v is string => typeof v === "string",
    )];
    const obscene = rejectionReasonForAll(freeText);
    if (obscene) return obscene;
    return "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Here and not only on `disabled`: a fast double-tap's second event fires
    // before React has re-rendered the button.
    if (busy) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setBusy(true);
    setError("");

    try {
      const engine = await loadRequestEngine();
      // A warning, never a block — a customer may legitimately want two similar
      // projects (two villas on the same plan), and the site is in no position to
      // tell that from a double submit. Asked on a new request only.
      if (!existing && (await engine.similarOpen(details, owner)) && !window.confirm(
        "لديك طلب مفتوح بنفس التفاصيل. نشر طلب مكرر يوزّع العروض على طلبين " +
        "ويربك المقاولين. هل تريد النشر على أي حال؟",
      )) {
        return;
      }
      // An edit that lands after offers have arrived changes what they were priced against: asked before it is sent,
      // as the app asks (request_form_page.dart's «لديك عروض على هذا الطلب»), in its words (W-2m), the count in its
      // Arabic form (offersBeforeEditLine; phone's batch B1).
      const offers = existing?.applicationsCount ?? 0;
      if (existing && offers > 0 && !window.confirm(`${OFFERS_BEFORE_EDIT_TITLE}\n\n${offersBeforeEditLine(offers)}`)) {
        return;
      }

      // Nulls stripped rather than stored: a cleared answer is an absent one, and
      // a stored null spends an entry against the rules' ceiling for nothing.
      const cleanSpecs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(specs)) {
        if (v === undefined || v === null) continue;
        if (typeof v === "string" && !v.trim()) continue;
        if (Array.isArray(v) && v.length === 0) continue;
        cleanSpecs[k] = v;
      }
      const fields: RequestFields = {
        typeKey: spec!.key, scope, specs: cleanSpecs, city, locationUrl, lat, lng, budgetMin, budgetMax, services, isUrgent,
        details, photos: images.map((url) => ({ url, uploadId: uploads.current.get(url) ?? null })),
      };
      const done = existing ? await engine.save(existing, fields, owner, kept) : await engine.publish(fields, owner);
      if (!done.ok) {
        setError(done.message);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      clearRequestDraft(phone);
      router.push(engine.landing);
      router.refresh();
    } catch {
      // The engine itself did not arrive (its chunk failed to load): nothing was written.
      setError("تعذّر الحفظ، حاول مرة أخرى.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      // In a `finally`: a throw that leaves `busy` true is a form nobody can
      // submit and nobody can explain.
      setBusy(false);
    }
  }

  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent";

  const specSection = (index: number) =>
    sections[index]?.fields.map((f) => (
      <SpecInput
        key={`${typeKey}|${scope}|${f.key}`}
        field={f}
        value={specs[f.key]}
        disabled={busy}
        onChange={(v) =>
          setSpecs((current) => {
            const next = { ...current };
            if (v === null) delete next[f.key];
            else next[f.key] = v;
            return next;
          })
        }
      />
    ));

  return (
    <form onSubmit={submit} className="space-y-10">
      {draftRestored && !error && (
        <p className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
          <span>استعدنا مسودة طلبك غير المنشور</span>
          <button
            type="button"
            onClick={() => { clearRequestDraft(phone); setDraftRestored(false); }}
            className="shrink-0 underline"
          >
            تجاهل
          </button>
        </p>
      )}
      {enrich && !error && (
        <p className="rounded-xl border border-accent/30 bg-tint px-4 py-3 text-sm text-accent">
          كلما زادت التفاصيل، جاءتك أسعار بدل «السعر بعد المعاينة». تكفي دقيقتان.
        </p>
      )}
      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* ١ — what kind of work, and what the contract covers */}
      <section>
        <StepHeading n={stepNo()}>نوع المشروع</StepHeading>

        <Field label="القسم" required>
          <select
            className={input}
            value={family}
            disabled={busy}
            onChange={(e) => setFamily(e.target.value as ProjectFamily)}
          >
            {PROJECT_FAMILIES.map((f) => (
              <option key={f} value={f}>
                {PROJECT_FAMILY_LABEL[f]}
              </option>
            ))}
          </select>
        </Field>

        <div className="mt-4">
          <Field label="التخصص" required>
            <select
              className={input}
              value={typeKey}
              disabled={busy}
              onChange={(e) => pickType(e.target.value)}
            >
              <option value="">—</option>
              {typesInFamily(family).map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {spec && (
          <fieldset className="mt-6">
            <legend className="mb-1 text-sm font-bold text-ink-muted">
              نطاق التعاقد <span className="text-red-600">*</span>
            </legend>
            <p className="mb-3 text-sm text-ink-faint">
              ما الذي تريد من المقاول أن يشمله السعر؟ هذا ما يجعل عرضين قابلين
              للمقارنة.
            </p>
            <ul className="space-y-2">
              {spec.scopes.map((s) => (
                <li key={s}>
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 transition-colors duration-fast ${
                      scope === s
                        ? "border-accent bg-tint"
                        : "border-line hover:border-accent/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="scope"
                      className="mt-1"
                      checked={scope === s}
                      disabled={busy}
                      onChange={() => setScope(s)}
                    />
                    <span>
                      <span className="block text-sm font-bold text-ink">
                        {PROJECT_SCOPE_LABEL[s]}
                      </span>
                      <span className="block text-sm text-ink-faint">
                        {PROJECT_SCOPE_HINT[s]}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </section>

      {/* ٢ — the work itself */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()}>{sections[0].title}</StepHeading>
          <div className="mt-4 space-y-4">{specSection(0)}</div>
        </section>
      )}

      {/* ٣ — where it is, and how to reach it */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()}>{sections[1].title}</StepHeading>

          <div className="mt-4">
            {/* المنطقة ← المدينة, picked. No third rung: a project stores a
                city and no حي, and offering one would collect an answer
                nothing reads. */}
            <PlaceCascade
              mode="form"
              districts={false}
              disabled={busy}
              selectClassName={input}
              value={{ city, district: "" }}
              onChange={(next) => setCity(next.city)}
            />
          </div>

          {/* The app's map (the owner, 6 Nov: "make it like publish a property where they pick the location then
              mapbox"): a pin, optional; the camera follows the city above, which stays the step's own field, so a
              place Mapbox names is not taken for it. The pasted link is kept as an option below. */}
          <div className="mt-4">
            <p className="text-sm font-medium text-ink">{PIN.label}</p>
            <p className="mt-0.5 text-sm text-ink-faint">{PIN.hint}</p>
            <div className="mt-2">
              <LocationPicker
                lat={lat}
                lng={lng}
                city={city}
                disabled={busy}
                hint={{ placed: PIN.placed, empty: PIN.empty }}
                onClear={() => {
                  setLat(null);
                  setLng(null);
                }}
                onChange={(picked) => {
                  setLat(picked.lat);
                  setLng(picked.lng);
                }}
              />
            </div>
          </div>

          <div className="mt-4">
            <Field label={PIN.linkLabel}>
              <input
                className={input}
                dir="ltr"
                type="url"
                inputMode="url"
                maxLength={MAX_LOCATION_URL}
                value={locationUrl}
                disabled={busy}
                placeholder="https://maps.app.goo.gl/…"
                onChange={(e) => setLocationUrl(e.target.value)}
              />
              <span className="mt-1 block text-sm text-ink-faint">{PIN.linkHint}</span>
            </Field>
          </div>

          <p className="mt-6 text-sm text-ink-faint">
            ما تراه صور المخططات لا يُظهر ممراً ضيقاً ولا دوراً بلا مصعد.
          </p>
          <div className="mt-3 space-y-4">{specSection(1)}</div>
        </section>
      )}

      {/* ٤ — when */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()}>{sections[2].title}</StepHeading>
          <div className="mt-4 space-y-4">{specSection(2)}</div>
        </section>
      )}

      {/* ٥ — the contract, the money, and who it reaches */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()}>التعاقد والميزانية</StepHeading>
          <div className="mt-4 space-y-4">{specSection(3)}</div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <Field label="الميزانية من">
              <input
                className={input}
                dir="ltr"
                inputMode="numeric"
                value={budgetMin}
                disabled={busy}
                onChange={(e) =>
                  setBudgetMin(e.target.value.replace(/[^\d]/g, ""))
                }
              />
            </Field>
            <Field label="إلى">
              <input
                className={input}
                dir="ltr"
                inputMode="numeric"
                value={budgetMax}
                disabled={busy}
                onChange={(e) =>
                  setBudgetMax(e.target.value.replace(/[^\d]/g, ""))
                }
              />
            </Field>
          </div>
          <p className="mt-1 text-sm text-ink-faint">
            اختياري — نطاق تقريبي يكفي، و«غير محدد» أصدق من رقم مخترع.
          </p>

          <fieldset className="mt-6">
            <legend className="mb-1 text-sm font-bold text-ink-muted">
              التخصصات المطلوبة <span className="text-red-600">*</span>
            </legend>
            <p className="mb-3 text-sm text-ink-faint">
              اخترناها من نوع مشروعك — عدّلها إن أردت. هي التي تحدد من يصله طلبك.
            </p>
            <ul className="flex flex-wrap gap-2">
              {(showAllTrades
                ? TRADES.map((t) => t.label)
                : dedupe([...(spec?.trades ?? []), ...services])
              ).map((label) => {
                const on = services.includes(label);
                return (
                  <li key={label}>
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={busy}
                      onClick={() => toggleTrade(label)}
                      className={`rounded-full px-4 py-2 text-sm font-medium transition-colors duration-fast ${
                        on
                          ? "bg-accent text-white"
                          : "bg-tint text-accent hover:opacity-90"
                      }`}
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!showAllTrades && (
              <button
                type="button"
                onClick={() => setShowAllTrades(true)}
                className="mt-3 text-sm text-accent underline"
              >
                عرض كل التخصصات
              </button>
            )}
          </fieldset>

          <label className="mt-6 flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={isUrgent}
              disabled={busy}
              onChange={(e) => setIsUrgent(e.target.checked)}
            />
            <span>
              <span className="block text-sm font-bold text-ink">
                هذا الطلب عاجل
              </span>
              <span className="block text-sm text-ink-faint">
                ادّعاء عاجل على مشروع ليس عاجلاً يكلّفك مصداقية عند كل مقاول
                يفتحه.
              </span>
            </span>
          </label>
        </section>
      )}

      {/* ٦ — the words and the photographs */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()}>الوصف والصور</StepHeading>

          <div className="mt-4">
            <Field label="اشرح المطلوب بكلماتك" required>
              <textarea
                className={input}
                rows={6}
                maxLength={MAX_DETAILS}
                value={details}
                disabled={busy}
                placeholder="مثال: ترميم حمامين في شقة مسكونة، مع تغيير السباكة بالكامل…"
                onChange={(e) => setDetails(e.target.value)}
              />
              <span className="mt-1 block text-sm text-ink-faint">
                الأسئلة السابقة غطّت الأرقام — هنا ما لا تلتقطه خانة.
              </span>
            </Field>
          </div>

          <div className="mt-6">
            <span className="mb-2 block text-sm font-bold text-ink-muted">
              صور الموقع
            </span>
            <ImagePicker
              value={images}
              onChange={setImages}
              max={MAX_REQUEST_IMAGES}
              disabled={busy}
              hint={`اختياري وحتى ${MAX_REQUEST_IMAGES} — صورة واحدة توفّر زيارة معاينة.`}
              upload={pickPhoto}
            />
          </div>
        </section>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          className="btn btn-primary px-6 py-3"
          disabled={busy}
        >
          {busy ? "جارٍ الحفظ…" : existing ? "حفظ التعديلات" : "أنشر طلبك"}
        </button>
      </div>
    </form>
  );
}

/** Words, counted the way `_Limits.wordCount` counts them in the Dart. */
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const dedupe = (xs: string[]): string[] => [...new Set(xs)];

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
