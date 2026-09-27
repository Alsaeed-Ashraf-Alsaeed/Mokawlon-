// منصة مقاولون — the ordered gallery a draft may send instead of its uploads (H4i, 0302).
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// ONE DEFINITION FOR THE FOUR BOARDS, so the entry shapes cannot drift apart between a listing and
// a project. A gallery is one ordered list, because ordinal 1 is the cover every card shows and a
// list of uploads beside a list of addresses would lose where the kept ones sit. Each entry is
// exactly one of:
//
//   * `{uploadId}` — a photograph uploaded through U1/U2, as `uploadIds` carries them; or
//   * `{keep}`     — the address of a photograph THIS row already holds with no upload behind it:
//                    one the migration carried over. Only an edit can keep, and the door accepts a
//                    kept address only when this row holds it that way (0302).
//
// THE SCHEMA SAYS FIRST WHAT THE DOOR SAYS AGAIN. The id pattern is the door's own strict one, not
// the looser `uploadIds` pattern beside it, and `keep` carries the image tables' own length rule
// (`length(url) BETWEEN 1 AND 800` on all four). So every entry the door would refuse as malformed
// (22023, a 500 over HTTP) is a 400 naming the field here.
//
// NOTE the read side's entries are `{uploadId, url}` — the owner readers publish both. That shape
// is REFUSED here (each branch forbids other keys), on purpose: an echoed read entry is ambiguous
// about which of its two halves it means, and an ambiguous write should fail rather than guess.

/** The door's own id pattern (0302): a uuid, hyphens where a uuid has them. */
export const STRICT_UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

/** A gallery of at most `maxItems` photographs, in order, each an upload or a kept address. */
export const photosSchema = (maxItems: number) => ({
  type: 'array', maxItems, uniqueItems: true,
  items: {
    oneOf: [
      {
        type: 'object', additionalProperties: false, required: ['uploadId'],
        properties: { uploadId: { type: 'string', pattern: STRICT_UUID } },
      },
      {
        type: 'object', additionalProperties: false, required: ['keep'],
        properties: { keep: { type: 'string', minLength: 1, maxLength: 800 } },
      },
    ],
  },
} as const);

/** A draft names its gallery exactly one way: its uploads, or the ordered list. */
export const oneGallery = (uploads: string, photos: string) =>
  ({ oneOf: [{ required: [uploads] }, { required: [photos] }] } as const);
