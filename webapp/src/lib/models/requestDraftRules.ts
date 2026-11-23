// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «انشر مشروعك»: EVERY problem with a draft, each tied to the field it is about — the app's request_draft_rules.dart
 * (0e727bc7, the owner, 15 Nov 2026: «you have to be specific and show each error and when the error is tapped it
 * navigates to that field and the field should be red»). The bounds are the API's (request-routes.ts DRAFT_BODY), in
 * its unit: code points of the trimmed description. requestDraftRules.test.ts holds every sentence to the Dart.
 */
import type { ApiError } from "@/lib/api/client";
import { SIGN_IN_MESSAGES } from "@/lib/api/messages";
import { arabicCounted } from "@/lib/models/time";
import { answerMissing, hiddenFollowUp, validateSpecField, type SpecAnswers } from "@/lib/models/projectBrief";
import { fieldsFor, sectionsFor, type ProjectScope, type ProjectTypeSpec } from "@/lib/generated/projectSchema";

export const REQUEST_DETAILS_MIN_CHARS = 20;
export const REQUEST_DETAILS_MAX_CHARS = 4000;
export const REQUEST_DETAILS_MIN_WORDS = 3;
export const REQUEST_BUDGET_CEILING = 100000000;
export const REQUEST_MAX_TRADES = 5;
export const REQUEST_LAT = { min: 15, max: 33 } as const;
export const REQUEST_LNG = { min: 34, max: 56 } as const;
export const REQUEST_STEPS = 6;
/** The step (0-based) each catalogue section is asked on, in `sectionsFor`'s order. */
export const REQUEST_SECTION_STEPS = [1, 2, 3, 4] as const;
/** Each gallery's ceiling (the API's `maxItems: 6`). */
export const MAX_REQUEST_PHOTOS = 6;

/** What a problem is about; the two budgets share one frame on the screen. */
export type RequestField =
  | "type" | "scope" | "spec" | "city" | "pin" | "budgetMin" | "budgetMax" | "trades" | "details" | "sitePhotos"
  | "inspiration";

/** One thing wrong with the draft: which field (a catalogue question by its key), and the sentence under it. */
export interface RequestProblem {
  field: RequestField;
  message: string;
  specKey?: string | null;
}

const problem = (field: RequestField, message: string, specKey?: string): RequestProblem =>
  specKey === undefined ? { field, message } : { field, message, specKey };

/** The frame a problem turns red: one per field, the two budgets one row. */
export function problemFrame(p: RequestProblem): string {
  if (p.field === "spec") return `spec:${p.specKey ?? ""}`;
  if (p.field === "budgetMin" || p.field === "budgetMax") return "budget";
  return p.field;
}

export const sameProblem = (a: RequestProblem, b: RequestProblem): boolean =>
  a.field === b.field && (a.specKey ?? null) === (b.specKey ?? null) && a.message === b.message;

/** The step (0-based) a problem's field is asked on, for this type and scope. */
export function requestProblemStep(p: RequestProblem, spec: ProjectTypeSpec | undefined, scope: ProjectScope | ""): number {
  switch (p.field) {
    case "type":
    case "scope":
      return 0;
    case "spec": {
      if (spec && scope && p.specKey) {
        const sections = sectionsFor(spec, scope);
        for (let i = 0; i < sections.length; i++) {
          if (sections[i].fields.some((f) => f.key === p.specKey)) return REQUEST_SECTION_STEPS[i];
        }
      }
      return REQUEST_SECTION_STEPS[0];
    }
    case "city":
    case "pin":
      return 2;
    case "budgetMin":
    case "budgetMax":
    case "trades":
      return 4;
    default:
      return 5;
  }
}

