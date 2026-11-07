// منصة مقاولون — the complaints register over HTTP, the complainant's side: Q1 file, Q2 track,
// Q3 respond, Q4 appeal, Q5 withdraw. Batch 43, migration 0275. Q6 (evidence, multipart) and
// Q7–Q9 (the moderator's queue) are their own batches.
//
// PUBLIC, and exempt from any build gate by design: a complaints channel never refuses a
// complainant. Every route is a POST, because every body carries a phone (Q2's precedent,
// resolve.ts's argument), and the reply never echoes the pair it was given — a 404 that
// repeated the number would put it into whatever the client logs.
//
// The address is metered by the ceilings the register publishes; 429 `rate_limited` with
// `Retry-After` — one code where the Cloud Function said which ceiling, because the meter
// answers yes or no and naming the ceiling would be a guess dressed as an answer.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  EVIDENCE_MAX_BYTES, EVIDENCE_TYPES, appealComplaint, completeEvidence, deadEvidence, evidenceCompleting, evidenceSignAllowed,
  myComplaintCase, registerComplaint, releaseEvidence, respondToComplaint, signEvidence, trackAllowed, trackComplaint, withdrawComplaint,
  type ComplaintCategory, type ComplaintDraft,
} from '../../core/src/complaints.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import type { ObjectStore } from './object-store.ts';
import { sealSecret } from './totp.ts';

export interface ComplaintRouteDeps extends AuthRouteDeps {
  /** `NID_ENC_KEY`: seals a complainant's national id before it reaches the database. Null: the field is refused as unavailable. */
  nidKey?: Buffer | null;
  /** Where evidence goes (Q6). Absent: the two evidence routes answer 503. */
  store?: ObjectStore;
}

