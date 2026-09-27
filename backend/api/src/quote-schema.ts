// منصة مقاولون — a quote's milestones on the wire (H5-1a, 0303): what D13 takes and what every quote
// reader answers. ONE DEFINITION for both route files, so the shape the contractor sends and the
// shape the customer reads cannot drift apart.
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
      durationDays: { type: 'integer' }, note: { type: 'string' },
    },
    required: ['stageKey', 'title', 'amount', 'durationDays', 'note'],
  },
} as const;
