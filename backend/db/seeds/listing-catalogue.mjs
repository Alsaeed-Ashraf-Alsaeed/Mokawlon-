// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The goods catalogue as the reference seed reads it: generated from the app's Dart
// (mobile-app/lib/data/marketplace/listing_schema.dart) on the spot, by the same generator the site's mirror is made
// with, written to a temporary file and imported.
//
// ## Why not the site's mirror any more
//
// The same reason as `property-catalogue.mjs` and `project-catalogue.mjs`: `gen-seeds.mjs` used to import
// `webapp/src/lib/generated/listingSchema.ts`, so a question, a unit or an offer added to the app's goods catalogue
// reached `spec_fields` and the listing tables only after somebody regenerated the site's file, and only the site lane
// may write under webapp/ (owner, 14 and 19 Nov 2026) — the site is paused. The server drops, without a word, every
// answer whose key the type does not declare, so the goods work would have waited on a lane that is not working.
// Reading the Dart through the existing generator keeps one parser (no third copy of the catalogue to drift), and the
// seed test's «regenerating changes nothing» now holds the seed to the Dart itself: change the goods catalogue in the
// app and `npm run seed:gen` belongs in the same push.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GENERATOR = fileURLToPath(new URL('../../tools/generate_listing_schema.mjs', import.meta.url));

/** The generated module — `LISTING_TYPES`, `LISTING_OFFERS`, `COMMON_FIELDS` and the rest — built from the Dart now. */
export async function loadListingCatalogue() {
  const dir = mkdtempSync(join(tmpdir(), 'mk-listing-catalogue-'));
  try {
    const out = join(dir, 'listingSchema.ts');
    execFileSync(process.execPath, [GENERATOR, '--out', out], { stdio: 'pipe' });
    return await import(pathToFileURL(out).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
