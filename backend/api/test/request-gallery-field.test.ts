// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A photograph refusal on a project names the GALLERY it is about, so the app's form turns that
// gallery red (owner, 15 Nov 2026: «show each error … the field should be red»). It named the site
// gallery always, whichever gallery it was. `too_many_photos` is reachable in process only (the
// schema's maxItems refuses first over HTTP), so this is where it is held.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { galleryField } from '../src/request-routes.ts';

const u = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => u(from + i));

test('too many: the gallery over six, by the name the body used', () => {
  assert.equal(galleryField({ details: '', siteUploadIds: many(1, 7) }, 'too_many_photos'), 'siteUploadIds');
  assert.equal(galleryField({ details: '', inspirationUploadIds: many(1, 7) }, 'too_many_photos'), 'inspirationUploadIds');
  assert.equal(galleryField({ details: '', siteUploadIds: many(1, 6), inspirationPhotos: many(10, 7).map((id) => ({ uploadId: id })) },
    'too_many_photos'), 'inspirationPhotos');
  assert.equal(galleryField({ details: '', sitePhotos: many(1, 7).map((id) => ({ uploadId: id })), inspirationUploadIds: many(10, 7) },
    'too_many_photos'), 'sitePhotos', 'both over: the site gallery, first on the form');
});

test('a repeat: the site gallery when it repeats itself, else the reference gallery', () => {
  assert.equal(galleryField({ details: '', siteUploadIds: [u(1), u(1)] }, 'duplicate_photo'), 'siteUploadIds');
  assert.equal(galleryField({ details: '', siteUploadIds: [u(1)], inspirationUploadIds: [u(1)] }, 'duplicate_photo'),
    'inspirationUploadIds');
  assert.equal(galleryField({ details: '', siteUploadIds: [u(1)], inspirationUploadIds: [u(2), u(2)] }, 'duplicate_photo'),
    'inspirationUploadIds');
  assert.equal(galleryField({ details: '', sitePhotos: [{ keep: 'https://x/a.jpg' }], inspirationPhotos: [{ keep: 'https://x/a.jpg' }] },
    'duplicate_photo'), 'inspirationPhotos');
});
