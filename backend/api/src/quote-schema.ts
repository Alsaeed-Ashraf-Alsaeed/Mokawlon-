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
    // 0513 (case 2.7): `legacy: true` on a line read from the old four-way cost_* columns of an offer with no line rows; a real line has none.
    properties: { label: { type: 'string' }, amount: { type: 'number' }, legacy: { type: 'boolean' } },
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

/**
 * 0513 (offrw B4a): one step an offer's contractor took outside the price talk, as every reader of an offer answers it (D11, D12, D18, D19,
 * the approved quote): «حدد السعر» (`priced`), «تحديث التفاصيل» (`details`), the one re-split of an agreed offer (`resplit`). No ids, no names:
 * the log has none. `startsOn` and `endsOn` are `YYYY-MM-DD` strings, never instants (a phone west of UTC would draw the day before).
 * `price`, `startsOn`, `endsOn`, `message` and `warranty` are null where the step did not set them.
 */
export const CHANGE_OUT = {
  type: 'object',
  properties: {
    ordinal: { type: 'integer' }, kind: { type: 'string', enum: ['priced', 'details', 'resplit'] },
    changed: { type: 'array', items: { type: 'string' } },
    price: { type: ['number', 'null'] }, startsOn: { type: ['string', 'null'] }, endsOn: { type: ['string', 'null'] },
    message: { type: ['string', 'null'] }, warranty: { type: ['string', 'null'] }, at: { type: 'string' },
  },
  required: ['ordinal', 'kind', 'changed', 'price', 'startsOn', 'endsOn', 'message', 'warranty', 'at'],
} as const;
export const CHANGES_OUT = { type: 'array', items: CHANGE_OUT } as const;
/** A moderator's read of a step: the same, plus what each field of a details row was before the row's first save, and `void` (true: the step a change and a change back
 *  left empty, which neither party is shown; it is here for the evidence it holds, 0513's HIGH-1 fix). */
export const MODERATOR_CHANGE_OUT = {
  type: 'object',
  properties: { ...CHANGE_OUT.properties, before: { type: ['object', 'null'], additionalProperties: true }, void: { type: 'boolean' } },
  required: [...CHANGE_OUT.required, 'before', 'void'],
} as const;
/** One message the offer's contractor wrote, in the order written (0513's offer_message_log). A moderator reads it; nobody else is ever sent it. */
export const MODERATOR_MESSAGE_OUT = {
  type: 'object',
  properties: { ordinal: { type: 'integer' }, message: { type: 'string' }, at: { type: 'string' } },
  required: ['ordinal', 'message', 'at'],
} as const;

/**
 * 0513: «حدد السعر»'s body. Each field optional; the door says which the offer is missing. The lines and the milestones are D13's own
 * schemas, so a shape the milestones' and the lines' doors would refuse is a 400 naming the field here. The period is two calendar days.
 */
export const OFFER_PRICE_BODY = {
  type: 'object', additionalProperties: false,
  properties: {
    // 0 is allowed here so that a price of nothing reaches the door and is told `set_price_required` in its own sentence, not a 400's.
    price: { type: 'number', minimum: 0, maximum: 100000000 },
    priceMode: { type: 'string', enum: ['total', 'parts'] },
    priceLines: PRICE_LINES_IN,
    startsOn: { type: 'string', format: 'date' },
    endsOn: { type: 'string', format: 'date' },
    proposedStages: PROPOSED_STAGES_IN,
  },
} as const;

/**
 * 0513: «تحديث التفاصيل»'s body. The message is at most 500 CODE POINTS (ajv counts code points, not UTF-16 units) and at least ten after the
 * client's own trim, which the door counts (the route's `minLength` cannot see a trim, so it asks only that something was sent). The names are
 * the offer's whole key set, a key and a name each; no amount and no date is a field here, and `additionalProperties: false` says so.
 *
 * THE MESSAGE IS COUNTED BY THE DOOR, TRIMMED AND IN CODE POINTS (the review's NIT-9, the lead's decision, 0515): the limit is 500 and the schema only bounds what is read at all
 * (1000, the column's own size), so a message of 500 letters with spaces at an end is saved as the door trims it, 501 are `message_long` (422, the sentence the page shows), and a
 * body past 1000 is a 400. Counting here untrimmed refused a message the door would have kept, and answered a 400 where the app (which trims and counts code points) says
 * «الرسالة أطول من 500 حرف». Ajv counts code points, not UTF-16 units, so marks and emoji are one each, as at the door.
 */
