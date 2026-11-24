// منصة مقاولون — D19's project tile («عروضي»), without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { MY_OFFERS_PAGE } from '../src/quote-read-routes.ts';
import { myOffers } from '../../core/src/application-read.ts';
import { type Queryer } from '../../core/src/properties.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const REQUEST = '01890a5d-ac96-774b-bcce-b302099a8058';

/** One quote row as D19's query returns it, with the project LEFT JOINed beside it. */
const offer = (project: Record<string, unknown>) => ({
  id: ID, request_id: REQUEST, contractor_id: ID, filed_at: new Date('2026-03-04T09:00:00Z'),
  materials: 'excluded', vat: 'included', status: 'pending', negotiation: 'none', visit_status: 'none',
  request_id_seen: REQUEST, request_slug: 'sabaka-riyadh-7h3k9q', request_status: 'open', request_city: 3,
  ...project,
});
const answering = (rows: Record<string, unknown>[]): Queryer => ({ query: async () => ({ rows }) });

describe('«عروضي» carries the project\'s description as a string since 0316', () => {
  test('A NULL — which the column cannot hold, it is NOT NULL — reads as a blank description, not as 0305\'s "withheld"', async () => {
    // Until 0316 a null here meant the gate had withheld the text, and the tile said so. No client
    // reads that any more (OC-2b, OC-2c), so a null that ever came back must not look like the
    // gate returning.
    const { items } = await myOffers(answering([offer({ request_details: null })]));
    assert.equal(items[0].request?.details, '');
  });

  test('…AND ON THE WIRE: a null that ever reached D19\'s serialiser leaves it as a blank description', async () => {
    // The second defence, alone: the shaping is bypassed and the row handed straight to the schema.
    const { items } = await myOffers(answering([offer({ request_details: 'ترميم دورة مياه' })]));
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: MY_OFFERS_PAGE } } },
      // `changes` and `schedule` are composed by the route beside `myOffers` (0513 withChanges, 0514 withSchedule): the stand-in route here composes them too.
      async () => ({ items: [{ ...items[0], changes: [], schedule: [], request: { ...items[0].request!, details: null } }], nextCursor: null, counts: null }));
    const res = await app.inject({ method: 'GET', url: '/x' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().items[0].request.details, '', 'the schema let a null through');
    await app.close();
  });

  test('the control: the description as typed, cut to 200 characters for the tile', async () => {
    const { items } = await myOffers(answering([offer({ request_details: 'ب'.repeat(300) })]));
    assert.equal(items[0].request?.details, 'ب'.repeat(200));
  });

  test('a project the caller can no longer see is no tile: `request` is null, and the quote still lists', async () => {
    const { items } = await myOffers(answering([offer({ request_id_seen: null, request_details: null })]));
    assert.equal(items.length, 1);
    assert.equal(items[0].request, null);
  });
});
