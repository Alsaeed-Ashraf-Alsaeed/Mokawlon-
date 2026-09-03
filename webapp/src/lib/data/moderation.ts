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

function assertModerator(phone: string | null) {
  if (!isModerator(phone)) throw new NotAModerator();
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
  assertModerator(viewer);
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
  assertModerator(viewer);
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

/** Counts for the hub, so a moderator sees where the work is. */
export async function queueCounts(
  viewer: string | null,
): Promise<{ reports: number; verifications: number; ads: number; properties: number }> {
  assertModerator(viewer);
  if (!configured()) return { reports: 0, verifications: 0, ads: 0, properties: 0 };
  const db = adminDb();
  const [r, v, a, p] = await Promise.all([
    db.collection("reports").where("status", "==", "pending").count().get(),
    db.collection("verificationRequests").where("status", "==", "pending").count().get(),
    db.collection("sponsoredAds").where("status", "==", "pending").count().get(),
    db.collection("properties").where("status", "==", "pending").count().get(),
  ]);
  return {
    reports: asNum(r.data().count),
    verifications: asNum(v.data().count),
    ads: asNum(a.data().count),
    properties: asNum(p.data().count),
  };
}
