// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * The moderation queues.
 *
 * **Every function here checks `isModerator` itself.** The Admin SDK bypasses
 * `firestore.rules`, so `allow read: if isModerator()` on `reports` and
 * `verificationRequests` protects the phone app and protects nothing on this
 * side. Without these guards the queues would be world-readable — reports
 * carry the reporter's phone, and verification requests carry commercial
 * registration numbers keyed by contractor.
 *
 * They throw rather than returning empty. An empty queue and a refused one look
 * identical on screen, and "no reports" is a dangerous thing to show someone
 * who simply is not allowed to see them.
 */
import { adminDb } from "@/lib/firebase/admin";
import { isModerator } from "@/lib/auth/moderators";
import { currentSession } from "@/lib/auth/server";
import { asNum, asString } from "@/lib/models/parse";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

/**
 * How many rows one queue page holds.
 *
 * Exported because the pages compare against it: a queue that comes back full
 * has almost certainly been truncated, and `queueCounts` reports the true total
 * from a `count()` aggregation — so without saying so, the hub shows "128" above
 * a list of 100 and nothing on screen explains where the other 28 went.
 */
export const QUEUE_LIMIT = 100;

export class NotAModerator extends Error {
  constructor() {
    super("not_a_moderator");
  }
}

/**
 * Thrown when the number is right but the second factor is not.
 *
 * Separate from {@link NotAModerator} because the two need different screens:
 * one is "you are not allowed here", the other is "enter your code", and a
 * moderator shown the first when they meant the second will reasonably think
 * their access was removed.
 */
export class NeedsElevation extends Error {
  constructor() {
    super("elevation_required");
  }
}

/**
 * The guard, and it reads the session ITSELF rather than trusting the `viewer`
 * it was handed.
 *
 * The callers all pass the phone they got from `currentPhone()`, so today the
 * two agree — but a guard whose input is a parameter is a guard one careless
 * caller away from being passed a phone nobody verified, and this one stands in
 * front of complainants' national IDs and contractors' commercial
 * registrations. Re-deriving from the cookie costs one already-cached
 * verification and removes the question.
 *
 * `viewer` is still checked, so a page that thinks it is rendering for someone
 * else fails loudly instead of quietly showing them somebody else's queue.
 */
async function assertModerator(viewer: string | null): Promise<void> {
  const { phone, elevated } = await currentSession();
  if (!phone || !isModerator(phone) || phone !== viewer) {
    throw new NotAModerator();
  }
  // The second factor. `firestore.rules` requires it of the phone app; the
  // Admin SDK meets no rule, so it is required here by hand or /admin is the
  // way around it.
  if (!elevated) throw new NeedsElevation();
}

export interface ReportRow {
  id: string;
  reporterPhone: string;
  reportedPhone: string;
  kind: string;
  reason: string;
  details: string;
  contentId: string;
  contentSummary: string;
  status: string;
  createdAt: string;
  resolutionNote: string;
  resolvedBy: string;
}

export async function reports(
  viewer: string | null,
  status = "pending",
): Promise<ReportRow[]> {
  await assertModerator(viewer);
  if (!configured()) return [];
  // Ordered in the query, on the existing `(status ASC, createdAt DESC)` index.
  // An unordered `limit` is served in *document id* order, so sorting the
  // result afterwards — which is what this did — sorted an arbitrary slice: past
  // 100 pending reports, which ones a moderator could see had nothing to do
  // with when they arrived.
  const snap = await adminDb()
    .collection("reports")
    .where("status", "==", status)
    .orderBy("createdAt", "desc")
    .limit(QUEUE_LIMIT)
    .get();
  return snap.docs
    .map((d) => {
      const v = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        reporterPhone: asString(v.reporterPhone),
        reportedPhone: asString(v.reportedPhone),
        kind: asString(v.kind),
        reason: asString(v.reason),
        details: asString(v.details),
        contentId: asString(v.contentId),
        contentSummary: asString(v.contentSummary),
        status: asString(v.status) || "pending",
        createdAt: asString(v.createdAt),
        resolutionNote: asString(v.resolutionNote),
        resolvedBy: asString(v.resolvedBy),
      };
    });
}

