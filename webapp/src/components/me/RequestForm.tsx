// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";
import { ImagePicker } from "@/components/ImagePicker";
import { UploadWaitLine } from "@/components/UploadWaitLine";
import { SendButton, sendPhase } from "./SendButton";
import { UPLOAD_WAIT, useUploadWait } from "@/lib/uploadWait";
import { SpecInput, type SpecValue } from "@/components/catalogue/SpecInput";
import { isPlace } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { LocationPicker } from "@/components/map/LocationPicker";
import { REQUEST_PIN_COPY as PIN } from "@/lib/models/requestPin";
import { OFFERS_BEFORE_EDIT_TITLE, offersBeforeEditLine } from "@/lib/models/offersBeforeEdit";
import { validateProjectSpecs } from "@/lib/models/projectBrief";
import { rejectionReason } from "@/lib/moderation/contentFilter";
import { EASE, FAST, MEDIUM, seconds, staggerDelay } from "@/lib/motion";
import {
  cutDetails,
  problemFrame,
  problemRow,
  problemsFromApi,
  problemsHead,
  requestProblemStep,
  requestProblems,
  requestSpecsToSend,
  sameProblem,
  type RequestProblem,
} from "@/lib/models/requestDraftRules";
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
const MAX_LOCATION_URL = 500;

