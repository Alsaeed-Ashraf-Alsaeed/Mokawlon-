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
  const snap = await adminDb()
    .collection("reports")
    .where("status", "==", status)
    .limit(100)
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
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
  const snap = await adminDb()
    .collection("verificationRequests")
    .where("status", "==", status)
    .limit(100)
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
    })
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

/** Counts for the hub, so a moderator sees where the work is. */
export async function queueCounts(
  viewer: string | null,
): Promise<{ reports: number; verifications: number; ads: number }> {
  assertModerator(viewer);
  if (!configured()) return { reports: 0, verifications: 0, ads: 0 };
  const db = adminDb();
  const [r, v, a] = await Promise.all([
    db.collection("reports").where("status", "==", "pending").count().get(),
    db.collection("verificationRequests").where("status", "==", "pending").count().get(),
    db.collection("sponsoredAds").where("status", "==", "pending").count().get(),
  ]);
  return {
    reports: asNum(r.data().count),
    verifications: asNum(v.data().count),
    ads: asNum(a.data().count),
  };
}