export interface VerificationRow {
  contractorPhone: string;
  contractorName: string;
  document: string;
  documentNumber: string;
  submittedAt: string;
  documentPath: string;
  status: string;
  note: string;
  decidedBy: string;
}

export async function verificationQueue(
  viewer: string | null,
  status = "pending",
): Promise<VerificationRow[]> {
  await assertModerator(viewer);
  if (!configured()) return [];
  // Oldest first, on the existing `(status ASC, submittedAt ASC)` index — both
  // halves of that matter. Ordering in the query stops the page being an
  // arbitrary slice of document ids, and *ascending* is the right discipline for
  // a queue with a ceiling: when it truncates, what falls off the end is the
  // requests that arrived a minute ago, not the contractor who has been waiting
  // a fortnight.
  const snap = await adminDb()
    .collection("verificationRequests")
    .where("status", "==", status)
    .orderBy("submittedAt", "asc")
    .limit(QUEUE_LIMIT)
    .get();
  return snap.docs
    .map((d) => {
      const v = d.data() as Record<string, unknown>;
      return {
        contractorPhone: d.id,
        contractorName: asString(v.contractorName) || "مقاول",
        document: asString(v.document),
        documentNumber: asString(v.documentNumber),
        submittedAt: asString(v.submittedAt),
        // A storage path, not a URL. Rendering it needs the Storage SDK with a
        // live session — a download URL would carry a token that bypasses the
        // rule keeping these documents private.
        documentPath: asString(v.documentPath),
        status: asString(v.status) || "pending",
        note: asString(v.note),
        decidedBy: asString(v.decidedBy),
      };
    });
}

export interface ComplaintRow {
  /** The case number. It is also the document id — see `registerComplaint`. */
  caseNumber: string;
  createdAt: string;
  /** The committed closing date, five business days from registration. */
  dueAt: string;
  closedAt: string;
  status: string;
  category: string;
  subject: string;
  details: string;
  complainantName: string;
  complainantPhone: string;
  complainantEmail: string;
  complainantNationalId: string;
  againstPhone: string;
  reference: string;
  source: string;
  /** **الإجراءات التي تمت بشأنها** — the last action recorded on the case. */
  lastAction: string;
  resolutionNote: string;
  resolvedBy: string;
  resolvedAt: string;
  /** Milliseconds banked while the case waited on the complainant. */
  slaPausedMs: number;
  slaPausedSince: string;
  processingLabel: string;
  appealCount: number;
  evidenceCount: number;
  stages: number;
}

/**
 * The complaints register, for the moderator queue.
 *
 * `assertModerator` matters more here than anywhere else in this file. A
 * complaint carries the complainant's name, phone, email, sometimes their
 * national ID, and their account of a dispute with a named third party — and
 * unlike `reports`, whose subject is content already published on the
 * platform, none of this was ever public.
 *
 * Oldest first, like `verificationQueue` and for the same reason, sharpened by
 * a published commitment: the procedure promises closure within five business
 * days, so when the queue truncates what must fall off the end is today's
 * arrivals, never the case that has been open longest.
 *
 * The default is the **open** half of the register rather than one state. A
 * moderator working the queue needs `received` (not yet opened), `inReview`
 * (started), `awaitingComplainant` (blocked on them, clock paused) and
 * `appealed` (closed, then contested) in one list — those are the four states
 * the commitment is running against.
 */
/** The states in which a case is still ours to answer. */
export const OPEN_COMPLAINT_STATUSES = [
  "received",
  "inReview",
  "awaitingComplainant",
  "appealed",
];

/** The states in which it is finished — the closed half of the register. */
export const CLOSED_COMPLAINT_STATUSES = ["resolved", "rejected", "withdrawn"];