/**
 * The site's half of the project brief — the same six steps the phone asks, as
 * six sections of one scrolling form.
 *
 * The divergence from `RequestFormPage` is deliberate and is the same one
 * `ListingForm` makes against `listing_form_page.dart`: the app pages through
 * steps with the swipe disabled so navigation cannot skip a validation gate,
 * because a phone shows one screen and a keyboard covers half of it. The
 * browser has room and no keyboard war, so the steps are sections, and at
 * «أنشر طلبك» every problem is drawn on its field and listed above the form,
 * each a tap away (the app's 0e727bc7). Same questions, same order, same
 * Arabic, same document.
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
  /** Saved: the send stays a ✓ while the page moves on, and sends nothing again. */
  const [isSent, setIsSent] = useState(false);
  /** Photos still uploading (the app's 931ad3dd): the send reads «جارٍ رفع الصور…», and a tap meanwhile is held. */
  const wait = useUploadWait();
  /** A refusal that names no field: the network, a duplicate project. Every problem a field can own is drawn on it. */
  const [error, setError] = useState("");
  /** Every step's problems are drawn once «أنشر طلبك» was pressed (the app draws a step's at «التالي»; the site's six
   *  steps are one page), live from then on: a problem fixed is gone the moment it is fixed. */
  const [tried, setTried] = useState(false);
  /** What the server refused, each beside the value its field held then: drawn until that value changes. */
  const [serverProblems, setServerProblems] = useState<{ problem: RequestProblem; snapshot: string }[]>([]);
  /** One element per frame, so a tap on a problem can take the customer to its field. */
  const frames = useRef(new Map<string, HTMLElement>());
  const detailsInput = useRef<HTMLTextAreaElement>(null);
  const budgetMinInput = useRef<HTMLInputElement>(null);
  const budgetMaxInput = useRef<HTMLInputElement>(null);
  const reduced = useReducedMotion();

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

  /** The site's pasted link, which the app's form no longer draws (owner, 10 Nov), gated by the very function its draft
   *  sends it through, so a link the form accepts is a link the draft keeps (the W-2k review's F1); on the pin's frame. */
  function linkProblems(): RequestProblem[] {
    if (locationUrl.trim() && mapsUrlOrEmpty(locationUrl) === "") {
      return [{ field: "pin", message: "رابط الموقع يجب أن يكون رابطًا من خرائط قوقل أو خرائط آبل" }];
    }
    return [];
  }

  // Every problem with the answers as they stand, each on its field (request_draft_rules.dart, the app's 0e727bc7). The
  // site has no copy step yet («اطلب هذا»), so no gallery is uncopied and a photo's upload is not read here.
  const problems: RequestProblem[] = [
    ...requestProblems({
      spec, scope, specs, cityChosen: !!city && isPlace(city), lat, lng, budgetMin, budgetMax, trades: services, details,
      sitePhotos: images.map((url) => ({ url, uploadId: null })), inspiration: [], creating: !existing,
      rejects: rejectionReason,
    }),
    ...linkProblems(),
  ];
  const stepOf = (p: RequestProblem) => requestProblemStep(p, spec, scope);
  /** In the order the form asks, first step first (a stable sort keeps each step's own order). */
  const inOrder = (ps: RequestProblem[]) => [...ps].sort((a, b) => stepOf(a) - stepOf(b));

  /** What the field a problem is about holds now: a server problem stands while this is unchanged. */
  function snapshotOf(p: RequestProblem): string {
    switch (p.field) {
      case "type": return typeKey;
      case "scope": return scope;
      case "spec": return JSON.stringify((p.specKey ? specs[p.specKey] : specs) ?? null);
      case "city": return city;
      case "pin": return `${lat},${lng}|${locationUrl}`;
      case "budgetMin":
      case "budgetMax": return `${budgetMin}|${budgetMax}`;
      case "trades": return services.join("|");
      case "details": return details.trim();
      case "sitePhotos": return images.join("|");
      default: return "";
    }
  }

  // The problems drawn: the answers' own once the form was tried, and the server's that still stand.
  const drawn = tried ? [...problems] : [];
  for (const s of serverProblems) {
    if (snapshotOf(s.problem) === s.snapshot && !drawn.some((p) => sameProblem(p, s.problem))) drawn.push(s.problem);
  }
  const shown = inOrder(drawn);
  const redSteps = new Set(shown.map(stepOf));
  const said = (frame: string) => shown.filter((p) => problemFrame(p) === frame).map((p) => p.message);
  const frameRef = (frame: string) => (el: HTMLElement | null) => {
    if (el) frames.current.set(frame, el);
    else frames.current.delete(frame);
  };

  /** Takes the customer to a problem's field: scrolled into view, shaken once (transform only; none when motion is
   *  reduced), and the cursor in it when it takes text — the app's _reveal. */
  function reveal(p: RequestProblem) {
    const el = frames.current.get(problemFrame(p));
    if (!el) return;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    const input = p.field === "details" ? detailsInput.current
      : p.field === "budgetMin" ? budgetMinInput.current
      : p.field === "budgetMax" ? budgetMaxInput.current : null;
    input?.focus({ preventScroll: true });
    if (reduced) return;
    // After the scroll has carried the field into view, so the shake is seen.
    window.setTimeout(() => {
      animate(el, { x: [0, -8, 8, -6, 6, -3, 3, 0] }, { duration: seconds(MEDIUM * 2), ease: "easeInOut" });
    }, MEDIUM);
  }

  /** Section numbers shift so the form never shows «١ ٢ ٤ ٥». */
  const AR = ["١", "٢", "٣", "٤", "٥", "٦"];
  let numbered = 0;
  const stepNo = () => AR[numbered++] ?? "";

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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Here and not only on `disabled`: a fast double-tap's second event fires
    // before React has re-rendered the button.
    if (busy || isSent) return;
    // A photo joins the gallery only once its upload is done, so a save sent now would go without it: nothing is sent,
    // and the line beside the send says to wait («انتظر حتى يكتمل رفع الصور ثم انشر طلبك»), until the last photo lands.
    if (wait.holds()) return;
    // Every step's problems from now on, drawn on their fields and listed above the form; the server's of the last save
    // are asked again. A new list each time, so the form draws again even when nothing else changed.
    setTried(true);
    setServerProblems([]);
    setError("");
    const now = inOrder(problems);
    if (now.length > 0) {
      reveal(now[0]);
      return;
    }
    if (!spec || !scope) return;
    // Only what this type and scope ask: another type's answers stay in the form for a customer who goes back to them,
    // and never reach the server, which counts them against its ceiling.
    const sent = requestSpecsToSend(spec, scope, specs);
    const specProblem = validateProjectSpecs(spec, scope, sent);
    if (specProblem) {
      setError(specProblem);
      return;
    }
    setBusy(true);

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

      const fields: RequestFields = {
        typeKey: spec.key, scope, specs: sent, city, locationUrl, lat, lng, budgetMin, budgetMax, services, isUrgent,
        details, photos: images.map((url) => ({ url, uploadId: uploads.current.get(url) ?? null })),
      };
      const done = existing ? await engine.save(existing, fields, owner, kept) : await engine.publish(fields, owner);
      if (!done.ok) {
        // Each problem the server named, on its field, kept until that field changes; when it named none, the line.
        const named = done.refusal ? problemsFromApi(done.refusal) : [];
        setServerProblems(named.map((p) => ({ problem: p, snapshot: snapshotOf(p) })));
        setError(named.length > 0 ? "" : done.message);
        if (named.length > 0) reveal(inOrder(named)[0]);
        else window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
        return;
      }
      clearRequestDraft(phone);
      router.push(engine.landing);
      setIsSent(true);
      router.refresh();
    } catch {
      // The engine itself did not arrive (its chunk failed to load): nothing was written.
      setError("تعذّر الحفظ، حاول مرة أخرى.");
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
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
      <Framed key={`${typeKey}|${scope}|${f.key}`} said={said(`spec:${f.key}`)} frameRef={frameRef(`spec:${f.key}`)}>
        <SpecInput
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
      </Framed>
    ));

  return (
    <form onSubmit={submit} className="space-y-10">
      <ProblemList shown={shown} stepOf={stepOf} busy={busy} onPick={reveal} />
      {draftRestored && !error && shown.length === 0 && (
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
      {error && shown.length === 0 && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {/* ١ — what kind of work, and what the contract covers */}
      <section>
        <StepHeading n={stepNo()} red={redSteps.has(0)}>نوع المشروع</StepHeading>

        <Framed said={said("type")} frameRef={frameRef("type")}>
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
        </Framed>

        {spec && (
          <Framed said={said("scope")} frameRef={frameRef("scope")}>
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
          </Framed>
        )}
      </section>

      {/* ٢ — the work itself */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()} red={redSteps.has(1)}>{sections[0].title}</StepHeading>
          <div className="mt-4 space-y-4">{specSection(0)}</div>
        </section>
      )}

      {/* ٣ — where it is, and how to reach it */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()} red={redSteps.has(2)}>{sections[1].title}</StepHeading>

          <Framed said={said("city")} frameRef={frameRef("city")}>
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
          </Framed>

          {/* The app's map (the owner, 6 Nov: "make it like publish a property where they pick the location then
              mapbox"): a pin, optional; the camera follows the city above, which stays the step's own field, so a
              place Mapbox names is not taken for it. The pasted link is kept as an option below. */}
          <Framed said={said("pin")} frameRef={frameRef("pin")}>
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
          </Framed>

          <p className="mt-6 text-sm text-ink-faint">
            ما تراه صور المخططات لا يُظهر ممراً ضيقاً ولا دوراً بلا مصعد.
          </p>
          <div className="mt-3 space-y-4">{specSection(1)}</div>
        </section>
      )}

      {/* ٤ — when */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()} red={redSteps.has(3)}>{sections[2].title}</StepHeading>
          <div className="mt-4 space-y-4">{specSection(2)}</div>
        </section>
      )}

      {/* ٥ — the contract, the money, and who it reaches */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()} red={redSteps.has(4)}>التعاقد والميزانية</StepHeading>
          <div className="mt-4 space-y-4">{specSection(3)}</div>

          <Framed said={said("budget")} frameRef={frameRef("budget")}>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Field label="الميزانية من">
              <input
                ref={budgetMinInput}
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
                ref={budgetMaxInput}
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
          </Framed>
          <p className="mt-1 text-sm text-ink-faint">
            اختياري — نطاق تقريبي يكفي، و«غير محدد» أصدق من رقم مخترع.
          </p>

          <Framed said={said("trades")} frameRef={frameRef("trades")}>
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
          </Framed>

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
          <StepHeading n={stepNo()} red={redSteps.has(5)}>الوصف والصور</StepHeading>

          <Framed said={said("details")} frameRef={frameRef("details")}>
          <div className="mt-4">
            <Field label="اشرح المطلوب بكلماتك" required>
              {/* Cut at the server's ceiling in its unit, code points (the app's CodePointLimit): maxLength counts
                  UTF-16 units, which an emoji is two of. */}
              <textarea
                ref={detailsInput}
                className={input}
                rows={6}
                value={details}
                disabled={busy}
                placeholder="مثال: ترميم حمامين في شقة مسكونة، مع تغيير السباكة بالكامل…"
                onChange={(e) => setDetails(cutDetails(e.target.value))}
              />
              <span className="mt-1 block text-sm text-ink-faint">
                الأسئلة السابقة غطّت الأرقام — هنا ما لا تلتقطه خانة.
              </span>
            </Field>
          </div>
          </Framed>

          <Framed said={said("sitePhotos")} frameRef={frameRef("sitePhotos")}>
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
              onUploadingChanged={wait.reporter("sitePhotos")}
            />
          </div>
          </Framed>
        </section>
      )}

      <div className="space-y-3">
        <SendButton
          phase={sendPhase({ sent: isSent, busy, uploading: wait.uploading > 0 })}
          label={existing ? "حفظ التعديلات" : "أنشر طلبك"}
          busyLabel="جارٍ الحفظ…"
        />
        <UploadWaitLine said={wait.said} taps={wait.taps}>{UPLOAD_WAIT.request}</UploadWaitLine>
      </div>
    </form>
  );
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

