// منصة مقاولون — removes the production export once it has been loaded and verified (legal issue 31b).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   npm run export:erase              lists what would go, removes nothing, exits 1
//   npm run export:erase -- --yes     removes every exported document (*.jsonl) from EXPORT_DIR
//
// Run it after `verify.mjs` passes against the loaded database: from then on the database is the copy, and Firestore
// itself is still there to export again from. `manifest.json` stays (counts and hashes; tracked). See private-files.mjs.
import { existsSync } from 'node:fs';
import { EXPORT_DIR } from './phone-census.mjs';
import { eraseExport, exportedFiles } from './private-files.mjs';

if (!existsSync(EXPORT_DIR)) {
  process.stderr.write(`no export directory at ${EXPORT_DIR}: nothing to erase\n`);
  process.exit(0);
}
const files = exportedFiles(EXPORT_DIR);
if (files.length === 0) {
  process.stderr.write(`no exported documents in ${EXPORT_DIR}: nothing to erase\n`);
  process.exit(0);
}
if (!process.argv.includes('--yes')) {
  process.stderr.write(`${files.length} exported files in ${EXPORT_DIR} would be removed:\n`);
  for (const f of files) process.stderr.write(`  ${f}\n`);
  process.stderr.write('nothing removed. Once verify.mjs has passed against the loaded database: npm run export:erase -- --yes\n');
  process.exit(1);
}
const gone = eraseExport(EXPORT_DIR);
process.stderr.write(`removed ${gone.length} exported files from ${EXPORT_DIR}; manifest.json kept\n`);
