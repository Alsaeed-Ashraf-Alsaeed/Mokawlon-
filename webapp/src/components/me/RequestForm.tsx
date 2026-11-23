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
import { SENT_TOAST } from "@/lib/models/sendWords";
import { toast } from "@/components/ui/toastStore";
import { UPLOAD_WAIT, useUploadWait } from "@/lib/uploadWait";
import { SpecInput, type SpecValue } from "@/components/catalogue/SpecInput";
import { isPlace } from "@/lib/cities";
import { PlaceCascade } from "@/components/properties/PlaceCascade";
import { LocationPicker } from "@/components/map/LocationPicker";
import { REQUEST_PIN_COPY as PIN } from "@/lib/models/requestPin";
import { OFFERS_BEFORE_EDIT_TITLE, offersBeforeEditLine } from "@/lib/models/offersBeforeEdit";
import { hiddenFollowUp, validateProjectSpecs } from "@/lib/models/projectBrief";
import { rejectionReason } from "@/lib/moderation/contentFilter";
import { REJECTED_EDIT, REPLACE_SENT_LINE, editSavedLine, reasonOf, requestDoneFace, requestSendLabel, resubmits, sendOnceLine } from "@/lib/models/requestRejectedEdit";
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
import { tradesFromSaved, tradesOnTypeChange } from "@/lib/models/tradesFollowType";
import { loadRequestEngine } from "./requestChoice";
import { copyUnsent, fetchPhotoForCopy, type CopyGallery, type HeldPhoto } from "@/lib/photoCopy";
import { INSPIRATION_LABEL, inspirationHint, type RequestStart } from "@/lib/models/requestStart";
import type { RequestFields, RequestKept, RequestOwner } from "./requestEngine";
import {
  PROJECT_SCOPE_HINT,
  PROJECT_SCOPE_LABEL,
  PROJECT_TYPES,
  projectScopeFrom,
  sectionsFor,
  type ProjectFamily,
  type ProjectScope,
  type SpecSection,
} from "@/lib/generated/projectSchema";
import { TAP_BAND } from "@/components/tapBand";
import { searchProjectTypes } from "@/lib/models/projectTypeSearch";
import { TYPE_STEP, typeCardHint, typesShown } from "@/lib/models/requestTypeStep";
import { ChoiceCards, FamilyTiles, StepLabel, TypeSearch } from "./RequestTypePicker";
import { requireNafath } from "@/components/me/nafath/requireNafath";

const MAX_TRADES = 5;

/** What the photographs' label says after the cap (request_form_page.dart, 0511): a contractor who sees the site prices it; one who does
 *  not writes «السعر بعد المعاينة». The «أضف صور الموقع» card on a posted project said it before; the post form says it now. */
export const PHOTOS_NOW_HINT = "أضف صور الموقع الآن: المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب «السعر بعد المعاينة»";

