// منصة مقاولون — verification, the contractor's side (P1, P2, P3). Batch 46a, migration 0283.
//
// A contractor asks; the platform decides (0110). The ask is a door that takes a CHECKED
// upload — the document's key is copied from the row the store confirmed, never typed —
// and answers what the trigger decided: pending with its note, or a malformed number
// refused for free. Reads are the caller's own row under `verification_requests_own`.
//
// WHAT THE CONTRACTOR IS SHOWN (decided here, batch 46a): the status, the note, what they
// submitted and when, and when it was decided. NOT the registry's answer, the scan's
// verdict, or who decided — those are the moderator's (P4/P5), and the note is the
// sentence the platform chose to tell them.
import type { Queryer } from './properties.ts';

export type VerificationDocument = 'commercialRegistration' | 'freelanceCertificate';

export interface MyVerification {
  status: 'pending' | 'verified' | 'rejected';
  note: string;
  document: VerificationDocument;
  documentNumber: string;
  submittedAt: string;
  decidedAt: string | null;
  submissions: number;
}

const iso = (v: unknown): string => new Date(v as string).toISOString();

/** P2. My request, or null when I never asked (or withdrew). */
export async function myVerification(tx: Queryer): Promise<MyVerification | null> {
  const { rows: [r] } = await tx.query(
    `SELECT status, note, document, document_number, submitted_at, decided_at, submissions
       FROM verification_requests WHERE account_id = app_account_id()`);
  if (!r) return null;
  return {
    status: String(r.status) as MyVerification['status'], note: String(r.note ?? ''),
    document: String(r.document) as VerificationDocument, documentNumber: String(r.document_number ?? ''),
    submittedAt: iso(r.submitted_at), decidedAt: r.decided_at === null || r.decided_at === undefined ? null : iso(r.decided_at),
    submissions: Number(r.submissions ?? 1),
  };
}

export type SubmitOutcome =
  | { outcome: 'submitted'; verification: MyVerification }
  | { outcome: 'not_a_contractor' | 'already_verified' | 'document_required' | 'unknown_document' | 'duplicate_document' | 'too_many_documents' };

/** P1. Ask, or ask again: a resubmission is counted and every mirror reset (0110's trigger). A verified account is
 *  refused, `already_verified` (0359); a pending request is replaced, as before. */
export async function submitVerification(tx: Queryer, document: VerificationDocument, documentNumber: string, uploadId: string): Promise<SubmitOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome FROM verification_submit($1::verification_document, $2, $3)', [document, documentNumber, uploadId]);
  const outcome = String(r.outcome) as SubmitOutcome['outcome'];
  if (outcome !== 'submitted') return { outcome };
  const verification = await myVerification(tx);
  if (!verification) throw new Error('verification_submit answered submitted and the row is not readable');
  return { outcome: 'submitted', verification };
}

/** P3. Take a pending request back. `decided` when a verdict stands; `none` when there is nothing. */
export async function withdrawVerification(tx: Queryer): Promise<'withdrawn' | 'decided' | 'none'> {
  const { rows: [r] } = await tx.query('SELECT outcome FROM verification_withdraw()');
  return String(r.outcome) as 'withdrawn' | 'decided' | 'none';
}
