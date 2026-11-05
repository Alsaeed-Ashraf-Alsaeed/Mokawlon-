// منصة مقاولون — the content a report or a block names when its page names nobody (REPORT-BY-CONTENT: O1b, M2b).
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE DEFINITION FOR THE TWO DOORS, so a report and a block cannot come to name content differently. The body names
// EXACTLY ONE of a property, a listing, a sponsored advert or a request, by its id, in J2 BY ADVERT's field names
// (`propertyId`, `listingId`; chat-routes.ts), and the server finds its owner (core's content-owner.ts).
//
// THE ONE-OF IS BARE: each branch is a `required` and nothing else. A condition put inside a branch changes how many
// branches a body matches, and a stricter branch can turn "two match" (refused) into "one matches" (accepted) — J-2a's
// F4 (docs/LESSONS.md, "A condition inside a oneOf branch"). Whatever else a door's body carries is beside it.
import { UUID_PATTERN } from '../../core/src/ids.ts';
import type { ContentRef } from '../../core/src/content-owner.ts';

const UUID = { type: 'string', pattern: UUID_PATTERN } as const;

/** The four fields, each the content's id; the body names exactly one. */
export const CONTENT_FIELDS = { propertyId: UUID, listingId: UUID, sponsoredAdId: UUID, requestId: UUID } as const;
export const CONTENT_ONE_OF = [
  { required: ['propertyId'] }, { required: ['listingId'] }, { required: ['sponsoredAdId'] }, { required: ['requestId'] },
] as const;

/** The content a body the schema accepted names. */
export function contentOf(b: { propertyId?: string; listingId?: string; sponsoredAdId?: string; requestId?: string }): ContentRef {
  if (b.propertyId !== undefined) return { kind: 'property', id: b.propertyId };
  if (b.listingId !== undefined) return { kind: 'listing', id: b.listingId };
  if (b.sponsoredAdId !== undefined) return { kind: 'sponsoredAd', id: b.sponsoredAdId };
  return { kind: 'request', id: b.requestId! };
}
