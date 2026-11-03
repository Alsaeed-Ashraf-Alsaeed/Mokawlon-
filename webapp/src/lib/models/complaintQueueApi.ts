// منصة مقاولون — the complaints register on the new backend (W-12h): what a row shows, what a case's file shows, what a
// decision sends to the API's Q9 and what its answer means. ComplaintQueueApi draws these and decides nothing.
//
// The Firebase half (ComplaintQueue) is the model: each case with its number, category, status, appeals and clock, its
// parties, and — while it is open — the action taken (required), the text the complainant reads, and four moves; a
// closed case as its record. On the new backend the clock, the stage and the message to the complainant are the
// door's (Q9, 0328), and a case's text, timeline and files are its file (Q8), read when the moderator opens it: Q7's
// page carries none of them, so fifty rows are not fifty more reads.
import type { ApiResult } from "../api/client";
import {
  COMPLAINT_ACTION_LABEL, COMPLAINT_CATEGORY_SHORT, COMPLAINT_STATUSES, COMPLAINT_STATUS_LABEL, COMPLAINT_STATUS_MODERATOR_LABEL,
  asComplaintAction, asComplaintCategory, asComplaintStatus, type ComplaintAction, type ComplaintStatus,
} from "./complaint";
import { decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";

/** Which half of the register is read: Q7's `open` true, false, or absent for the whole. */
export type ComplaintView = "open" | "closed" | "all";
export const viewOpen = (v: ComplaintView): boolean | undefined => (v === "open" ? true : v === "closed" ? false : undefined);

/**
 * One case as the list draws it — not the sealed national id, which no route opens, nor any key or account id but the
 * party complained about's, which links their page.
 */
export interface ComplaintRowApi {
  caseNumber: string;
  category: string;
  status: string;
  statusLabel: string;
  isOpen: boolean;
  appealCount: number;
  /** The door's clock: its Arabic duration, overdue, paused while the complainant is asked. */
  clock: string;
  overdue: boolean;
  paused: boolean;
  registered: string;
  due: string;
  closed: string | null;
  subject: string;
  complainantName: string;
  complainantPhone: string;
  againstPhone: string | null;
  againstHref: string | null;
  stageCount: number;
  evidenceCount: number;
  lastAction: ComplaintAction;
  actionLabel: string;
  /** No live moderator without a connection to the case exists (0282): the register's deadlock. */
  stuck: boolean;
}

/** A Riyadh wall-clock stamp, minutes or the day, as the Firebase half prints the register's. */
const riyadh = (iso: string, to: 10 | 16): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() + 3 * 3600 * 1000).toISOString().slice(0, to).replace("T", " ");
};

export function complaintRow(c: {
  caseNumber: string; status: string; statusLabel: string; isOpen: boolean; category: string; subject: string;
  complainantName: string; complainantPhone: string; againstPhone: string; againstId: string | null; registeredAt: string;
  dueAt: string; closedAt: string | null; elapsedLabel: string; overdue: boolean; paused: boolean; lastAction: string;
  appealCount: number; evidenceCount: number; stageCount: number; stuck: boolean;
}): ComplaintRowApi {
  const action = asComplaintAction(c.lastAction);
  return {
    caseNumber: c.caseNumber,
    category: COMPLAINT_CATEGORY_SHORT[asComplaintCategory(c.category)],
    status: c.status,
    statusLabel: COMPLAINT_STATUS_MODERATOR_LABEL[asComplaintStatus(c.status)],
    isOpen: c.isOpen,
    appealCount: c.appealCount,
    clock: c.elapsedLabel,
    overdue: c.overdue,
    paused: c.paused,
    registered: riyadh(c.registeredAt, 16),
    due: riyadh(c.dueAt, 10),
    closed: c.closedAt === null ? null : riyadh(c.closedAt, 16),
    subject: c.subject,
    complainantName: c.complainantName,
    complainantPhone: c.complainantPhone,
    againstPhone: c.againstPhone.trim() || null,
    againstHref: c.againstId === null ? null : `/contractor/${encodeURIComponent(c.againstId)}`,
    stageCount: c.stageCount,
    evidenceCount: c.evidenceCount,
    lastAction: action,
    actionLabel: COMPLAINT_ACTION_LABEL[action],
    stuck: c.stuck,
  };
}