/** The sentences, word for word the app's. */
export const REQUEST_PROBLEM = {
  pickType: "اختر نوع المشروع",
  pickScope: "اختر نطاق التعاقد",
  pickCity: "اختر مدينة المشروع",
  cityRefused: "المدينة غير مقبولة — اخترها من القائمة من جديد",
  pinRefused: "الموقع على الخريطة غير مقبول — أزل الدبوس أو ضعه داخل المملكة",
  budgetBackwards: "أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية",
  budgetMinTooBig: "أقل ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى",
  budgetMaxTooBig: "أعلى ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى",
  pickTrade: "اختر تخصصاً واحداً على الأقل ليصل طلبك للمقاولين",
  tooManyTrades: `التخصصات أكثر من المسموح — ${REQUEST_MAX_TRADES} كحد أقصى`,
  tradesRefused: "التخصصات غير مقبولة — اخترها من القائمة من جديد",
  detailsEmpty: "اكتب تفاصيل المشروع",
  detailsFewWords: "لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات",
  detailsShort: `تفاصيل المشروع قصيرة — اكتب ${REQUEST_DETAILS_MIN_CHARS} حرفًا على الأقل`,
  detailsLong: `تفاصيل المشروع أطول من المسموح — ${REQUEST_DETAILS_MAX_CHARS} حرف كحد أقصى`,
  detailsRefused: "تفاصيل المشروع غير مقبولة — راجع ما كتبته",
  sitePhotoNotUploaded: "تعذّر رفع صورة من صور الموقع — تحقق من الاتصال وأعد المحاولة، أو أزلها",
  inspirationNotUploaded: "تعذّر رفع صورة من الصور المرجعية — تحقق من الاتصال وأعد المحاولة، أو أزلها",
  sitePhotosRefused: "صور الموقع غير مقبولة — أزلها وأضفها من جديد",
  inspirationRefused: "الصور المرجعية غير مقبولة — أزلها وأضفها من جديد",
  tooManyPhotos: `الصور أكثر من المسموح — ${MAX_REQUEST_PHOTOS} كحد أقصى`,
  typeRefused: "نوع المشروع غير مقبول — اختره من القائمة من جديد",
  scopeRefused: "نطاق التعاقد غير مقبول — اختره من القائمة من جديد",
  specsRefused: "إجابات تفاصيل المشروع غير مقبولة — راجعها",
} as const;

/** Code points, the API's unit (ajv's `minLength`): a letter with its marks is more than one. */
export const codePoints = (text: string): number => [...text].length;

/** What is wrong with the description, or null: empty, under three words, under twenty code points (the count said,
 *  so the customer knows how far they are), or over four thousand. */
export function requestDetailsProblem(raw: string): string | null {
  const text = raw.trim();
  if (!text) return REQUEST_PROBLEM.detailsEmpty;
  if (text.split(/\s+/).filter(Boolean).length < REQUEST_DETAILS_MIN_WORDS) return REQUEST_PROBLEM.detailsFewWords;
  const chars = codePoints(text);
  if (chars < REQUEST_DETAILS_MIN_CHARS) return `${REQUEST_PROBLEM.detailsShort} (كتبت ${chars})`;
  if (chars > REQUEST_DETAILS_MAX_CHARS) return REQUEST_PROBLEM.detailsLong;
  return null;
}

/** The description cut at the API's ceiling in code points, so a pasted text never runs past what the server takes
 *  (the app's CodePointLimit). */
export const cutDetails = (text: string): string =>
  codePoints(text) > REQUEST_DETAILS_MAX_CHARS ? [...text].slice(0, REQUEST_DETAILS_MAX_CHARS).join("") : text;

/** The one rule no single field can see: a binding deadline on a job with no start date (`projectDeadlineProblem`). */
export function projectDeadlineProblem(specs: SpecAnswers): string | null {
  if (!answerMissing(specs.hardDeadline) && specs.startWindow === "غير محدد") return "حدد موعد البدء قبل تحديد موعد نهائي";
  return null;
}

/** The answers a submit sends: only the questions this type and scope ask, none left empty (another type's answers
 *  stay in the form for a customer who goes back, and never reach the server, which counts them against its ceiling).
 *  A follow-up (`whenTrue`) goes only while the question it follows is answered yes: one given before the customer
 *  changed the parent to no is not a fact about this project (572830dd). */
export function requestSpecsToSend(spec: ProjectTypeSpec, scope: ProjectScope, specs: SpecAnswers): SpecAnswers {
  const asked = new Set(fieldsFor(spec, scope).filter((f) => !hiddenFollowUp(f, specs)).map((f) => f.key));
  return Object.fromEntries(Object.entries(specs).filter(([k, v]) => asked.has(k) && !answerMissing(v)));
}

/** A photo as the form holds it: its address, and the upload behind it when there is one. */
export interface DraftPhoto {
  url: string;
  uploadId: string | null;
}

/** `num.tryParse(s.trim()) ?? 0`. */
const budget = (s: string): number => {
  const t = s.trim();
  const n = Number(t);
  return t && Number.isFinite(n) ? n : 0;
};

