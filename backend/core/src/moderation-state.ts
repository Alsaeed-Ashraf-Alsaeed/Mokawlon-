// منصة مقاولون — a press on a queue item says what the moderator SAW; this asks the database whether it still holds that (pwR5-Q3a).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OWNER, 28 Nov 2026, option (a): a late press on an item a colleague already decided is refused by the server, with no notice to anybody.
// Each decision door (listing, property, ad, request, report, verification, complaint) calls `moderationState` FIRST, in the same transaction and, where the
// door has one, INSIDE its own savepoint, so a refusal by name (`moderator_elevated`) maps exactly as the door's own does. The database function
// `moderation_state_holds` reads the item FOR UPDATE — the row the door locks first — so the check and the write are one step (migration 0535's header has
// the whole argument).
//
// OPT-IN BY DESIGN (the lead's call, 3 Dec): a caller that sends no `seenStatus` (the paused site, an older build) never reaches this file — every `decideX`
// calls `moderationState` only when it was handed a `seen` string — and its door runs as it always did.
import type { Queryer } from './properties.ts';

export type ModerationKind = 'listing' | 'property' | 'ad' | 'request' | 'report' | 'verification' | 'complaint';

/**
 * What the database says about the item:
 *  - `holds`   it still holds what the moderator saw: go on to the door;
 *  - `changed` it moved: refuse (`state_changed`), write nothing, tell nobody;
 *  - `same`    it moved, it now holds exactly what he asks for, and HE decided it: his earlier press landed and its answer was lost —
 *              answer the door's normal success WITHOUT calling the door (no write, no notice). A colleague's equal decision is `changed`.
 *              For a project the refusal of which CANCELLED it (0533, status `closed`), «holds what he asks for» is read from the cancel's own marks
 *              (migration 0535): the mark is set, `reviewed_by` is he and `reviewed_at` is the mark; a report door's takedown never meets that;
 *              A report press that ASKS a takedown is `same` only when THAT decision hid the content (`took_down AND took_down_at = resolved_at`, migration 0536); otherwise it is `changed`;
 *  - `none`    no such row (a withdrawn item): go on to the door, which answers its own `unknown` / 404.
 */
export type ModerationState = 'holds' | 'changed' | 'same' | 'none';

/** What a press asks for, so the helper can tell «he already did this» from «a colleague moved it». `action` and `note` are the complaint's; a REPORT press that asks a takedown also sends `action: 'takedown'` (migration 0536), so its `same` needs THAT decision to have hidden the content (`took_down AND took_down_at = resolved_at`). */
export interface Wanted { status: string; action?: string | null; note?: string | null }

export async function moderationState(
  tx: Queryer, kind: ModerationKind, key: string, seen: string, want: Wanted,
): Promise<ModerationState> {
  const { rows: [r] } = await tx.query(
    'SELECT moderation_state_holds($1, $2, $3, $4, $5, $6) AS state',
    [kind, key, seen, want.status, want.action ?? null, want.note ?? null]);
  const state = r?.state;
  if (state === null || state === undefined) return 'none';
  if (state === 'holds' || state === 'changed' || state === 'same') return state;
  throw new Error(`moderation_state_holds answered '${String(state)}'`);
}