export async function complaints(
  viewer: string | null,
  statuses: string[] = OPEN_COMPLAINT_STATUSES,
  /**
   * Oldest first for the open queue, newest first for the closed one.
   *
   * The two views are read for opposite reasons. The open queue is work
   * against a five-business-day commitment, so the case waiting longest must
   * be the one that survives the page limit. The closed half is a record, and
   * what a person looks for in a record is what happened most recently.
   */
  direction: "asc" | "desc" = "asc",
): Promise<ComplaintRow[]> {
  await assertModerator(viewer);
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("complaints")
    // `in` takes up to 30 values; this passes at most seven.
    .where("status", "in", statuses)
    .orderBy("createdAt", direction)
    .limit(QUEUE_LIMIT)
    .get();
  return snap.docs.map((d) => {
    const v = d.data() as Record<string, unknown>;
    const timeline = Array.isArray(v.timeline) ? v.timeline : [];
    const evidence = Array.isArray(v.evidence) ? v.evidence : [];
    return {
      caseNumber: asString(v.caseNumber) || d.id,
      createdAt: asString(v.createdAt),
      dueAt: asString(v.dueAt),
      closedAt: asString(v.closedAt),
      status: asString(v.status) || "received",
      category: asString(v.category) || "other",
      subject: asString(v.subject),
      details: asString(v.details),
      complainantName: asString(v.complainantName),
      complainantPhone: asString(v.complainantPhone),
      complainantEmail: asString(v.complainantEmail),
      complainantNationalId: asString(v.complainantNationalId),
      againstPhone: asString(v.againstPhone),
      reference: asString(v.reference),
      source: asString(v.source) || "web",
      lastAction: asString(v.lastAction) || "none",
      resolutionNote: asString(v.resolutionNote),
      resolvedBy: asString(v.resolvedBy),
      resolvedAt: asString(v.resolvedAt),
      slaPausedMs: asNum(v.slaPausedMs),
      slaPausedSince: asString(v.slaPausedSince),
      processingLabel: asString(v.processingLabel),
      appealCount: asNum(v.appealCount),
      // Counts rather than contents. The triage screen needs to know a case
      // has six stages and two attachments; it does not need to ship the
      // complainant's documents into a list view.
      evidenceCount: evidence.length,
      stages: timeline.length,
      // Deliberately not mapped: `ip`, which is triage data for abuse and has
      // no place on a review screen, and `timeline`, which is the audit trail —
      // read where a case is opened, and untouchable by any moderator action.
    };
  });
}

/** Counts for the hub, so a moderator sees where the work is. */
export interface QueueCounts {
  reports: number;
  verifications: number;
  ads: number;
  properties: number;
  /** Projects waiting on an admin before they reach any board. */
  projects: number;
  /** Open complaints — every state the published five-day commitment is still
   *  running against, matching exactly what the queue page lists. */
  complaints: number;
  listings: number;
}

const NO_COUNTS: QueueCounts = {
  reports: 0,
  verifications: 0,
  ads: 0,
  properties: 0,
  projects: 0,
  complaints: 0,
  listings: 0,
};

export async function queueCounts(viewer: string | null): Promise<QueueCounts> {
  await assertModerator(viewer);
  if (!configured()) return NO_COUNTS;
  const db = adminDb();
  const [r, v, a, p, pr, c, l] = await Promise.all([
    db.collection("reports").where("status", "==", "pending").count().get(),
    db.collection("verificationRequests").where("status", "==", "pending").count().get(),
    db.collection("sponsoredAds").where("status", "==", "pending").count().get(),
    db.collection("properties").where("status", "==", "pending").count().get(),
    // A collection group, unlike the five around it: projects live under
    // `users/{phone}/askedServices`. Served by the same `status ASC, date DESC`
    // index the queue itself uses — `count()` reads the index, not the
    // documents, so a hub with a hundred pending projects costs what a hub with
    // one costs.
    db.collectionGroup("askedServices")
      .where("status", "==", "pending").count().get(),
    db.collection("complaints")
      .where("status", "in",
        ["received", "inReview", "awaitingComplainant", "appealed"])
      .count()
      .get(),
    db.collection("listings").where("status", "==", "pending").count().get(),
  ]);
  return {
    reports: asNum(r.data().count),
    verifications: asNum(v.data().count),
    ads: asNum(a.data().count),
    properties: asNum(p.data().count),
    projects: asNum(pr.data().count),
    complaints: asNum(c.data().count),
    listings: asNum(l.data().count),
  };
}