/**
 * Every problem with the draft, in the order the form asks its questions (`requestProblems`). [rejects] is the content
 * filter. A create keeps a photo only by its upload, so a photo held by its address alone is a problem only in a
 * gallery whose copy failed at the last publish ([uncopied]).
 */
export function requestProblems(d: {
  spec: ProjectTypeSpec | undefined;
  scope: ProjectScope | "";
  specs: SpecAnswers;
  cityChosen: boolean;
  lat: number | null;
  lng: number | null;
  budgetMin: string;
  budgetMax: string;
  trades: readonly string[];
  details: string;
  sitePhotos: readonly DraftPhoto[];
  inspiration: readonly DraftPhoto[];
  creating: boolean;
  uncopied?: ReadonlySet<RequestField>;
  rejects: (text: string) => string | null;
}): RequestProblem[] {
  const out: RequestProblem[] = [];
  const { spec, scope, specs } = d;
  const scoped = !!spec && !!scope && spec.scopes.includes(scope);

  if (!spec) out.push(problem("type", REQUEST_PROBLEM.pickType));
  else if (!scoped) out.push(problem("scope", REQUEST_PROBLEM.pickScope));

  if (spec && scope && scoped) {
    const asked = new Set(fieldsFor(spec, scope).map((f) => f.key));
    for (const section of sectionsFor(spec, scope)) {
      for (const field of section.fields) {
        // A follow-up the form does not draw holds no problem the customer could see or fix (`_hiddenFollowUp`).
        if (hiddenFollowUp(field, specs)) continue;
        const value = specs[field.key];
        let said = validateSpecField(field, value, { allowOther: true });
        if (said === null && typeof value === "string") {
          const rude = d.rejects(value);
          if (rude !== null) said = `${field.label}: ${rude}`;
        }
        if (said === null && Array.isArray(value)) {
          const rude = value.map((v) => (typeof v === "string" ? d.rejects(v) : null)).find((r) => r !== null);
          if (rude) said = `${field.label}: ${rude}`;
        }
        if (said !== null) out.push(problem("spec", said, field.key));
      }
    }
    const deadline = projectDeadlineProblem(specs);
    if (deadline !== null) {
      const key = asked.has("hardDeadline") ? "hardDeadline" : "startWindow";
      if (asked.has(key) && !out.some((p) => p.specKey === key)) out.push(problem("spec", deadline, key));
    }
  }

  if (!d.cityChosen) out.push(problem("city", REQUEST_PROBLEM.pickCity));
  const outside =
    (d.lat !== null && (d.lat < REQUEST_LAT.min || d.lat > REQUEST_LAT.max)) ||
    (d.lng !== null && (d.lng < REQUEST_LNG.min || d.lng > REQUEST_LNG.max)) ||
    (d.lat === null) !== (d.lng === null);
  if (outside) out.push(problem("pin", REQUEST_PROBLEM.pinRefused));

  const min = budget(d.budgetMin);
  const max = budget(d.budgetMax);
  if (min > REQUEST_BUDGET_CEILING) out.push(problem("budgetMin", REQUEST_PROBLEM.budgetMinTooBig));
  if (max > REQUEST_BUDGET_CEILING) out.push(problem("budgetMax", REQUEST_PROBLEM.budgetMaxTooBig));
  // Caught rather than swapped silently: a customer who typed 500,000 then 300,000 meant something.
  if (min > 0 && max > 0 && min > max && min <= REQUEST_BUDGET_CEILING && max <= REQUEST_BUDGET_CEILING) {
    out.push(problem("budgetMin", REQUEST_PROBLEM.budgetBackwards));
  }
  if (d.trades.length === 0) out.push(problem("trades", REQUEST_PROBLEM.pickTrade));
  else if (d.trades.length > REQUEST_MAX_TRADES) out.push(problem("trades", REQUEST_PROBLEM.tooManyTrades));

  const details = requestDetailsProblem(d.details) ?? d.rejects(d.details.trim());
  if (details !== null) out.push(problem("details", details));
  const unsent = (p: DraftPhoto) => !p.uploadId;
  const gallery = (photos: readonly DraftPhoto[], field: "sitePhotos" | "inspiration", notUploaded: string) => {
    if (photos.length > MAX_REQUEST_PHOTOS) out.push(problem(field, REQUEST_PROBLEM.tooManyPhotos));
    else if (d.creating && d.uncopied?.has(field) && photos.some(unsent)) out.push(problem(field, notUploaded));
  };
  gallery(d.sitePhotos, "sitePhotos", REQUEST_PROBLEM.sitePhotoNotUploaded);
  gallery(d.inspiration, "inspiration", REQUEST_PROBLEM.inspirationNotUploaded);
  return out;
}

