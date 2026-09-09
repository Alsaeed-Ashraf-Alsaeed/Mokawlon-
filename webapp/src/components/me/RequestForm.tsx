// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, doc, setDoc } from "firebase/firestore";

import { db } from "@/lib/firebase/client";
import { ImagePicker } from "@/components/ImagePicker";
import { SpecInput, type SpecValue } from "@/components/catalogue/SpecInput";
import { isPlace } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { validateProjectSpecs } from "@/lib/models/projectBrief";
import { rejectionReasonForAll } from "@/lib/moderation/contentFilter";
import {
  clearRequestDraft,
  readRequestDraft,
  writeRequestDraft,
} from "@/lib/prefs";
import { collection as fbCollection, getDocs, limit as fbLimit, orderBy, query } from "firebase/firestore";
import { TRADES } from "@/lib/generated/services";
import { requestEdited } from "@/lib/notifications/events";
import { notifyMany } from "@/lib/notifications/send";
import {
  askedServiceFromJson,
  awaitingReview,
  isOpen as requestIsOpen,
  MAX_REQUEST_IMAGES,
  riyadhStamp,
  type AskedServiceModel,
} from "@/lib/models/askedService";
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
  customerName,
  customerImageUrl = "",
  existing,
  enrich = false,
}: {
  phone: string;
  customerName: string;
  customerImageUrl?: string;
  existing?: AskedServiceModel;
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
  const [locationUrl, setLocationUrl] = useState(existing?.locationUrl ?? "");
  const [budgetMin, setBudgetMin] = useState(
    existing && existing.budgetMin > 0 ? String(existing.budgetMin) : "",
  );
  const [budgetMax, setBudgetMax] = useState(
    existing && existing.budgetMax > 0 ? String(existing.budgetMax) : "",
  );
  const [services, setServices] = useState<string[]>(existing?.services ?? []);
  const [isUrgent, setIsUrgent] = useState(existing?.isUrgent ?? false);
  const [details, setDetails] = useState(existing?.serviceDetails ?? "");
  const [images, setImages] = useState<string[]>(existing?.images ?? []);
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
    if (typeof d.typeKey === "string" && PROJECT_TYPES[d.typeKey]) {
      setTypeKey(d.typeKey);
      setFamily(PROJECT_TYPES[d.typeKey].family);
    }
    if (typeof d.scope === "string") setScope(projectScopeFrom(d.scope));
    if (d.specs && typeof d.specs === "object" && !Array.isArray(d.specs)) {
      setSpecs(d.specs as Record<string, SpecValue>);
    }
    setCity(str("city"));
    setLocationUrl(str("locationUrl"));
    setBudgetMin(str("budgetMin"));
    setBudgetMax(str("budgetMax"));
    setServices(arr("services").slice(0, MAX_TRADES));
    setIsUrgent(d.isUrgent === true);
    setDetails(str("details"));
    setImages(arr("images").slice(0, MAX_REQUEST_IMAGES));
      setDraftRestored(true);
    });
  }, [existing, phone]);

  // Saved on every change rather than on unload: `beforeunload` does not fire
  // reliably on mobile Safari, which is where a lost tab actually happens.
  useEffect(() => {
    if (existing || !restored.current) return;
    if (!typeKey && !details.trim() && images.length === 0) return;
    writeRequestDraft(phone, {
      typeKey, scope, specs, city, locationUrl,
      budgetMin, budgetMax, services, isUrgent, details, images,
    });
  }, [existing, phone, typeKey, scope, specs, city, locationUrl,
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

  /** Applies a type, seeding the trades and narrowing the scope. */
  function pickType(key: string) {
    const next = PROJECT_TYPES[key];
    setTypeKey(key);
    // The answers belong to the type that asked for them.
    setSpecs({});
    setScope((current) => {
      if (current && next.scopes.includes(current)) return current;
      return next.scopes.length === 1 ? next.scopes[0] : "";
    });
    // Seeded, not forced: the customer edits them on the contract section. What
    // this prevents is the empty list, which `onAskedServiceCreated` returns
    // early on — a request published to nobody, silently.
    setServices((current) =>
      current.length > 0 ? current : next.trades.slice(0, MAX_TRADES),
    );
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
    if (locationUrl.trim() && !isMapsUrl(locationUrl.trim())) {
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

    const requests = collection(db, "users", phone, "askedServices");

    // A warning, never a block — a customer may legitimately want two similar
    // projects (two villas on the same plan), and the site is in no position to
    // tell that from a double submit. One bounded read, on a new request only.
    if (!existing) {
      try {
        const recent = await getDocs(
          query(fbCollection(db, "users", phone, "askedServices"),
                orderBy("date", "desc"), fbLimit(10)),
        );
        const collapse = (t: string) => t.replace(/\s+/g, " ").trim();
        const mine = collapse(details);
        // Through the model rather than reading `isOpen` raw: `status` is the
        // field that carries the lifecycle, and a request closed as
        // `inProgress` or `completed` is not one to warn about. Every writer
        // sets both fields today, so reading `isOpen` alone happened to agree —
        // but only until the first writer that sets `status` on its own.
        const clash = recent.docs.some((d) => {
          const v = d.data() as Record<string, unknown>;
          const parsed = askedServiceFromJson(v, { id: d.id });
          return requestIsOpen(parsed) &&
            collapse(parsed.serviceDetails) === mine;
        });
        if (clash && !window.confirm(
          "لديك طلب مفتوح بنفس التفاصيل. نشر طلب مكرر يوزّع العروض على طلبين " +
          "ويربك المقاولين. هل تريد النشر على أي حال؟",
        )) {
          setBusy(false);
          return;
        }
      } catch {
        // A guard that could not run is not a reason to refuse the publish.
      }
    }
    const stamp = existing?.date ?? riyadhStamp();

    // Nulls stripped rather than stored: a cleared answer is an absent one, and
    // a stored null spends an entry against the rules' ceiling for nothing.
    const cleanSpecs: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(specs)) {
      if (v === undefined || v === null) continue;
      if (typeof v === "string" && !v.trim()) continue;
      if (Array.isArray(v) && v.length === 0) continue;
      cleanSpecs[k] = v;
    }

    try {
      await setDoc(
        doc(requests, stamp),
        {
          customerName,
          customerImageUrl,
          customerPhone: phone,
          serviceDetails: details.trim(),
          date: stamp,
          location: city,
          // Written together so they cannot disagree, exactly as the Dart's
          // `toJson` writes them.
          //
          // A NEW project is born `pending` and off every board until an admin
          // passes it — `firestore.rules` refuses any other status on create.
          // An edit to a project the queue has not passed puts it back in the
          // queue, with the old rejection reason cleared: the admin approved,
          // or refused, a particular description, and this is a different one.
          // A project already ON the board stays on it, because by then it has
          // offers against it and a contractor mid-negotiation, and taking it
          // down to re-read a changed sentence costs more than it protects.
          isOpen: existing ? existing.status === "open" : false,
          status: existing
            ? (awaitingReview(existing.status) ? "pending" : existing.status)
            : "pending",
          ...(existing && !awaitingReview(existing.status)
            ? {}
            : { reviewNote: "" }),
          completedAt: existing?.completedAt ?? "",
          applicationsCount: existing?.applicationsCount ?? 0,
          views: existing?.views ?? 0,
          services: services.slice(0, MAX_TRADES),
          budgetMin: Number(budgetMin) || 0,
          budgetMax: Number(budgetMax) || 0,
          images: images.slice(0, MAX_REQUEST_IMAGES),
          inspirationImages: existing?.inspirationImages ?? [],
          isUrgent,
          locationUrl: locationUrl.trim(),
          projectType: spec!.key,
          contractScope: scope,
          specs: cleanSpecs,
        },
        // A merge, never a replace: the counters and the lifecycle are carried
        // from the loaded copy, and a full overwrite from a stale one would
        // rewind them. It also leaves any field a newer build wrote in place.
        { merge: true },
      );
      // Everyone who already priced an offer against the old text.
      //
      // Only on an EDIT — a new request is fanned out to matching contractors
      // by `onAskedServiceCreated`, server-side, and announcing it twice would
      // be two notifications for one project. And only when the request has
      // applicants: `applicationsCount` is already on the loaded copy, so the
      // common case (an edit nobody has bid on yet) costs no query at all.
      if (existing && existing.applicationsCount > 0) {
        void announceEdit(stamp);
      }

      clearRequestDraft(phone);
      router.push("/me/requests");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error && err.message.includes("permission")
          ? "لا تملك صلاحية حفظ هذا الطلب."
          : "تعذّر الحفظ، حاول مرة أخرى.",
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      // In a `finally`: a throw that leaves `busy` true is a form nobody can
      // submit and nobody can explain.
      setBusy(false);
    }
  }

  /// Tells the applicants the brief they bid on has moved.
  ///
  /// One bounded query plus one write each, which is what `_notifyApplicants`
  /// in `user_cubit.dart` spends and for the same reason: an edited request is
  /// a material change to something they already committed to, not a cosmetic
  /// one. Reserved for exactly that — never attached to a view or a counter.
  ///
  /// Never throws: the edit is saved either way.
  async function announceEdit(stamp: string) {
    try {
      const applicants = await getDocs(
        query(
          fbCollection(db, "users", phone, "askedServices", stamp, "applications"),
          fbLimit(50),
        ),
      );
      await notifyMany(
        applicants.docs.map((d) => d.id),
        requestEdited({ customerName, customerPhone: phone, serviceDate: stamp }),
      );
    } catch {
      // A notification that could not be sent is not a reason to report a
      // saved edit as failed.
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

          <div className="mt-4">
            <Field label="رابط الموقع على الخرائط">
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
              <span className="mt-1 block text-sm text-ink-faint">
                اختياري — المسافة نصف التسعير.
              </span>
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
        {existing && existing.applicationsCount > 0 && (
          <p className="text-sm text-ink-faint">
            وصلك {existing.applicationsCount} عرض على هذا الطلب، وسُعّرت على
            تفاصيله الحالية — تعديلها قد يجعل تلك الأسعار غير دقيقة.
          </p>
        )}
      </div>
    </form>
  );
}

/** Words, counted the way `_Limits.wordCount` counts them in the Dart. */
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const dedupe = (xs: string[]): string[] => [...new Set(xs)];

/** The same host allowlist `AskedService.mapsUrlOrEmpty` applies. */
function isMapsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    return [
      "maps.google.com",
      "www.google.com",
      "google.com",
      "maps.app.goo.gl",
      "goo.gl",
      "maps.apple.com",
    ].includes(u.hostname);
  } catch {
    return false;
  }
}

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