const CATEGORIES: ComplaintCategory[] = ['ad', 'advertiser', 'service', 'payment', 'privacy', 'other'];
/** A Saudi national id: ten digits, 1 (citizen) or 2 (resident) first — the Cloud Function's rule, verbatim. */
const NATIONAL_ID = /^[12]\d{9}$/;
/** The sealed id's associated data: the register's, not an account's. */
export const NID_AAD = 'complaint:national-id';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerComplaintRoutes(app: FastifyInstance, deps: ComplaintRouteDeps): void {
  const { ready, signedIn } = guards(deps);
  const anon = { role: 'anon' as const };
  const REFUSALS = { ...errorResponses, 400: ERROR_ONLY, 404: ERROR_ONLY, 409: ERROR_ONLY, 429: ERROR_ONLY };
  const STAGE = { type: 'object', properties: { status: { type: 'string' }, statusLabel: { type: 'string' }, action: { type: 'string' }, actionLabel: { type: 'string' }, actor: { type: 'string' }, at: { type: 'string' }, note: { type: 'string' } }, required: ['status', 'statusLabel', 'action', 'actionLabel', 'actor', 'at', 'note'] } as const;
  const TRACKED = {
    type: 'object',
    properties: {
      caseNumber: { type: 'string' }, registeredAt: { type: 'string' }, dueAt: { type: 'string' }, closedAt: { type: ['string', 'null'] },
      status: { type: 'string' }, statusLabel: { type: 'string' }, category: { type: 'string' }, categoryLabel: { type: 'string' },
      subject: { type: 'string' }, details: { type: 'string' }, reference: { type: 'string' },
      lastAction: { type: 'string' }, actionLabel: { type: 'string' }, resolutionNote: { type: 'string' }, resolvedAt: { type: ['string', 'null'] },
      appealCount: { type: 'integer' }, processingLabel: { type: 'string' }, processingMinutes: { type: 'integer' },
      overdue: { type: 'boolean' }, paused: { type: 'boolean' }, metSla: { type: ['boolean', 'null'] },
      canRespond: { type: 'boolean' }, canWithdraw: { type: 'boolean' }, canAppeal: { type: 'boolean' },
      timeline: { type: 'array', items: STAGE },
      evidence: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, at: { type: 'string' } }, required: ['name', 'at'] } },
      slotsLeft: { type: 'integer', minimum: 0, maximum: 5 },
    },
    required: ['caseNumber', 'registeredAt', 'dueAt', 'closedAt', 'status', 'statusLabel', 'category', 'categoryLabel', 'subject', 'details', 'reference',
      'lastAction', 'actionLabel', 'resolutionNote', 'resolvedAt', 'appealCount', 'processingLabel', 'processingMinutes', 'overdue', 'paused', 'metSla',
      'canRespond', 'canWithdraw', 'canAppeal', 'timeline', 'evidence', 'slotsLeft'],
  } as const;
  const WITH_COMPLAINT = { type: 'object', properties: { complaint: TRACKED }, required: ['complaint'] } as const;
  const PAIR = { caseNumber: { type: 'string', minLength: 1, maxLength: 40 }, phone: { type: 'string', minLength: 1, maxLength: 40 } } as const;
  const rateLimited = (reply: Parameters<typeof fail>[0]) => { reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited'); };

  // Q1 — file.
  app.post('/api/v1/complaints', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['name', 'phone', 'category', 'subject', 'details'],
        properties: {
          name: { type: 'string', maxLength: 200 }, phone: { type: 'string', maxLength: 40 }, email: { type: ['string', 'null'], maxLength: 200 },
          nationalId: { type: ['string', 'null'], maxLength: 40 }, category: { type: 'string', maxLength: 20 },
          subject: { type: 'string', maxLength: 400 }, details: { type: 'string', maxLength: 4000 },
          againstPhone: { type: ['string', 'null'], maxLength: 40 }, reference: { type: ['string', 'null'], maxLength: 400 },
          source: { type: 'string', enum: ['web', 'app'] },
        } },
      response: { 200: { type: 'object', properties: { caseNumber: { type: 'string' }, registeredAt: { type: 'string' }, dueAt: { type: 'string' } }, required: ['caseNumber', 'registeredAt', 'dueAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const b = req.body as { name: string; phone: string; email?: string | null; nationalId?: string | null; category: string; subject: string; details: string; againstPhone?: string | null; reference?: string | null; source?: 'web' | 'app' };
    // The two checks only the API can make: the category is one of the six (a bad enum cast
    // would be a 500 with the body in the log), and the national id's shape — the database
    // takes ciphertext and cannot see the digits (0130).
    if (!CATEGORIES.includes(b.category as ComplaintCategory)) return fail(reply, 400, 'invalid_category');
    let nationalIdEnc: Buffer | null = null;
    const digits = (b.nationalId ?? '').replace(/\D/g, '');
    if (digits !== '') {
      if (!NATIONAL_ID.test(digits)) return fail(reply, 400, 'invalid_national_id');
      if (!deps.nidKey) return fail(reply, 503, 'not_configured', { reason: 'national_id' });
      nationalIdEnc = sealSecret(deps.nidKey, NID_AAD, digits);
    }
    const draft: ComplaintDraft = {
      name: b.name, phone: b.phone, email: b.email ?? '', nationalIdEnc, category: b.category as ComplaintCategory,
      subject: b.subject, details: b.details, againstPhone: b.againstPhone ?? null, reference: b.reference ?? '', source: b.source === 'app' ? 'app' : 'web',
    };
    const out = await withActor(r.tx, anon, (tx) => registerComplaint(tx, draft, req.ip));
    switch (out.outcome) {
      case 'registered': return reply.code(200).send(out.registered);
      case 'invalid': return fail(reply, 400, out.code);
      case 'rate_limited': return rateLimited(reply);
    }
  });

  // Q2 — track. The pair is the credential; one answer for every miss.
  app.post('/api/v1/complaints/track', {
    schema: { body: { type: 'object', additionalProperties: false, required: ['caseNumber', 'phone'], properties: PAIR }, response: { 200: WITH_COMPLAINT, ...REFUSALS } },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const { caseNumber, phone } = req.body as { caseNumber: string; phone: string };
    const out = await withActor(r.tx, anon, async (tx) => (await trackAllowed(tx, req.ip)) ? { complaint: await trackComplaint(tx, caseNumber, phone) } : null);
    if (out === null) return rateLimited(reply);
    if (out.complaint === null) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // Q3, Q4, Q5 — the complainant's three actions, each answering the fresh case.
  const action = (path: string, field: 'message' | 'reason', required: boolean, run: (tx: Parameters<Parameters<typeof withActor>[2]>[0], c: string, p: string, text: string | null) => ReturnType<typeof respondToComplaint>) => {
    app.post(path, {
      schema: {
        body: { type: 'object', additionalProperties: false, required: required ? ['caseNumber', 'phone', field] : ['caseNumber', 'phone'],
          properties: { ...PAIR, [field]: { type: ['string', 'null'], maxLength: 3000 } } },
        response: { 200: WITH_COMPLAINT, ...REFUSALS },
      },
    }, async (req, reply) => {
      const r = ready(req, reply); if (!r) return reply;
      const b = req.body as { caseNumber: string; phone: string } & Record<string, string | null | undefined>;
      const out = await withActor(r.tx, anon, async (tx) => (await trackAllowed(tx, req.ip)) ? run(tx, b.caseNumber, b.phone, b[field] ?? null) : null);
      if (out === null) return rateLimited(reply);
      switch (out.outcome) {
        case 'done': return reply.code(200).send({ complaint: out.complaint });
        case 'unknown': return fail(reply, 404, 'not_found');
        case 'refused': return fail(reply, out.code === 'invalid_message' || out.code === 'invalid_reason' ? 400 : 409, out.code);
      }
    });
  };
  action('/api/v1/complaints/respond', 'message', true, (tx, c, p, t) => respondToComplaint(tx, c, p, t ?? ''));
  action('/api/v1/complaints/appeal', 'reason', true, (tx, c, p, t) => appealComplaint(tx, c, p, t ?? ''));
  action('/api/v1/complaints/withdraw', 'reason', false, (tx, c, p, t) => withdrawComplaint(tx, c, p, t));

  // Q6a — a file, signed. The bytes never come here (Elsaid, 2026-09-23: a presigned PUT like
  // every other upload): the door mints the row and the key for this size and type, the store
  // signs a PUT bound to exactly those, and nothing is listed until Q6b has asked the store.
  app.post('/api/v1/complaints/evidence', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['caseNumber', 'phone', 'contentType', 'bytes'],
        properties: { ...PAIR, name: { type: ['string', 'null'], maxLength: 200 }, contentType: { type: 'string', maxLength: 100 },
          bytes: { type: 'integer', minimum: 1, maximum: EVIDENCE_MAX_BYTES } } },
      response: { 200: { type: 'object', properties: { ordinal: { type: 'integer' }, upload: { type: 'object', properties: {
        url: { type: 'string' }, headers: { type: 'object', additionalProperties: { type: 'string' } }, expiresInSeconds: { type: 'integer' } } } },
        required: ['ordinal', 'upload'] }, ...REFUSALS, 413: ERROR_ONLY, 415: ERROR_ONLY },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    if (!deps.store) return fail(reply, 503, 'not_configured');
    const b = req.body as { caseNumber: string; phone: string; name?: string | null; contentType: string; bytes: number };
    const type = b.contentType.split(';')[0].trim().toLowerCase();
    if (!(EVIDENCE_TYPES as readonly string[]).includes(type)) return fail(reply, 415, 'unsupported_type');
    // The two shares first, the address's and the case's, as before; then a file whose signature died unfinished
    // gives its place back (0353, rev11's SI-a): its object from the store, then its row, the sweep's order. One the
    // store will not remove keeps its place for the worker's sweep.
    const dead = await withActor(r.tx, anon, async (tx) => (await trackAllowed(tx, req.ip)) && (await evidenceSignAllowed(tx, b.caseNumber))
      ? { files: await deadEvidence(tx, b.caseNumber, b.phone) } : null);
    if (dead === null) return rateLimited(reply);
    if (dead.files === null) return fail(reply, 404, 'not_found');
    for (const f of dead.files) {
      try { await deps.store.delete(f.objectKey); } catch { continue; }
      await withActor(r.tx, anon, (tx) => releaseEvidence(tx, b.caseNumber, b.phone, f.ordinal));
    }
    const out = await withActor(r.tx, anon, (tx) => signEvidence(tx, b.caseNumber, b.phone, b.name ?? '', type, b.bytes, { metered: false }));
    if (out.outcome === 'rate_limited') return rateLimited(reply);
    if (out.outcome === 'unknown') return fail(reply, 404, 'not_found');
    if (out.outcome === 'refused') return fail(reply, out.code === 'too_many_files' ? 400 : out.code === 'unsupported_type' ? 415 : 409, out.code);
    let upload;
    try { upload = await deps.store.signPut(out.objectKey, type, b.bytes); }
    catch { return fail(reply, 503, 'store_unavailable'); }
    return reply.code(200).send({ ordinal: out.ordinal, upload });
  });

  // Q6b — the store has it, or not. The order is U2's (0233): the store's own numbers are
  // compared with the signature, and the row completes — and the stage is written — only then.
  app.post('/api/v1/complaints/evidence/complete', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['caseNumber', 'phone', 'ordinal'],
        properties: { ...PAIR, ordinal: { type: 'integer', minimum: 1, maximum: 5 } } },
      response: { 200: WITH_COMPLAINT, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = ready(req, reply); if (!r) return reply;
    const store = deps.store;
    if (!store) return fail(reply, 503, 'not_configured');
    const b = req.body as { caseNumber: string; phone: string; ordinal: number };
    const signed = await withActor(r.tx, anon, async (tx) => (await trackAllowed(tx, req.ip)) ? evidenceCompleting(tx, b.caseNumber, b.phone, b.ordinal) : null);
    if (signed === null) return rateLimited(reply);
    if (signed.outcome === 'unknown') return fail(reply, 404, 'not_found');
    if (signed.outcome === 'pending') {
      let object;
      try { object = await store.head(signed.objectKey); } catch { return fail(reply, 503, 'store_unavailable'); }
      if (object === null) return fail(reply, 409, 'conflict', { reason: 'nothing_uploaded' });
      const seen = object.contentType.split(';')[0].trim().toLowerCase();
      // Settled only once the store's numbers match the signature — the database, below, still
      // decides — and before the row completes: a moderator's signed GET must not serve a file
      // name or an encoding the complainant chose (59d).
      if (object.bytes !== signed.bytes || seen !== signed.contentType) return fail(reply, 409, 'conflict', { reason: 'not_what_was_signed' });
      try { await store.settle(signed.objectKey, signed.contentType); } catch { return fail(reply, 503, 'store_unavailable'); }
      const done = await withActor(r.tx, anon, (tx) => completeEvidence(tx, b.caseNumber, b.phone, b.ordinal, object.bytes, seen));
      if (done === 'unknown') return fail(reply, 404, 'not_found');
      if (done === 'mismatch') return fail(reply, 409, 'conflict', { reason: 'not_what_was_signed' });
    }
    const complaint = await withActor(r.tx, anon, (tx) => trackComplaint(tx, b.caseNumber, b.phone));
    if (!complaint) return fail(reply, 404, 'not_found');
    return reply.code(200).send({ complaint });
  });

  // TAP GAP part 2 (owner, 7 Nov): the case a complaint's notice opens, to a party to it. The response's properties ARE
  // the disclosure ("The case's status only"): no name, phone, detail or file can be serialised, whatever core returns.
  const MY_CASE = {
    type: 'object', additionalProperties: false,
    properties: {
      caseNumber: { type: 'string' }, role: { type: 'string', enum: ['complainant', 'respondent'] }, status: { type: 'string' },
      statusLabel: { type: 'string' }, registeredAt: { type: 'string' }, dueAt: { type: 'string' }, closedAt: { type: ['string', 'null'] },
    },
    required: ['caseNumber', 'role', 'status', 'statusLabel', 'registeredAt', 'dueAt', 'closedAt'],
  } as const;
  app.get('/api/v1/me/complaints/:id', {
    schema: {
      params: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', maxLength: 36 } } },
      response: { 200: { type: 'object', properties: { complaint: MY_CASE }, required: ['complaint'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const complaint = await withActor(r.tx, r.actor, (tx) => myComplaintCase(tx, id));
    // Not a party, no such case, or no id at all: one answer, so it says nothing of whether a case exists.
    if (!complaint) return fail(reply, 404, 'not_found');
    return reply.code(200).send({ complaint });
  });
}