/** The type a key names, or none: a key read back from a draft is the browser's, not the catalogue's. */
const typeOf = (key: string) => (Object.hasOwn(PROJECT_TYPES, key) ? PROJECT_TYPES[key] : undefined);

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
 * Three entry points, one component: `/me/requests/new`, the public funnel
 * (`/request-quote`, which signs a visitor in and then draws THIS form: the full brief is taken before the one send, as the app's
 * form takes it, 0511), and `/me/requests/[date]/edit` — «عدّل وأعد الإرسال», the edit of a project a moderator refused or took
 * down, whose save makes a NEW project and deletes the old one. A second form would be a second write path for one document, and two
 * write paths are how the phone and the browser come to disagree about what they are storing.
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
  start = null,
  homeCity = null,
  budget = null,
  takenDown = false,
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
  /** A new project reached from an idea or a book (the app's initialDetails, initialServices, initialInspiration and
   *  inspirationSource): what it opens with. */
  start?: RequestStart | null;
  /** The customer's own city (readMe's): a new project opens on it when it is a place, as the app's form opens on
   *  `user.location`. */
  homeCity?: string | null;
  /** A budget the page was opened with (the funnel's `?min` and `?max`): a new project opens on it, as on any answered field; zero is
   *  unstated, and stays unstated. None for an edit, which opens on its own. */
  budget?: { min: number; max: number } | null;
  /** An edit of a project a report's takedown hid (0384, 0511): it resubmits as a refusal's does, on the takedown's own reason. */
  takenDown?: boolean;
}) {
  // What the edit's words ask of the project: its state as the form opened and whether a takedown hid it (the app's `existing.status`
  // and `existing.takenDown`); none for a new project.
  const editing = existing ? { status: existing.status, takenDown } : undefined;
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
  /** The city a new project opens on, and starts again on at «تجاهل»: the customer's own, when it is a place. */
  const openingCity = homeCity && isPlace(homeCity) ? homeCity : "";
  const [city, setCity] = useState(existing?.location ?? openingCity);
  // The pin: the one the edit read (`kept`), or none; the app's project form holds it the same way.
  const [lat, setLat] = useState<number | null>(kept?.lat ?? null);
  const [lng, setLng] = useState<number | null>(kept?.lng ?? null);
  const [locationUrl, setLocationUrl] = useState(existingLink ?? existing?.locationUrl ?? "");
  const [budgetMin, setBudgetMin] = useState(
    existing ? (existing.budgetMin > 0 ? String(existing.budgetMin) : "") : budget && budget.min > 0 ? String(budget.min) : "",
  );
  const [budgetMax, setBudgetMax] = useState(
    existing ? (existing.budgetMax > 0 ? String(existing.budgetMax) : "") : budget && budget.max > 0 ? String(budget.max) : "",
  );
  // Checked against the type, as the app's edit is (tradesFromSaved): the old form could save another type's trades.
  // A new one opens with what an idea or a book handed over, as the app's takes initialServices (at most five).
  const [services, setServices] = useState<string[]>(() =>
    existing
      ? tradesFromSaved({ saved: existing.services, type: typeOf(existing.projectType), max: MAX_TRADES })
      : (start?.services ?? []).slice(0, MAX_TRADES),
  );
  const [isUrgent, setIsUrgent] = useState(existing?.isUrgent ?? false);
  const [details, setDetails] = useState(existing?.serviceDetails ?? start?.details ?? "");
  const [images, setImages] = useState<string[]>(existing?.images ?? []);
  // The upload behind each photo sent, by its address: the new backend takes the upload, never an address from a
  // client (0235). Kept in the draft beside the photos, so a restored draft's photos still travel as theirs (W-2k).
  // The reference photos (the app's second gallery): an edit's as read, or what an idea or a book handed over.
  const [inspiration, setInspiration] = useState<string[]>(() =>
    existing ? (kept?.inspiration ?? []).map((p) => p.url) : (start?.inspiration ?? []).slice(0, MAX_REQUEST_IMAGES),
  );
  const [uploads, setUploads] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries((kept?.inspiration ?? []).flatMap((p) => (p.uploadId ? [[p.url, p.uploadId]] : []))),
    ...existingUploads,
  }));
  /** The galleries whose copy failed at the last publish (the app's _uncopied), cleared at each publish. */
  const [uncopied, setUncopied] = useState<ReadonlySet<CopyGallery>>(() => new Set());
  const [showAllTrades, setShowAllTrades] = useState(false);
  /** «ابحث عن الخدمة» on step 1 (the app's _typeSearch): while it holds a word, the found services replace the tiles. */
  const [typeQuery, setTypeQuery] = useState("");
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
  const formTop = useRef<HTMLFormElement>(null);

  /** «تجاهل» on the restored draft (the app's ad0b149d, _discardDraft): the form starts again as a new one, as it
   *  opens with no draft — what an idea or a book handed over included — and the draft is deleted. It used to hide
   *  the notice and keep every answer, so the next project went out with the last one's area, budget, trades, text
   *  and photographs (the app's walk, 8 Nov). */
  function startOver() {
    setDraftRestored(false);
    setError("");
    setTried(false);
    setServerProblems([]);
    setFamily("build");
    setTypeQuery("");
    setTypeKey("");
    setScope("");
    setSpecs({});
    setCity(openingCity);
    setLocationUrl("");
    setLat(null);
    setLng(null);
    setBudgetMin("");
    setBudgetMax("");
    setServices((start?.services ?? []).slice(0, MAX_TRADES));
    setIsUrgent(false);
    setDetails(start?.details ?? "");
    setImages([]);
    setInspiration((start?.inspiration ?? []).slice(0, MAX_REQUEST_IMAGES));
    setUploads({});
    setUncopied(new Set());
    clearRequestDraft(phone);
    // The app's step 0: back to the form's first question.
    formTop.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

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
    // Only a place: a draft with none leaves the city the form opened on, as the app's restore does.
    if (isPlace(str("city"))) setCity(str("city"));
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
    // As the app's draft: its reference photos replace what the form opened with (none, from a draft that has none).
    setInspiration(arr("inspiration").slice(0, MAX_REQUEST_IMAGES));
    if (d.imageUploads && typeof d.imageUploads === "object" && !Array.isArray(d.imageUploads)) {
      const fromDraft: Record<string, string> = {};
      for (const [url, id] of Object.entries(d.imageUploads as Record<string, unknown>)) {
        if (typeof id === "string" && id) fromDraft[url] = id;
      }
      setUploads((u) => ({ ...u, ...fromDraft }));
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
      budgetMin, budgetMax, services, isUrgent, details, images, inspiration,
      imageUploads: Object.fromEntries(
        Object.entries(uploads).filter(([url]) => images.includes(url) || inspiration.includes(url)),
      ),
    });
  }, [existing, phone, typeKey, scope, specs, city, locationUrl, lat, lng,
      budgetMin, budgetMax, services, isUrgent, details, images, inspiration, uploads]);

  const spec = typeKey ? PROJECT_TYPES[typeKey] : undefined;
  const sections = useMemo(
    () => (spec && scope ? sectionsFor(spec, scope) : []),
    [spec, scope],
  );

  /** A photo as the form holds it: its address, beside the upload behind it (none for one held by its address alone). */
  const held = (url: string): HeldPhoto => ({ url, uploadId: uploads[url] ?? null });
  type Galleries = { sitePhotos: HeldPhoto[]; inspiration: HeldPhoto[]; uncopied: ReadonlySet<CopyGallery> };
  /** Every problem with the answers as they stand, each on its field (request_draft_rules.dart, the app's 0e727bc7), the
   *  galleries as given: a photo held by its address alone is one only in a gallery whose copy failed (3947bb6e). */
  const problemsWith = (g: Galleries): RequestProblem[] => [
    ...requestProblems({
      spec, scope, specs, cityChosen: !!city && isPlace(city), lat, lng, budgetMin, budgetMax, trades: services, details,
      sitePhotos: g.sitePhotos, inspiration: g.inspiration, creating: !existing, uncopied: g.uncopied,
      rejects: rejectionReason,
    }),
  ];
  const problems = problemsWith({ sitePhotos: images.map(held), inspiration: inspiration.map(held), uncopied });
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
      case "inspiration": return inspiration.join("|");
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
    // The answers stay (the app's `_pickType` never touches `_specs`): a question two types share, «نوع المبنى» of a structure and of
    // a turnkey building, keeps what the customer chose, and the other type's own wait for him if he goes back to it. What is
    // drawn is the new type's questions, and what is sent is only theirs (requestSpecsToSend at the send).
    setScope((current) => {
      if (current && next.scopes.includes(current)) return current;
      return next.scopes.length === 1 ? next.scopes[0] : "";
    });
    // The trades follow the type, as the app's (tradesOnTypeChange): the old type's go, the new type's come, and any
    // added by hand stay first. Seeded, not forced: the customer edits them on the contract section. It also prevents
    // the empty list, which `onAskedServiceCreated` returns early on: a request published to nobody, silently.
    setServices((current) => tradesOnTypeChange({ current, from, to: next, max: MAX_TRADES }));
  }

  /** A service found by the search (the app's `_typeCard(withFamily: true)`): its family becomes the one shown and the
   *  search empties, so the customer lands on the tiles with the service picked among its own. */
  function pickFound(key: string) {
    const found = typeOf(key);
    if (!found) return;
    setFamily(found.family);
    setTypeQuery("");
    pickType(key);
  }

  const searching = typeQuery.trim() !== "";
  const found = useMemo(() => (searching ? searchProjectTypes(typeQuery) : []), [searching, typeQuery]);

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
    const id = sent.uploadId;
    if (id) setUploads((u) => ({ ...u, [sent.url]: id }));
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
    // A publish tries every copy again: the galleries' last failure is no problem until this one fails too.
    setUncopied(new Set());
    const now = inOrder(problemsWith({ sitePhotos: images.map(held), inspiration: inspiration.map(held), uncopied: new Set() }));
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
    // Asked before the save, as the app's page asks before its form opens: the save is what sends a refused project back, and a
    // read of the page that lands first (the project now waiting for review) must not change the word.
    const saidAfter = editSavedLine(editing);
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
      // Nafath before the write (requireNafath; 0498): a new project and an edit alike, the sheet over the form, which goes on
      // once verified. Closed unverified, nothing is sent and the form stays as it is.
      if (!(await requireNafath())) return;

      // A new project keeps a photo only by an upload of the customer's own: one carried in by its address (an idea's or
      // a book's, through «اطلب هذا», or an old draft's) is fetched and sent up as theirs first (the app's _copyUnsent,
      // 3947bb6e). One that cannot be keeps its place, turns its gallery red, and nothing is sent; an edit keeps its
      // photos by their addresses, as before.
      let sitePhotos = images.map(held);
      let references = inspiration.map(held);
      if (!existing) {
        const copied = await copyUnsent(
          { sitePhotos, inspiration: references },
          async (url) => engine.upload(await fetchPhotoForCopy(url)),
        );
        sitePhotos = copied.sitePhotos;
        references = copied.inspiration;
        const taken = [...sitePhotos, ...references].flatMap((p) => (p.uploadId ? [[p.url, p.uploadId] as const] : []));
        setUploads((u) => ({ ...u, ...Object.fromEntries(taken) }));
        setImages(sitePhotos.map((p) => p.url));
        setInspiration(references.map((p) => p.url));
        if (copied.uncopied.size > 0) {
          setUncopied(copied.uncopied);
          const named = inOrder(problemsWith({ sitePhotos, inspiration: references, uncopied: copied.uncopied }));
          if (named.length > 0) reveal(named[0]);
          return;
        }
      }

      const fields: RequestFields = {
        typeKey: spec.key, scope, specs: sent, city, locationUrl, lat, lng, budgetMin, budgetMax, services, isUrgent,
        details, photos: sitePhotos, inspiration: references,
      };
      const done = existing ? await engine.save(existing, fields, owner, kept) : await engine.publish(fields, owner);
      if (!done.ok) {
        // Each problem the server named, on its field, kept until that field changes; when it named none, the line.
        const named = done.refusal ? problemsFromApi(done.refusal) : [];
        setServerProblems(named.map((p) => ({ problem: p, snapshot: snapshotOf(p) })));
        setError(named.length > 0 ? "" : done.message);
        // A 409 reads the project again (it is not what the form held: the page draws what it is now, the sentence on a locked
        // one), never a 429 (a wait): the engine says which (`reread`).
        if (done.reread) router.refresh();
        if (named.length > 0) reveal(inOrder(named)[0]);
        else window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
        return;
      }
      clearRequestDraft(phone);
      // A new project says what became of it, in the site's toast as the app's showDoneToast after uploadAskedService; so does an
      // EDIT, in the words the app's project page and «مشاريعي» say once the form has saved (`editSavedLine`, 0511):
      // «أُعيد إرسال طلبك للمراجعة», always — the only edit there is makes a NEW project for the moderators — or «تم الإرسال» when the
      // save's answer never came and the replacement was READ to have gone through (`recovered`). Nothing is said when the save did not
      // land (the refusal's line above).
      if (!existing) toast(SENT_TOAST.request);
      else toast(done.recovered ? REPLACE_SENT_LINE : saidAfter);
      // An edit made a NEW project and deleted this one (0511): the page opens the id D4 answered, and «مشاريعي» reads again behind
      // it; a new project goes back to the list.
      router.push(existing && done.id ? `/me/requests/${encodeURIComponent(done.id)}` : engine.landing);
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

  /** A section's questions, each with its hint under its label (572830dd); a follow-up (`whenTrue`) only once the
   *  question it follows is answered «نعم», sliding in under it (the app's `_sectionFields`). */
  const specSection = (index: number) =>
    sections[index]?.fields.filter((f) => !hiddenFollowUp(f, specs)).map((f) => (
      <FollowUp key={`${typeKey}|${scope}|${f.key}`} on={!!f.whenTrue}>
      <Framed said={said(`spec:${f.key}`)} frameRef={frameRef(`spec:${f.key}`)}>
        <SpecInput
          field={f}
          value={specs[f.key]}
          disabled={busy}
          allowOther
          hint={f.hint}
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
      </FollowUp>
    ));

  return (
    <form ref={formTop} onSubmit={submit} className="scroll-mt-24 space-y-10">
      <ProblemList shown={shown} stepOf={stepOf} busy={busy} onPick={reveal} />
      {draftRestored && !error && shown.length === 0 && (
        <p
          className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted"
          style={{ animation: "enter-up var(--duration-medium) var(--ease-enter) both" }}
        >
          <span>استعدنا مسودة طلبك غير المنشور</span>
          <button
            type="button"
            onClick={startOver}
            className="shrink-0 rounded-lg px-2 py-1 font-semibold text-accent underline-offset-4 transition-colors duration-fast hover:bg-accent-soft hover:underline"
          >
            تجاهل
          </button>
        </p>
      )}
      {error && shown.length === 0 && (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      {/* ١ — what kind of work, and what the contract covers */}
      <section>
        {/* An edit of a project the moderators refused opens on their reason, at the top of the first step and on no later
            one (the app's `_rejectionReason`): what to change, before the questions that change it. */}
        {existing && resubmits(editing) && <RejectionReason text={reasonOf({ reviewNote: existing.reviewNote, takenDown })} />}
        <StepHeading n={stepNo()} red={redSteps.has(0)}>نوع المشروع</StepHeading>

        <StepLabel className="mt-4" label={TYPE_STEP.question} hint={TYPE_STEP.questionHint} />
        <TypeSearch className="mt-3" value={typeQuery} onChange={setTypeQuery} disabled={busy} />
        {!searching && (
          <>
            <FamilyTiles className="mt-4" family={family} onPick={setFamily} disabled={busy} />
            <StepLabel className="mt-6" label={TYPE_STEP.service} hint={TYPE_STEP.serviceHint} />
          </>
        )}
        <Framed said={said("type")} frameRef={frameRef("type")}>
          <div className="mt-3">
            <ChoiceCards
              label={TYPE_STEP.service}
              listKey={searching ? `q:${typeQuery.trim()}` : family}
              items={(searching ? found : typesShown(family, typeKey)).map((t) => ({
                key: t.key,
                label: t.label,
                hint: typeCardHint(t, searching),
              }))}
              picked={typeKey}
              disabled={busy}
              onPick={searching ? pickFound : pickType}
              empty={searching ? TYPE_STEP.searchEmpty : undefined}
            />
          </div>
        </Framed>

        {spec && (
          <Framed said={said("scope")} frameRef={frameRef("scope")}>
            <StepLabel className="mt-6" label={TYPE_STEP.scope} hint={TYPE_STEP.scopeHint} />
            <div className="mt-3">
              <ChoiceCards
                label={TYPE_STEP.scope}
                listKey={spec.key}
                columns={false}
                items={spec.scopes.map((s) => ({ key: s, label: PROJECT_SCOPE_LABEL[s], hint: PROJECT_SCOPE_HINT[s] }))}
                picked={scope}
                disabled={busy}
                onPick={(s) => setScope(s as ProjectScope)}
              />
            </div>
          </Framed>
        )}
      </section>

      {/* ٢ — the work itself */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()} red={redSteps.has(1)}>{sections[0].title}</StepHeading>
          <SectionHint section={sections[0]} />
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
              place Mapbox names is not taken for it. No pasted link (the owner, 10 Nov 2026: "google map link remove
              it"; the app's 00a0fd7f): one an old draft or an edited project carries is kept, not shown and not wiped,
              and refuses nothing — the customer can neither see nor fix it; mapsUrlOrEmpty cleans it on the way out. */}
          <Framed said={said("pin")} frameRef={frameRef("pin")}>
          <div className="mt-4">
            <p className="text-sm font-medium text-ink">{PIN.label}</p>
            <p className="mt-0.5 text-sm text-ink-faint">{PIN.hint}</p>
            <div className="mt-2">
              <LocationPicker
                lat={lat}
                lng={lng}
                city={city}
                // «المشروع», not «العقار»: the map's full-screen title and the hint in it name what the pin marks
                // (the app's request_form_page.dart `subject: 'المشروع'`, pathwalk F06).
                subject={PIN.subject}
                disabled={busy}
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
          </Framed>

          <StepLabel className="mt-6" label={TYPE_STEP.access} hint={TYPE_STEP.accessHint} />
          <div className="mt-3 space-y-4">{specSection(1)}</div>
        </section>
      )}

      {/* ٤ — when */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()} red={redSteps.has(3)}>{sections[2].title}</StepHeading>
          <SectionHint section={sections[2]} />
          <div className="mt-4 space-y-4">{specSection(2)}</div>
        </section>
      )}

      {/* ٥ — the contract, the money, and who it reaches */}
      {spec && scope && (
        <section>
          <StepHeading n={stepNo()} red={redSteps.has(4)}>التعاقد والميزانية</StepHeading>
          <SectionHint section={sections[3]} />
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
              التخصصات المطلوبة <span className="text-danger">*</span>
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
                      className={`${TAP_BAND} rounded-full px-4 py-2 text-sm font-medium transition-colors duration-fast ${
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
            {/* A 44px band over the 20px line for a phone's finger (TAP_BAND). It reaches 12px above the line, and the
                chips' bands 4px below theirs: 20px between them keeps the two apart. */}
            {!showAllTrades && (
              <button
                type="button"
                onClick={() => setShowAllTrades(true)}
                className={`${TAP_BAND} mt-5 text-sm text-accent underline`}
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
              // The hint of the card that used to sit on a posted project (0511): nobody edits a project after sending it, so the
              // photographs are asked for NOW, and said why — the app's label under «صور الموقع», word for word.
              hint={`اختياري وحتى ${MAX_REQUEST_IMAGES} — ${PHOTOS_NOW_HINT}`}
              upload={pickPhoto}
              onUploadingChanged={wait.reporter("sitePhotos")}
            />
          </div>
          </Framed>

          {/* The reference photos, drawn only while the gallery holds one (the app's `if (_inspiration.isNotEmpty)`):
              what an idea or a book handed over, or an edit's as read. */}
          {inspiration.length > 0 && (
            <Framed said={said("inspiration")} frameRef={frameRef("inspiration")}>
            <div className="mt-6">
              <span className="mb-2 block text-sm font-bold text-ink-muted">{INSPIRATION_LABEL}</span>
              <ImagePicker
                value={inspiration}
                onChange={setInspiration}
                max={MAX_REQUEST_IMAGES}
                disabled={busy}
                hint={inspirationHint(start?.source ?? null)}
                upload={pickPhoto}
                onUploadingChanged={wait.reporter("inspiration")}
              />
            </div>
            </Framed>
          )}
        </section>
      )}

      <div className="space-y-3">
        {/* Said before the send, so nobody is surprised that a sent project is not edited (0511; the app's last step: key
            request-send-once-note). On the edit of a refused or taken-down project it follows the line that says the save makes a
            NEW project and deletes this one. */}
        <p data-send-once-note="" className="text-center text-xs leading-relaxed text-ink-muted">
          {sendOnceLine(editing)}
        </p>
        <SendButton
          phase={sendPhase({ sent: isSent, busy, uploading: wait.uploading > 0 })}
          label={requestSendLabel(editing)}
          busyLabel="جارٍ الحفظ…"
          doneLabel={requestDoneFace(editing)}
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
        {required && <span className="text-danger"> *</span>}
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
          red ? "bg-danger text-white" : "bg-accent/10 text-accent"
        }`}
      >
        {n}
      </span>
      {children}
    </h2>
  );
}

