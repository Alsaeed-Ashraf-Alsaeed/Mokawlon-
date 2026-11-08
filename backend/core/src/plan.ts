// منصة مقاولون — the payment schedule (E1–E4, E6, E7). Batch 37, migration 0267; E7 0385.
//
// The doors are 0060's, named in 0267; every rule about who may open, draft, accept, move
// and close a schedule is theirs, and this file only maps their names to outcomes. The read
// (E1) is party-only through `project_plans_party` / `plan_stages_party` (RLS), so a
// stranger's read is empty and answers exactly what a missing plan answers: `null`.
//
// Photographs are NOT here (E5, its own batch): `moveStage` passes NULL for them.
import type { Queryer } from './properties.ts';

export type PlanRole = 'customer' | 'contractor';

/**
 * One photograph on a milestone. `url` is an ADDRESS only for a legacy picture the loader
 * wrote (a Firebase public address, no upload behind it); a picture attached through E5 is a
 * private `stage_evidence` object and has none — the API serves it to a party through a
 * signed GET (`stagePhotoKey`), so `url` is null and the route builds its own address.
 */
export interface PlanPhoto { ordinal: number; url: string | null }

export interface PlanStage {
  id: string;
  key: string;
  ordinal: number;
  title: string;
  amount: number;
  status: string;
  note: string;
  dueAt: string | null;
  updatedAt: string;
  photos: PlanPhoto[];
  /** G6 (0381): added after the project was handed over — «أعمال إضافية بعد التسليم». */
  afterHandover: boolean;
}

export interface PlanView {
  requestId: string;
  contractorId: string;
  contractorName: string;
  /** The version an acceptance must name (E3). */
  structureVersion: string;
  acceptedAt: string | null;
  acceptedTotal: number | null;
  /**
   * E7 (0385): when the customer asked to delete this agreed schedule, null when nobody asks. While it stands the
   * contractor answers it (`answerPlanClose`) and no milestone moves.
   */
  closeAskedAt: string | null;
  totalAmount: number;
  paidAmount: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Which party the caller is. A non-party never reaches this object. */
  myRole: PlanRole;
  /**
   * Whether the caller may review the OTHER party for this project now — 0070's `can_review`,
   * the door F1 and F4 answer to (a hire that stands, nothing written yet). The caller's own
   * fact; it names nobody. The app asks for stars only when the schedule is complete (E-4).
   */
  canReview: boolean;
  stages: PlanStage[];
}

/** E1. The schedule as a party sees it; `null` for a non-party or a project without one. */
export async function planFor(tx: Queryer, requestId: string): Promise<PlanView | null> {
  const { rows: [p] } = await tx.query(
    `SELECT p.request_id, p.contractor_id, a.name AS contractor_name, p.structure_version,
            p.accepted_by_contractor_at, p.accepted_total, p.close_asked_at, p.total_amount, p.paid_amount,
            p.completed_at, p.created_at, p.updated_at, plan_role_of(p.request_id)::text AS my_role,
            (SELECT can_review(app_account_id(), ep.counterparty_id, p.request_id)
               FROM engagement_parties ep
              WHERE ep.engagement_id = p.engagement_id AND ep.account_id = app_account_id()) AS can_review
       FROM project_plans p JOIN accounts a ON a.id = p.contractor_id
      WHERE p.request_id = $1`, [requestId]);
  if (!p || (p.my_role !== 'customer' && p.my_role !== 'contractor')) return null;
  const { rows } = await tx.query(
    `SELECT s.id, s.stage_key, s.ordinal, s.title, s.amount, s.status::text AS status, s.note,
            s.due_at::text AS due_at, s.updated_at, s.after_handover,
            coalesce((SELECT jsonb_agg(jsonb_build_object('ordinal', ph.ordinal,
                                     'url', CASE WHEN ph.upload_id IS NULL THEN ph.url END) ORDER BY ph.ordinal)
                        FROM plan_stage_photos ph WHERE ph.stage_id = s.id), '[]'::jsonb) AS photos
       FROM plan_stages s WHERE s.plan_id = $1 ORDER BY s.ordinal, s.id`, [requestId]);
  return {
    requestId: String(p.request_id),
    contractorId: String(p.contractor_id),
    contractorName: String(p.contractor_name ?? ''),
    structureVersion: String(p.structure_version),
    acceptedAt: p.accepted_by_contractor_at ? new Date(p.accepted_by_contractor_at as string).toISOString() : null,
    acceptedTotal: p.accepted_total === null || p.accepted_total === undefined ? null : Number(p.accepted_total),
    closeAskedAt: p.close_asked_at ? new Date(p.close_asked_at as string).toISOString() : null,
    totalAmount: Number(p.total_amount ?? 0),
    paidAmount: Number(p.paid_amount ?? 0),
    completedAt: p.completed_at ? new Date(p.completed_at as string).toISOString() : null,
    createdAt: new Date(p.created_at as string).toISOString(),
    updatedAt: new Date(p.updated_at as string).toISOString(),
    myRole: p.my_role as PlanRole,
    canReview: p.can_review === true,
    stages: rows.map((s) => ({
      id: String(s.id),
      key: String(s.stage_key),
      ordinal: Number(s.ordinal),
      title: String(s.title),
      amount: Number(s.amount ?? 0),
      status: String(s.status),
      note: String(s.note ?? ''),
      dueAt: s.due_at === null || s.due_at === undefined ? null : String(s.due_at),
      updatedAt: new Date(s.updated_at as string).toISOString(),
      photos: ((s.photos as { ordinal: number; url: string | null }[] | null) ?? [])
        .map((ph) => ({ ordinal: Number(ph.ordinal), url: ph.url === null || ph.url === undefined ? null : String(ph.url) })),
      afterHandover: s.after_handover === true,
    })),
  };
}