export const OFFER_DETAILS_BODY = {
  type: 'object', additionalProperties: false,
  properties: {
    message: { type: 'string', maxLength: 1000 },
    warranty: { type: 'string', maxLength: 120 },
    stageTitles: {
      type: 'array', maxItems: 12,
      items: { type: 'object', additionalProperties: false, required: ['stageKey', 'title'],
        properties: { stageKey: { type: 'string', minLength: 1, maxLength: 60 }, title: { type: 'string', minLength: 1, maxLength: 120 } } },
    },
    lineLabels: {
      type: 'array', maxItems: 20,
      items: { type: 'object', additionalProperties: false, required: ['ordinal', 'label'],
        properties: { ordinal: { type: 'integer', minimum: 1, maximum: 20 }, label: { type: 'string', minLength: 1, maxLength: 60 } } },
    },
  },
} as const;

/** 0513: the one re-split's body: 0512's two amount lists, at least one of them. */
export const OFFER_AMOUNTS_BODY = {
  type: 'object', additionalProperties: false,
  anyOf: [{ required: ['stageAmounts'] }, { required: ['lineAmounts'] }],
  properties: { stageAmounts: STAGE_AMOUNTS_IN, lineAmounts: LINE_AMOUNTS_IN },
} as const;

/**
 * 0514 (offrw B4b): one move in an offer's schedule talk, as every reader of an offer answers it (D11, D12, D18, D19, the approved quote, the moderator's read): no ids, no
 * names; every date `YYYY-MM-DD` (never an instant). `by` is the side that moved. `startsOn`/`endsOn`: a proposal's dates, an acceptance's ADOPTED dates, null on a refusal;
 * `wasStartsOn`/`wasEndsOn`/`shiftDays`: an acceptance only (the dates it replaced, and the days a lapsed start was moved forward by, 0 when none); `stageDates`: a
 * contractor's proposal and an acceptance of an offer with milestones, null otherwise; `note`: the message or the reason ('' when none).
 */
export const SCHEDULE_ROW_OUT = {
  type: 'object',
  properties: {
    ordinal: { type: 'integer' }, kind: { type: 'string', enum: ['proposed', 'accepted', 'refused'] }, by: { type: 'string', enum: ['contractor', 'customer'] },
    startsOn: { type: ['string', 'null'] }, endsOn: { type: ['string', 'null'] },
    wasStartsOn: { type: ['string', 'null'] }, wasEndsOn: { type: ['string', 'null'] }, shiftDays: { type: ['integer', 'null'] },
    stageDates: { type: ['array', 'null'], items: { type: 'object', properties: { stageKey: { type: 'string' }, endsOn: { type: 'string' } }, required: ['stageKey', 'endsOn'] } },
    note: { type: 'string' }, at: { type: 'string' },
  },
  required: ['ordinal', 'kind', 'by', 'startsOn', 'endsOn', 'wasStartsOn', 'wasEndsOn', 'shiftDays', 'stageDates', 'note', 'at'],
} as const;
export const SCHEDULE_OUT = { type: 'array', items: SCHEDULE_ROW_OUT } as const;

/** POST …/applications/:appId/schedule — «موعد جديد», either side's (0514). A proposal names both dates and a message; an answer sends neither dates nor lists. */
export const SCHEDULE_BODY = {
  type: 'object', additionalProperties: false, required: ['kind'],
  properties: {
    kind: { type: 'string', enum: ['proposed', 'accepted', 'refused'] },
    startsOn: { type: 'string', format: 'date' }, endsOn: { type: 'string', format: 'date' },
    stageDates: {
      type: 'array', maxItems: 12,
      items: { type: 'object', additionalProperties: false, required: ['stageKey', 'endsOn'],
        properties: { stageKey: { type: 'string', minLength: 1, maxLength: 60 }, endsOn: { type: 'string', format: 'date' } } } },
    // 280 code points at the door, counted TRIMMED, after the schema (measured: ajv counts CODE POINTS, so 281 to 560 reach the door and answer 422 `note_too_long`, and 561 is a 400).
    // The schema's 560 is a bound on what is read at all and counts the text untrimmed, as D13's message does (a note of 279 letters and 300 spaces is a 400 here): the review of
    // 0514, NIT-8; B2+B5 owns that line, as it owns `message_long`.
    note: { type: 'string', maxLength: 560 },
    seenRounds: { type: 'integer', minimum: 0, maximum: 10 },
  },
} as const;
