// منصة مقاولون — a past project's pictures, in order (PORTFOLIO-GALLERY, 0365): the SQL fragment every read of a project
// shares, and its mapping. What the fragment returns against rows is proved in uploads.db.test.ts and db test 0365.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { projectPhotos, projectPhotosSql } from '../../core/src/portfolio-photos.ts';

describe('a project\'s pictures', () => {
  test('the fragment is the cover first, then the photos by ordinal, for the alias it is given', () => {
    const sql = projectPhotosSql('c').replace(/\s+/g, ' ');
    assert.ok(sql.startsWith('ARRAY[c.image_url] || coalesce('), sql);
    assert.match(sql, /array_agg\(x\.image_url ORDER BY x\.ordinal\)/);
    assert.match(sql, /FROM contractor_portfolio_photos x WHERE x\.portfolio_id = c\.id/);
    // A project with no photos rows is its cover alone, never NULL.
    assert.match(sql, /, '\{\}'\)$/);
  });

  test('the mapping keeps the order, and falls back to the cover alone', () => {
    assert.deepEqual(projectPhotos(['a', 'b', 'c'], 'a'), ['a', 'b', 'c']);
    assert.deepEqual(projectPhotos(null, 'cover'), ['cover']);
    assert.deepEqual(projectPhotos([], 'cover'), ['cover']);
  });
});
