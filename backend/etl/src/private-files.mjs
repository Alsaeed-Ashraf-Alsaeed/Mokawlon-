// منصة مقاولون — files read out of production, kept readable by their owner only, and erased once loaded (legal issue 31b).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Dec 2026: «31-fix them all». The audit's second point was that the export (`export.mjs`) leaves
// every user's record in plain files on the disk of whoever runs it. The export is the input to everything else in
// this package, so it is a file on a disk by design; what changes is who can open it and how long it stays:
//
//   - its directory is 0700 and each file 0600 (owner only), whatever an earlier run left: `mkdirSync`'s mode does
//     not touch a directory that exists (git makes `out/export/` on checkout, for the tracked manifest), so it is
//     chmodded; and a file's mode is set only when it is created, so an earlier run's file is removed first;
//   - `npm run export:erase -- --yes` removes the exported documents once `verify.mjs` has passed against the
//     loaded database. `manifest.json` stays: it holds counts and hashes, no person, and it is tracked.
//
// The data law (Art. 19) asks for protection that matches the data; this is the plain half of it. The other half —
// running the export only on the database box at cutover, never on a laptop — is the cutover runbook's.
import { mkdirSync, chmodSync, createWriteStream, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

/** The directory, made if missing, and owner-only either way. */
export function privateDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  return dir;
}

/**
 * A NEW file only its owner can read: an earlier run's file is removed first, so its mode cannot carry over, and
 * `wx` refuses to open one that appeared in between. The umask can only take bits away from 0600, never add one.
 */
export function privateStream(file) {
  rmSync(file, { force: true });
  return createWriteStream(file, { flags: 'wx', mode: 0o600 });
}

/** The same, for a file written in one go. */
export function writePrivate(file, text) {
  rmSync(file, { force: true });
  writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
}

/** The exported documents in `dir` — every `.jsonl`, and nothing else. */
export const exportedFiles = (dir) => readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort();

/** Removes them, and says which. */
export function eraseExport(dir) {
  const gone = exportedFiles(dir);
  for (const f of gone) rmSync(join(dir, f));
  return gone;
}
