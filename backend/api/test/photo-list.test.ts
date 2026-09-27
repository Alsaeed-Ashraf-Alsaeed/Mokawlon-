// منصة مقاولون — the ordered gallery's rules, without a database (H4i). The database half, and
// every rule driven through the real routes, is `photo-keep.db.test.ts`.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  photoList, keeps, uploadIdsOf, putJson, repeatsAPhoto, isKeepRefusal, KEEP_REFUSALS,
} from '../../core/src/photo-list.ts';

const A = '0192f4c1-7b3e-7cde-8a11-0000000000a1';
const B = '0192f4c1-7b3e-7cde-8a11-0000000000b2';
const OLD = 'https://firebasestorage.googleapis.com/v0/b/mokawlon/o/images%2Fold-1';

describe('a gallery is one ordered list, named exactly one way (H4i)', () => {
  test('uploads become the list in their order; the list is taken as it stands', () => {
    assert.deepEqual(photoList({ uploadIds: [B, A] }), [{ uploadId: B }, { uploadId: A }]);
    assert.deepEqual(photoList({ uploadIds: [] }), [], 'an empty upload list is a gallery with nothing in it — allowed');
    const list = [{ keep: OLD }, { uploadId: A }];
    assert.deepEqual(photoList({ photos: list }), list);
  });

  test('BOTH, OR NEITHER, THROWS — neither would save as an empty gallery, a wipe nobody asked for', () => {
    assert.throws(() => photoList({}), /exactly one way/);
    assert.throws(() => photoList({ uploadIds: [A], photos: [{ uploadId: A }] }), /exactly one way/);
    assert.throws(() => photoList({ uploadIds: [], photos: [] }), /exactly one way/, 'two empty lists are still two names');
  });

  test('a repeat is an upload by any spelling of its id, or one address twice — never two different photographs', () => {
    assert.equal(repeatsAPhoto([{ uploadId: A }, { uploadId: A.toUpperCase() }]), true, 'capitals are the same upload to the database');
    assert.equal(repeatsAPhoto([{ keep: OLD }, { keep: OLD }]), true);
    assert.equal(repeatsAPhoto([{ uploadId: A }, { uploadId: B }, { keep: OLD }]), false);
    // An address is compared exactly, as the door compares it: two spellings of a URL are two rows.
    assert.equal(repeatsAPhoto([{ keep: OLD }, { keep: OLD.toUpperCase() }]), false);
    // A kept address that happens to spell an upload id is not that upload.
    assert.equal(repeatsAPhoto([{ uploadId: A }, { keep: A }]), false);
    assert.equal(repeatsAPhoto([]), false);
  });

  test('the door each list needs: a keep sends it to `_put` as {upload}|{keep} in order; the uploads alone go to `_set`', () => {
    assert.equal(keeps([{ uploadId: A }]), false);
    assert.equal(keeps([{ uploadId: A }, { keep: OLD }]), true);
    assert.deepEqual(JSON.parse(putJson([{ keep: OLD }, { uploadId: A }])), [{ keep: OLD }, { upload: A }]);
    assert.deepEqual(uploadIdsOf([{ uploadId: B }, { uploadId: A }]), [B, A]);
    assert.throws(() => uploadIdsOf([{ uploadId: A }, { keep: OLD }]), /keeps an address/,
      'a list that keeps something must never reach the uuid[] door, which would drop the keep');
  });

  test('the three refusals only a keep can earn are exactly these, and nothing else is one of them', () => {
    assert.deepEqual([...KEEP_REFUSALS].sort(), ['duplicate_photo', 'photo_gone', 'photo_has_upload']);
    for (const o of KEEP_REFUSALS) assert.equal(isKeepRefusal(o), true, o);
    for (const o of ['unknown_photo', 'set', 'unknown', '', null, undefined]) assert.equal(isKeepRefusal(o), false, String(o));
  });
});