/** A step's heading; its number turns red while the step holds a problem drawn (the app's step bar segment). */
function StepHeading({ n, red = false, children }: { n: string; red?: boolean; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 text-h3 font-bold text-ink">
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-full text-sm transition-colors duration-medium ${
          red ? "bg-red-600 text-white" : "bg-accent/10 text-accent"
        }`}
      >
        {n}
      </span>
      {children}
    </h2>
  );
}

/**
 * A field the form may find a problem in (the app's _framed): red, with its sentence sliding in under it, while it has
 * one. The tree is the same shape either way, so an input inside keeps its value and its cursor as it turns red or back,
 * and nothing moves under the customer's hand but the line itself.
 */
function Framed({
  said,
  frameRef,
  children,
}: {
  said: string[];
  frameRef: (el: HTMLElement | null) => void;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const red = said.length > 0;
  return (
    <div
      ref={frameRef}
      className={`-mx-2 rounded-2xl border-[1.5px] px-2 pb-2 transition-colors duration-medium ${
        red ? "border-red-600/80 bg-red-50/60" : "border-transparent"
      }`}
    >
      {children}
      <AnimatePresence initial={false}>
        {red && (
          <motion.p
            key="said"
            initial={reduced ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className="mt-2 flex items-start gap-1.5 text-sm leading-relaxed text-red-700"
          >
            <ProblemIcon />
            <span className="whitespace-pre-line">{said.join("\n")}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Every problem drawn, above the form, each a tap away from its field (the app's _summary): «يوجد خطآن — اضغط على أي
 * منها للانتقال إليه», then «الخطوة 5 · …» per row. It stays in sight under the header while the customer scrolls to fix
 * them, and leaves as the last is fixed.
 */
function ProblemList({
  shown,
  stepOf,
  busy,
  onPick,
}: {
  shown: RequestProblem[];
  stepOf: (p: RequestProblem) => number;
  busy: boolean;
  onPick: (p: RequestProblem) => void;
}) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {shown.length > 0 && (
        <motion.div
          key="problems"
          role="alert"
          initial={reduced ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
          className="sticky top-[calc(var(--header-h)+0.5rem)] z-20 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 shadow-soft backdrop-blur-md"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-red-700">
            <ProblemIcon />
            {problemsHead(shown.length)}
          </p>
          <ul className="mt-1 max-h-36 overflow-y-auto overscroll-contain">
            {shown.map((p, i) => (
              <motion.li
                key={`${problemFrame(p)}|${p.message}`}
                initial={reduced ? false : { opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: seconds(FAST), ease: EASE.enter, delay: seconds(staggerDelay(i)) }}
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onPick(p)}
                  className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm text-red-700 transition-colors duration-fast hover:bg-red-100 focus-visible:bg-red-100"
                >
                  <span className="flex-1">{problemRow(stepOf(p), p.message)}</span>
                  <span aria-hidden className="transition-transform duration-fast group-hover:-translate-x-1">←</span>
                </button>
              </motion.li>
            ))}
          </ul>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ProblemIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5h.01" strokeLinecap="round" />
    </svg>
  );
}