export interface StageDraft { id?: string | null; title: string; amount: number; dueAt?: string | null }

export type SaveOutcome =
  | { outcome: 'saved'; created: boolean }
  | { outcome: 'unknown' | 'not_the_customer' | 'no_hire' | 'finished' | 'handover_kept' | 'stage_started_kept' | 'stage_started_frozen' | 'too_many_stages' | 'stages_min' };

/**
 * E2. The customer's draft. Opens the schedule the first time (`plan_open`), then writes the
 * structure (`plan_save_structure`) — one transaction, so a refused structure leaves no empty
 * schedule behind. A save that changes nothing is the door's no-op.
 */
export async function savePlan(tx: Queryer, requestId: string, stages: StageDraft[]): Promise<SaveOutcome> {
  await tx.query('SAVEPOINT plan_save');
  try {
    const { rows: [has] } = await tx.query('SELECT 1 FROM project_plans WHERE request_id = $1', [requestId]);
    let created = false;
    if (!has) { await tx.query('SELECT plan_open($1)', [requestId]); created = true; }
    await tx.query('SELECT plan_save_structure($1, $2::jsonb)', [requestId, JSON.stringify(
      stages.map((s) => ({ id: s.id ?? null, title: s.title, amount: s.amount, dueAt: s.dueAt ?? null })))]);
    await tx.query('RELEASE SAVEPOINT plan_save');
    return { outcome: 'saved', created };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT plan_save');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'request_is_yours': return { outcome: 'unknown' };
      case 'plan_customer': return { outcome: 'not_the_customer' };
      case 'plan_needs_hire': return { outcome: 'no_hire' };
      case 'plan_finished': return { outcome: 'finished' };
      case 'handover_kept': return { outcome: 'handover_kept' };
      case 'stage_started_kept': return { outcome: 'stage_started_kept' };
      case 'stage_started_frozen': return { outcome: 'stage_started_frozen' };
      case 'too_many_stages': return { outcome: 'too_many_stages' };
      case 'stages_min': return { outcome: 'stages_min' };
      default: throw err;
    }
  }
}

export type AcceptOutcome =
  | { outcome: 'accepted'; acceptedAt: string }
  | { outcome: 'not_the_contractor' | 'empty' | 'changed' | 'unknown' };

/** E3. The contractor accepts the schedule AT a version (0060: «I agree to these terms»). */
export async function acceptPlan(tx: Queryer, requestId: string, structureVersion: string): Promise<AcceptOutcome> {
  await tx.query('SAVEPOINT plan_accept');
  try {
    const { rows: [r] } = await tx.query('SELECT plan_accept($1, $2::bigint) AS at', [requestId, structureVersion]);
    await tx.query('RELEASE SAVEPOINT plan_accept');
    return { outcome: 'accepted', acceptedAt: new Date(r.at as string).toISOString() };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT plan_accept');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'plan_contractor': return { outcome: 'not_the_contractor' };
      case 'plan_empty': return { outcome: 'empty' };
      case 'plan_changed': return { outcome: 'changed' };
      case 'plan_missing': return { outcome: 'unknown' };
      default: throw err;
    }
  }
}

