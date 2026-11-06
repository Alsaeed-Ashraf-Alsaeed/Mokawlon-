// منصة مقاولون — verification over HTTP, the contractor's side: P1 ask, P2 read, P3 withdraw.
// Batch 46a, migration 0283. P4–P6 (the moderator's) are the next batch.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { myVerification, submitVerification, withdrawVerification, type VerificationDocument } from '../../core/src/verification.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_ONLY = {
  type: 'object',
  properties: { error: { type: 'object', properties: { code: { type: 'string' }, reason: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } }, required: ['code'] } },
  required: ['error'],
} as const;

export function registerVerificationRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const REFUSALS = { ...errorResponses, 403: ERROR_ONLY, 404: ERROR_ONLY, 409: ERROR_ONLY };
  const VIEW = {
    type: 'object',
    properties: {
      status: { type: 'string' }, note: { type: 'string' }, document: { type: 'string' }, documentNumber: { type: 'string' },
      submittedAt: { type: 'string' }, decidedAt: { type: ['string', 'null'] }, submissions: { type: 'integer' },
    },
    required: ['status', 'note', 'document', 'documentNumber', 'submittedAt', 'decidedAt', 'submissions'],
  } as const;

  // P2 — my request. 404 when I never asked.
  app.get('/api/v1/me/verification', { schema: { response: { 200: VIEW, ...REFUSALS } } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const out = await withActor(r.tx, r.actor, (tx) => myVerification(tx));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // P1 — ask, with a completed `verification_doc` upload of mine (U1/U2).
  app.put('/api/v1/me/verification', {
    schema: {
      body: { type: 'object', additionalProperties: false, required: ['document', 'documentNumber', 'uploadId'],
        properties: { document: { type: 'string', enum: ['commercialRegistration', 'freelanceCertificate'] },
          documentNumber: { type: 'string', minLength: 1, maxLength: 40 }, uploadId: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 200: VIEW, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const b = req.body as { document: VerificationDocument; documentNumber: string; uploadId: string };
    const out = await withActor(r.tx, r.actor, (tx) => submitVerification(tx, b.document, b.documentNumber, b.uploadId));
    switch (out.outcome) {
      case 'submitted': return reply.code(200).send(out.verification);
      case 'not_a_contractor': return fail(reply, 403, 'forbidden', { reason: 'not_a_contractor' });
      // 0359: the badge stands. Neither client offers the form to a verified account AS LOADED (canSubmit), but a page
      // loaded before a verdict landed elsewhere still asks; both clients name this reason (rev11's FR23, F-1).
      case 'already_verified': return fail(reply, 409, 'conflict', { reason: 'already_verified' });
      case 'unknown_document': return fail(reply, 409, 'conflict', { reason: 'nothing_uploaded' });
      case 'duplicate_document': return fail(reply, 409, 'conflict', { reason: 'duplicate_document' });
      case 'too_many_documents': return fail(reply, 409, 'conflict', { reason: 'too_many_documents' });
      case 'document_required': return fail(reply, 400, 'validation_failed', { issues: ['a document is required'] });
    }
  });

  // P3 — take a pending request back. A verdict stands: 409.
  app.delete('/api/v1/me/verification', { schema: { response: { 204: { type: 'null' }, ...REFUSALS } } }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const out = await withActor(r.tx, r.actor, (tx) => withdrawVerification(tx));
    if (out === 'none') return fail(reply, 404, 'not_found');
    if (out === 'decided') return fail(reply, 409, 'conflict', { reason: 'decided' });
    return reply.code(204).send();
  });
}