/** The field a property of the API's draft body is, by its name (an issue's path, or the refusal's `field`). */
function fieldOfApiName(name: string): RequestField | null {
  if (name.startsWith("inspiration")) return "inspiration";
  const named: Record<string, RequestField> = {
    details: "details", cityId: "city", districtId: "city", lat: "pin", lng: "pin", locationUrl: "pin",
    budgetMin: "budgetMin", budgetMax: "budgetMax", tradeIds: "trades", specs: "spec", siteUploadIds: "sitePhotos",
    sitePhotos: "sitePhotos", projectTypeKey: "type", contractScope: "scope",
  };
  return Object.hasOwn(named, name) ? named[name] : null;
}

/** What a 400's issue means, for the field it names, in the form's words. */
function issueSentence(field: RequestField, said: string): string {
  const more = said.includes("more than");
  switch (field) {
    case "details":
      return said.includes("fewer than") ? REQUEST_PROBLEM.detailsShort : more ? REQUEST_PROBLEM.detailsLong : REQUEST_PROBLEM.detailsRefused;
    case "city": return REQUEST_PROBLEM.cityRefused;
    case "pin": return REQUEST_PROBLEM.pinRefused;
    case "budgetMin": return REQUEST_PROBLEM.budgetMinTooBig;
    case "budgetMax": return REQUEST_PROBLEM.budgetMaxTooBig;
    case "trades": return more ? REQUEST_PROBLEM.tooManyTrades : REQUEST_PROBLEM.tradesRefused;
    case "spec": return REQUEST_PROBLEM.specsRefused;
    case "sitePhotos": return more ? REQUEST_PROBLEM.tooManyPhotos : REQUEST_PROBLEM.sitePhotosRefused;
    case "inspiration": return more ? REQUEST_PROBLEM.tooManyPhotos : REQUEST_PROBLEM.inspirationRefused;
    case "type": return REQUEST_PROBLEM.typeRefused;
    default: return REQUEST_PROBLEM.scopeRefused;
  }
}

/** A refusal as the API sent it: its status, and its error with the `issues` a 400 carries. */
export interface RequestRefusal {
  status: number;
  error: ApiError & { issues?: unknown };
}

/**
 * The problems a refused save names, each on its field (`problemsFromApi`); empty when it names none (the network, a
 * duplicate, a body-level 400), which the form says in its own line. A 400 `validation_failed` carries ajv's issues
 * («/details must NOT have fewer than 20 characters»: the path's first segment is the field); a 409/422 its `field`
 * beside a reason the message table words.
 */
export function problemsFromApi(r: RequestRefusal): RequestProblem[] {
  const out: RequestProblem[] = [];
  const add = (p: RequestProblem) => {
    if (!out.some((q) => sameProblem(q, p))) out.push(p);
  };
  const e = r.error;
  if (r.status === 400 && e.code === "validation_failed") {
    for (const issue of Array.isArray(e.issues) ? e.issues : []) {
      const m = /^\/([A-Za-z]+)(\S*)\s+(.*)$/.exec(String(issue));
      const field = m ? fieldOfApiName(m[1]) : null;
      if (m && field) add(problem(field, issueSentence(field, m[3] ?? "")));
    }
    return out;
  }
  const field = typeof e.field === "string" && (r.status === 409 || r.status === 422) ? fieldOfApiName(e.field) : null;
  if (field) {
    const key = e.reason ?? e.code;
    add(problem(field, Object.hasOwn(SIGN_IN_MESSAGES, key) ? SIGN_IN_MESSAGES[key] : issueSentence(field, "")));
  }
  return out;
}

/** The list's head above the form: «يوجد خطأ واحد — اضغط عليه للانتقال إليه», «يوجد خطآن — اضغط على أي منها …». */
export function problemsHead(n: number): string {
  return n === 1
    ? "يوجد خطأ واحد — اضغط عليه للانتقال إليه"
    : `يوجد ${arabicCounted(n, ["خطأ", "خطآن", "أخطاء", "خطأً"])} — اضغط على أي منها للانتقال إليه`;
}

/** One row of the list: «الخطوة 5 · …», the step counted from one. */
export const problemRow = (step: number, message: string): string => `الخطوة ${step + 1} · ${message}`;