export type StageMove = 'inProgress' | 'submitted' | 'approved' | 'paid';
export type MoveOutcome =
  | { outcome: 'moved'; status: string }
  | { outcome: 'unknown' | 'move_not_allowed' | 'unaccepted' | 'finished' | 'close_asked' };

/**
 * E4. One move on the matrix (`stage_transitions`): the contractor starts and submits, the
 * customer approves, pays, or sends back. The stage must belong to the project named, or it
 * is `unknown` — one answer with "not a party" and "no such milestone".
 */
export async function moveStage(
  tx: Queryer, requestId: string, stageId: string, next: StageMove, note?: string | null,
): Promise<MoveOutcome> {
  const { rows: [pair] } = await tx.query('SELECT 1 FROM plan_stages WHERE id = $1 AND plan_id = $2', [stageId, requestId]);
  if (!pair) return { outcome: 'unknown' };
  await tx.query('SAVEPOINT plan_move');
  try {
    const { rows: [r] } = await tx.query(
      'SELECT plan_stage_move($1, $2::stage_status, $3, NULL) AS status', [stageId, next, note ?? null]);
    await tx.query('RELEASE SAVEPOINT plan_move');
    return { outcome: 'moved', status: String(r.status) };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT plan_move');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'plan_party': case 'stage_missing': return { outcome: 'unknown' };
      case 'stage_move_forbidden': return { outcome: 'move_not_allowed' };
      case 'plan_unaccepted': return { outcome: 'unaccepted' };
      case 'plan_finished': return { outcome: 'finished' };
      // E7 (0385): the customer asked to delete the schedule; the contractor answers that first.
      case 'plan_close_asked': return { outcome: 'close_asked' };
      default: throw err;
    }
  }
}

export type CloseOutcome = 'closed' | 'unknown' | 'not_the_customer' | 'accepted' | 'stage_started';

/** E6. The customer drops a schedule nobody has accepted and nothing has started on. */
export async function closePlan(tx: Queryer, requestId: string): Promise<CloseOutcome> {
  await tx.query('SAVEPOINT plan_close');
  try {
    await tx.query('SELECT plan_close($1)', [requestId]);
    await tx.query('RELEASE SAVEPOINT plan_close');
    return 'closed';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT plan_close');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'plan_customer': return 'not_the_customer';
      case 'plan_missing': return 'unknown';
      case 'plan_accepted': return 'accepted';
      case 'stage_started': return 'stage_started';
      default: throw err;
    }
  }
}

export type CloseAskOutcome =
  | { outcome: 'asked'; closeAskedAt: string }
  | { outcome: 'unknown' | 'not_the_customer' | 'never_accepted' | 'stage_started' };

/**
 * E7 (0385). The customer asks to delete a schedule the contractor agreed to, every milestone pending; the contractor is
 * told. A second ask is the first one (its time, nobody told again). A never-accepted schedule is `closePlan`'s.
 */
export async function askPlanClose(tx: Queryer, requestId: string): Promise<CloseAskOutcome> {
  await tx.query('SAVEPOINT plan_close_ask');
  try {
    const { rows: [r] } = await tx.query('SELECT plan_close_ask($1) AS at', [requestId]);
    await tx.query('RELEASE SAVEPOINT plan_close_ask');
    return { outcome: 'asked', closeAskedAt: new Date(r.at as string).toISOString() };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT plan_close_ask');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'plan_missing': return { outcome: 'unknown' };
      case 'plan_customer': return { outcome: 'not_the_customer' };
      case 'plan_never_accepted': return { outcome: 'never_accepted' };
      case 'stage_started': return { outcome: 'stage_started' };
      default: throw err;
    }
  }
}

export type CloseWithdrawOutcome = 'withdrawn' | 'unknown' | 'not_the_customer';

