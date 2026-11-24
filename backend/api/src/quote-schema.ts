// منصة مقاولون — a quote's milestones on the wire (H5-1a, 0303): what D13 takes and what every quote
// reader answers. ONE DEFINITION for both route files, so the shape the contractor sends and the
// shape the customer reads cannot drift apart.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * D13's `proposedStages`: at most twelve, in order, each a key and a title with the rest defaulting.
 * The limits are `proposed_stages`' own CHECKs (0040), so a milestone the table would refuse is a 400
 * naming the field here rather than a 23514 — a 500 — there. A repeated key is the door's to refuse
 * by name (`duplicate_stage`): `uniqueItems` compares whole objects and cannot see one key twice.
 */
export const PROPOSED_STAGES_IN = {
  type: 'array', maxItems: 12,
  items: {
    type: 'object', additionalProperties: false, required: ['stageKey', 'title'],
    properties: {
      stageKey: { type: 'string', minLength: 1, maxLength: 60 },
      title: { type: 'string', minLength: 1, maxLength: 120 },
      amount: { type: 'number', minimum: 0, maximum: 100000000 },
      durationDays: { type: 'integer', minimum: 0, maximum: 3650 },
      note: { type: 'string', maxLength: 280 },
      // 0501: the milestone's last day (a calendar day, 'YYYY-MM-DD'), or null for one with days and no date. Left out,
      // the milestone keeps the end date it had under its key (quote_stages_set), so a client that does not know the
      // field re-files without losing it.
      endsOn: { type: ['string', 'null'], format: 'date' },
    },
  },
} as const;

/**
 * 0512: a round's new milestone amounts, by key (`stageAmounts`), at most twelve. Only the amount of each is written; the key set
 * must be the offer's own (`stages_changed`). The limits are `proposed_stages`' own CHECKs. A repeated key is a key set that is not
 * the offer's, which the door refuses by name.
 */
export const STAGE_AMOUNTS_IN = {
  type: 'array', maxItems: 12,
  items: {
    type: 'object', additionalProperties: false, required: ['stageKey', 'amount'],
    properties: {
      stageKey: { type: 'string', minLength: 1, maxLength: 60 },
      amount: { type: 'number', minimum: 0, maximum: 100000000 },
    },
  },
} as const;

/**
 * 0512: a round's new price-line amounts, by place (`lineAmounts`), at most twenty, the place being the line's 1-based ordinal as
 * the readers publish it (their order). The set of places must be the offer's own (`lines_changed`); an amount that rounds to no
 * halala is the door's `line_amount`, as D13's lines.
 */
export const LINE_AMOUNTS_IN = {
  type: 'array', maxItems: 20,
  items: {
    type: 'object', additionalProperties: false, required: ['ordinal', 'amount'],
    properties: {
      ordinal: { type: 'integer', minimum: 1, maximum: 20 },
      amount: { type: 'number', exclusiveMinimum: 0, maximum: 100000000 },
    },
  },
} as const;

/** The same milestones as a reader answers them: every field present. */
export const PROPOSED_STAGES_OUT = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      stageKey: { type: 'string' }, title: { type: 'string' }, amount: { type: 'number' },
      durationDays: { type: 'integer' }, note: { type: 'string' }, endsOn: { type: ['string', 'null'] },
    },
    required: ['stageKey', 'title', 'amount', 'durationDays', 'note', 'endsOn'],
  },
} as const;

/**
 * 0501: the contractor's own price lines as D13 takes them — a name and an amount each, at most twenty, in order,
 * replaced whole. A blank name by either client's trim is the door's `line_unnamed`; an amount that rounds to no halala
 * is its `line_amount`.
 */
export const PRICE_LINES_IN = {
  type: 'array', maxItems: 20,
  items: {
    type: 'object', additionalProperties: false, required: ['label', 'amount'],
    properties: {
      label: { type: 'string', minLength: 1, maxLength: 60 },
      amount: { type: 'number', exclusiveMinimum: 0, maximum: 100000000 },
    },
  },
} as const;

/** The same lines as a reader answers them (a quote filed before 0501 answers its cost_* as lines). */
export const PRICE_LINES_OUT = {
  type: 'array',
  items: {
    type: 'object',
    properties: { label: { type: 'string' }, amount: { type: 'number' } },
    required: ['label', 'amount'],
  },
} as const;

/** 0501: the offer's new terms as every reader of a quote answers them (D11, D12, D18, D19). */
export const QUOTE_TERMS_OUT = {
  priceMode: { type: 'string', enum: ['total', 'parts'] },
  startsOn: { type: ['string', 'null'] }, endsOn: { type: ['string', 'null'] },
  priceLines: PRICE_LINES_OUT,
  // The price as the contractor last sent it (a round moves `price`, never this): «العرض كما أرسلته».
  filedPrice: { type: 'number' },
  warranty: { type: 'string' },
} as const;
export const QUOTE_TERMS_REQUIRED = ['priceMode', 'startsOn', 'endsOn', 'priceLines', 'filedPrice', 'warranty'] as const;

/**
 * One round of a quote's negotiation as a reader answers it (D18's `rounds`, and inline as `thread`
 * on D11 and D12 — H5-1d): who moved BY ROLE, and what. ONE definition for the three readers.
 *
 * NO `byId` (rev, H5-1d): the mover's account id would hand a contractor the customer's — the
 * stable per-customer handle D1 and D2 withhold by decision — and every client reads the role.
 * Core keeps the id for its own logic; the serialiser drops what this does not list.
 */
export const ROUND_OUT = {
  type: 'object',
  properties: { ordinal: { type: 'integer' }, byRole: { type: 'string' },
                kind: { type: 'string' }, price: { type: 'number' }, durationDays: { type: 'integer' },
                note: { type: 'string' }, at: { type: 'string' } },
  required: ['ordinal', 'byRole', 'kind', 'price', 'durationDays', 'note', 'at'],
} as const;