/** A case's file, read on demand (Q8): what the list does not carry. */
export interface CaseFileApi {
  details: string;
  email: string | null;
  reference: string | null;
  source: string;
  resolutionNote: string;
  timeline: { ordinal: number; at: string; statusLabel: string; actionLabel: string; note: string; public: boolean }[];
  /** Each completed file through Q8's door, a GET signed for five minutes; an unfinished upload has no address. */
  evidence: { ordinal: number; name: string; href: string | null }[];
}

export function caseFile(c: {
  caseNumber: string; details: string; reference: string; complainantEmail: string; source: string; resolutionNote: string;
  timeline: { ordinal: number; status: string; statusLabel: string; actionLabel: string; at: string; note: string; public: boolean }[];
  evidence: { ordinal: number; name: string; completed: boolean }[];
}): CaseFileApi {
  const n = encodeURIComponent(c.caseNumber);
  return {
    details: c.details,
    email: c.complainantEmail.trim() || null,
    reference: c.reference.trim() || null,
    source: c.source === "app" ? "التطبيق" : "الموقع",
    resolutionNote: c.resolutionNote,
    timeline: c.timeline.map((t) => ({
      ordinal: t.ordinal, at: riyadh(t.at, 16), statusLabel: moderatorWords(t.status, t.statusLabel), actionLabel: t.actionLabel, note: t.note,
      public: t.public,
    })),
    evidence: c.evidence.map((e) => ({
      ordinal: e.ordinal, name: e.name, href: e.completed ? `/api/v1/admin/complaints/${n}/evidence/${e.ordinal}` : null,
    })),
  };
}

/**
 * A stage's status as a moderator reads it: the server's own words (its `label_ar`), but for a state given moderator's
 * words of its own, which name the complainant where the server's address them (the app's
 * ComplaintStatus.moderatorWords, rev22's N-1). Asked of the map the chip reads, so a state given words there reaches
 * the timeline too, and a status the map does not hold keeps the server's (rev11's PC-a).
 */
export function moderatorWords(status: string, serverLabel: string): string {
  if (!(COMPLAINT_STATUSES as readonly string[]).includes(status)) return serverLabel;
  const s = status as ComplaintStatus;
  return COMPLAINT_STATUS_MODERATOR_LABEL[s] !== COMPLAINT_STATUS_LABEL[s] ? COMPLAINT_STATUS_MODERATOR_LABEL[s] : serverLabel;
}

/** A count in Arabic, as the number agrees: one and two by their own words, three to ten with the plural, eleven up with the singular (rev22's N-2, the app's arabicCount). */
export function arabicCount(n: number, w: { one: string; two: string; few: string; many: string }): string {
  if (n === 1) return w.one;
  if (n === 2) return w.two;
  if (n >= 3 && n <= 10) return `${n} ${w.few}`;
  return `${n} ${w.many}`;
}

/** «السجل» on a row: its stages, and its files when there are any — Q7's count, which includes an upload not yet completed. The app's complaintRecord. */
export function complaintRecord(stages: number, files: number): string {
  const said = arabicCount(stages, { one: "مرحلة واحدة", two: "مرحلتان", few: "مراحل", many: "مرحلة" });
  if (files <= 0) return said;
  return `${said} · ${arabicCount(files, { one: "مرفق واحد", two: "مرفقان", few: "مرفقات", many: "مرفقًا" })}`;
}

/** Q9's note: its route's cap and its column's, as the Firebase half cuts it. */
export const COMPLAINT_NOTE_MAX = 1000;

/** The register's sentences: the Firebase half's, word for word, and this half's own where that half has none. */
export const COMPLAINT_QUEUE_COPY = {
  emptyOpen: "لا توجد شكاوى مفتوحة",
  emptyClosed: "لم تُغلق أي شكوى بعد",
  emptyAll: "لا توجد شكاوى في السجل",
  actionLabel: "الإجراء المتخذ",
  noteLabel: "ما يُسجَّل في السجل ويصل لمقدم الشكوى",
  notePlaceholder: "يظهر هذا النص لمقدم الشكوى ويصله في رسالة على جواله.",
  start: "بدء المعالجة",
  askComplainant: "طلب إيضاح",
  resolve: "تمت المعالجة",
  reject: "إغلاق دون إجراء",
  needsNote: "اكتب سبب الإغلاق في خانة «ما يُسجَّل في السجل» أعلاه — لا تُغلق شكوى دون تسجيل النتيجة.",
  needsAction: "اختر «الإجراء المتخذ» من القائمة أعلاه أولاً. اللائحة تلزم السجل بتسجيل الإجراء الذي تم بشأن الشكوى، والحالة وحدها ليست إجراءً.",
  needsAsk: "اكتب ما تطلبه من مقدم الشكوى في الخانة أعلاه — يصله النص كما هو.",
  failed: "تعذر حفظ القرار. تأكد من اتصالك ثم حاول مرة أخرى.",
  paused: "المدة متوقفة — بانتظار مقدم الشكوى",
  overdue: " · تجاوزت الموعد",
  // This half's own, for what only the new backend knows or refuses.
  openFile: "ملف الشكوى",
  fileFailed: "تعذر تحميل ملف الشكوى، حاول مرة أخرى.",
  internal: "داخلي",
  unfinished: "لم يكتمل رفعه",
  stuck: "⚠ لا يوجد مشرف بلا صلة بطرفي هذه الشكوى — يجوز لك البت فيها رغم صلتك، ويُسجَّل ذلك في الملف",
  routed: "لا يمكنك البت في هذه الشكوى لصلتك بأحد طرفيها — يبت فيها مشرف آخر",
  closed: "أُغلقت هذه الشكوى قبل قرارك — لا يُتخذ قرار في شكوى مغلقة",
  gone: "لا توجد شكوى بهذا الرقم",
  next: "الصفحة التالية",
  first: "أول القائمة",
} as const;