/** E7 (0385). The customer takes the ask back; the contractor is told when there was one. Nothing asked is a no-op. */
export async function withdrawPlanClose(tx: Queryer, requestId: string): Promise<CloseWithdrawOutcome> {
  await tx.query('SAVEPOINT plan_close_withdraw');
  try {
    await tx.query('SELECT plan_close_withdraw($1)', [requestId]);
    await tx.query('RELEASE SAVEPOINT plan_close_withdraw');
    return 'withdrawn';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT plan_close_withdraw');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'plan_missing': return 'unknown';
      case 'plan_customer': return 'not_the_customer';
      default: throw err;
    }
  }
}

export type CloseAnswerOutcome =
  | { outcome: 'answered'; closed: boolean }
  | { outcome: 'unknown' | 'not_the_contractor' | 'not_asked' | 'stage_started' | 'reason_on_refusal' };

/**
 * E7 (0385). The contractor answers the customer's ask: yes deletes the schedule as `closePlan` does, no clears the ask
 * and changes nothing else ("otherwise it should be the same"). The customer is told either way — a refusal's `reason`,
 * when there is one, in that notice (0386); an agreement takes none (`reason_on_refusal`).
 */
export async function answerPlanClose(tx: Queryer, requestId: string, agree: boolean, reason: string | null = null): Promise<CloseAnswerOutcome> {
  await tx.query('SAVEPOINT plan_close_answer');
  try {
    const { rows: [r] } = await tx.query('SELECT plan_close_answer($1, $2, $3) AS closed', [requestId, agree, reason]);
    await tx.query('RELEASE SAVEPOINT plan_close_answer');
    return { outcome: 'answered', closed: r.closed === true };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT plan_close_answer');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'plan_missing': return { outcome: 'unknown' };
      case 'plan_contractor': return { outcome: 'not_the_contractor' };
      case 'close_not_asked': return { outcome: 'not_asked' };
      case 'stage_started': return { outcome: 'stage_started' };
      case 'reason_on_refusal': return { outcome: 'reason_on_refusal' };
      default: throw err;
    }
  }
}

export type PhotosOutcome =
  | { outcome: 'set'; photos: number }
  | { outcome: 'unknown' | 'not_the_contractor' | 'finished' | 'too_many_photos' | 'duplicate_photo' | 'unknown_photo' | 'evidence_frozen' };

/**
 * E5. The contractor's evidence on a milestone, the whole set replaced: the caller's own
 * completed `stage_evidence` uploads (0268). The stage must belong to the project named, or
 * it is `unknown` — one answer with "not a party" and "no such milestone". Once the milestone is
 * approved or paid its evidence is the record, and the door refuses (`evidence_frozen`, 0314).
 */
export async function setStagePhotos(
  tx: Queryer, requestId: string, stageId: string, uploadIds: string[],
): Promise<PhotosOutcome> {
  const { rows: [pair] } = await tx.query('SELECT 1 FROM plan_stages WHERE id = $1 AND plan_id = $2', [stageId, requestId]);
  if (!pair) return { outcome: 'unknown' };
  const { rows: [r] } = await tx.query(
    'SELECT outcome, photos FROM plan_stage_photos_set($1, $2::uuid[])', [stageId, uploadIds]);
  switch (r?.outcome) {
    case 'set': return { outcome: 'set', photos: Number(r.photos ?? 0) };
    case 'unknown': case 'not_the_contractor': case 'finished':
    case 'too_many_photos': case 'duplicate_photo': case 'unknown_photo': case 'evidence_frozen':
      return { outcome: r.outcome };
    default: throw new Error(`plan_stage_photos_set answered '${String(r?.outcome)}'`);
  }
}

/**
 * E5's read half: where one photograph's bytes are, for a party. `plan_stage_photos_party`
 * (RLS) hides the row from anyone else, so a stranger and a missing picture are one answer:
 * `null`. `key` is the object key of an E5 upload; `url` is a legacy address the loader kept.
 */
export async function stagePhoto(
  tx: Queryer, requestId: string, stageId: string, ordinal: number,
): Promise<{ key: string } | { url: string } | null> {
  const { rows: [r] } = await tx.query(
    `SELECT ph.url, ph.upload_id FROM plan_stage_photos ph JOIN plan_stages s ON s.id = ph.stage_id
      WHERE ph.stage_id = $1 AND s.plan_id = $2 AND ph.ordinal = $3`, [stageId, requestId, ordinal]);
  if (!r) return null;
  return r.upload_id ? { key: String(r.url) } : { url: String(r.url) };
}