/** The line under a generated step's heading: what it asks and why (the app's `_sectionHint`, 572830dd). */
function SectionHint({ section }: { section: SpecSection }) {
  return <p className="mt-2 text-sm leading-relaxed text-ink-faint">{section.hint}</p>;
}

/**
 * The moderator's reason on the edit of a refused or taken-down project (the app's `_rejectionReason`, key request-rejection-reason):
 * a red box headed «سبب الرفض» with their note word for word, trimmed — or «رُفض هذا المشروع دون ذكر سبب.» when none is on record,
 * or «أُخفي هذا المشروع بعد مراجعة بلاغ.» for a report's takedown (`reasonOf` chooses) — and what to do next. It comes in with V's `.rise-in` (CSS, so it is drawn before the script arrives). The note
 * is the moderator's own text: kept on its line breaks, never read as markup.
 */
function RejectionReason({ text }: { text: string }) {
  return (
    <div
      data-rejection-reason=""
      className="rise-in mb-6 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3.5"
    >
      <p className="flex items-center gap-2 text-sm font-bold text-danger">
        <ProblemIcon />
        {REJECTED_EDIT.title}
      </p>
      <p data-rejection-note="" className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-ink">
        {text}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">{REJECTED_EDIT.next}</p>
    </div>
  );
}

/** A follow-up question (`whenTrue`) comes in under the one it follows as that is answered «نعم»: faded and lifted in
 *  (V's `.rise-in`, CSS, so an edit's drawn follow-up shows before the script arrives), without the travel under
 *  reduced motion. Any other question is drawn as is. */
function FollowUp({ on, children }: { on: boolean; children: React.ReactNode }) {
  return on ? <div className="rise-in">{children}</div> : <>{children}</>;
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
        red ? "border-danger/80 bg-danger/5" : "border-transparent"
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
            className="mt-2 flex items-start gap-1.5 text-sm leading-relaxed text-danger"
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
          className="sticky top-[calc(var(--header-h)+0.5rem)] z-20 rounded-2xl border border-danger/30 bg-surface/90 px-4 py-3 shadow-soft backdrop-blur-md"
        >
          <p className="flex items-center gap-2 text-sm font-bold text-danger">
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
                  className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm text-danger transition-colors duration-fast hover:bg-danger/10 focus-visible:bg-danger/10"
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