export type MoveStatus = "inReview" | "awaitingComplainant" | "resolved" | "rejected";

/**
 * Q9's body, or the sentence that stops it — the Firebase half's three rules, which the published procedure states: a
 * closure records its outcome, every move names its action, and a request to the complainant says what is asked. The
 * note sent is the box's text (cut at 1000); an empty box sends none, and the door then keeps the note the
 * complainant has been reading.
 */
export function complaintDecisionBody(
  status: MoveStatus, action: ComplaintAction, note: string,
): { ok: true; body: { status: MoveStatus; action: ComplaintAction; note: string | null } } | { ok: false; message: string } {
  const text = decisionNote(note, COMPLAINT_NOTE_MAX);
  if ((status === "resolved" || status === "rejected") && text === null) return { ok: false, message: COMPLAINT_QUEUE_COPY.needsNote };
  if (action === "none") return { ok: false, message: COMPLAINT_QUEUE_COPY.needsAction };
  if (status === "awaitingComplainant" && text === null) return { ok: false, message: COMPLAINT_QUEUE_COPY.needsAsk };
  return { ok: true, body: { status, action, note: text } };
}

/** What Q9's answer means: the shared rules, and the two conflicts only this register makes. */
export type ComplaintDecided = Decided | { kind: "routed"; message: string } | { kind: "closed"; message: string };

/**
 * Q9's answer. 409 `routed`: a moderator with a connection to the case, and the row stays for another. 409 `closed`:
 * the case was closed since the page was read (by another moderator, or withdrawn by its complainant), and no decision
 * reopens it or answers it again (0352); the row is read again and drawn as it now stands. Else shared.
 */
export function complaintDecisionAnswered(r: ApiResult<unknown>): ComplaintDecided {
  if (!r.ok && r.error.code === "conflict" && r.error.reason === "routed") return { kind: "routed", message: COMPLAINT_QUEUE_COPY.routed };
  if (!r.ok && r.error.code === "conflict" && r.error.reason === "closed") return { kind: "closed", message: COMPLAINT_QUEUE_COPY.closed };
  return answered(r, { gone: COMPLAINT_QUEUE_COPY.gone, failed: COMPLAINT_QUEUE_COPY.failed });
}

/** What the read before a file means: open it, or not and why. */
export type EvidenceRead = { kind: "open" } | { kind: "stepUp" } | { kind: "gone"; message: string } | { kind: "failed"; message: string };

/**
 * Q8 read again before one of the case's files is opened: through the door, so a token that lapsed while the file sat
 * open is renewed there, where the tab's own navigation to Q8's file door could not renew it. The file still finished
 * on the case, opened; not there now, the file sentence; the case gone, gone; the step-up, read again.
 */
export function evidenceReadAnswered(r: ApiResult<{ evidence: { ordinal: number; completed: boolean }[] }>, ordinal: number): EvidenceRead {
  if (r.ok) {
    return r.data.evidence.some((e) => e.ordinal === ordinal && e.completed) ? { kind: "open" } : { kind: "failed", message: COMPLAINT_QUEUE_COPY.fileFailed };
  }
  const out = answered(r, { gone: COMPLAINT_QUEUE_COPY.gone, failed: COMPLAINT_QUEUE_COPY.fileFailed });
  return out.kind === "decided" ? { kind: "open" } : out;
}
