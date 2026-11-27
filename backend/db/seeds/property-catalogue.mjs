// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property catalogue as the reference seed reads it: generated from the app's Dart
// (mobile-app/lib/data/properties/property_schema.dart) on the spot, by the same generator the site's mirror is made
// with, written to a temporary file and imported.
//
// ## Why not the site's mirror any more
//
// `gen-seeds.mjs` used to import `webapp/src/lib/generated/propertySchema.ts`, so a question added to the app reached
// `spec_fields` only after somebody regenerated the site's file — and the server drops, without a word, every answer
// whose key the type does not declare there (`filterSpecs`, backend/core/src/property-detail.ts). Only the site lane
// may write under webapp/ (owner, 14 and 19 Nov 2026), so the app's catalogue work would have waited on the site.
// Reading the Dart through the existing generator keeps one parser (no third copy of the catalogue to drift), and the
// seed test's «regenerating changes nothing» now holds the seed to the Dart itself: change the property catalogue in
// the app and `npm run seed:gen` belongs in the same push.
//
// The project and goods catalogues, and the trades, are read from the Dart the same way: `project-catalogue.mjs` and
// `listing-catalogue.mjs`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GENERATOR = fileURLToPath(new URL('../../tools/generate_property_schema.mjs', import.meta.url));

/** The generated module — `PROPERTY_TYPES`, `OFFER_TYPES`, `COMMON_FIELDS` and the rest — built from the Dart now. */
export async function loadPropertyCatalogue() {
  const dir = mkdtempSync(join(tmpdir(), 'mk-property-catalogue-'));
  try {
    const out = join(dir, 'propertySchema.ts');
    execFileSync(process.execPath, [GENERATOR, '--out', out], { stdio: 'pipe' });
    return await import(pathToFileURL(out).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
