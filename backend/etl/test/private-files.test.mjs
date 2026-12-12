// منصة مقاولون — legal issue 31b: the production export is readable by its owner only, and erased once loaded.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Dec 2026: «31-fix them all». export.mjs itself reads Firestore at import, so what is held here is the
// helpers it writes through (src/private-files.mjs) and the erase command, RUN:
//   P1  a directory is 0700 after privateDir, made new or already there at 0755 (git makes out/export/ that way).
//   P2  privateStream and writePrivate leave a 0600 file with only the new text, even over an old 0644 file and under
//       a permissive umask.
//   P3  eraseExport removes every .jsonl and nothing else; the manifest and any other file stay.
//   P4  `export:erase` without --yes lists and removes nothing (exit 1); with --yes it removes the documents only; an
//       empty or missing directory is not an error.
//   P5  export.mjs and profile.mjs write through these helpers, not around them.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { privateDir, privateStream, writePrivate, eraseExport } from '../src/private-files.mjs';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const mode = (p) => statSync(p).mode & 0o777;
const scratch = () => mkdtempSync(join(tmpdir(), 'mk31b-'));

describe('legal issue 31b: owner-only export files', () => {
  test('P1: privateDir leaves 0700, new or already there', () => {
    const fresh = join(scratch(), 'out', 'export');
    privateDir(fresh);
    assert.equal(mode(fresh), 0o700);
    const there = join(scratch(), 'export');
    mkdirSync(there, { mode: 0o755 });
    chmodSync(there, 0o755);
    privateDir(there);
    assert.equal(mode(there), 0o700, 'a directory git made at 0755 is narrowed');
  });

  test('P2: privateStream and writePrivate leave 0600 with only the new text, over an old 0644 file, under umask 000', async () => {
    const old = process.umask(0o000);
    try {
      const dir = scratch();
      const a = join(dir, 'accounts.jsonl');
      writeFileSync(a, 'an earlier run, much longer than the new text\n');
      chmodSync(a, 0o644);
      const out = privateStream(a);
      out.write('{"new":1}\n');
      await new Promise((r) => out.end(r));
      assert.equal(mode(a), 0o600);
      assert.equal(readFileSync(a, 'utf8'), '{"new":1}\n', 'replaced, not appended to or overlaid');

      const p = join(dir, 'firestore-profile.json');
      writeFileSync(p, 'old');
      chmodSync(p, 0o644);
      writePrivate(p, '{}');
      assert.equal(mode(p), 0o600);
      assert.equal(readFileSync(p, 'utf8'), '{}');
    } finally {
      process.umask(old);
    }
  });

  test('P3: eraseExport removes every .jsonl and nothing else', () => {
    const dir = scratch();
    for (const f of ['accounts.jsonl', '_messages.jsonl', 'manifest.json', 'notes.txt', 'accounts.jsonl.bak']) writeFileSync(join(dir, f), 'x');
    assert.deepEqual(eraseExport(dir), ['_messages.jsonl', 'accounts.jsonl']);
    assert.deepEqual(readdirSync(dir).sort(), ['accounts.jsonl.bak', 'manifest.json', 'notes.txt']);
  });

  const erase = (dir, ...args) => spawnSync(process.execPath, [join(SRC, 'erase-export.mjs'), ...args],
    { env: { ...process.env, EXPORT_DIR: dir }, encoding: 'utf8' });

  test('P4: export:erase lists without --yes, removes the documents with it, and is quiet on nothing', () => {
    const dir = scratch();
    for (const f of ['accounts.jsonl', 'requests.jsonl', 'manifest.json']) writeFileSync(join(dir, f), 'x');
    const dry = erase(dir);
    assert.equal(dry.status, 1);
    assert.match(dry.stderr, /2 exported files .* would be removed/);
    assert.match(dry.stderr, /nothing removed/);
    assert.equal(readdirSync(dir).length, 3, 'nothing removed without --yes');

    const yes = erase(dir, '--yes');
    assert.equal(yes.status, 0, yes.stderr);
    assert.match(yes.stderr, /removed 2 exported files/);
    assert.deepEqual(readdirSync(dir), ['manifest.json']);

    assert.equal(erase(dir, '--yes').status, 0, 'nothing left is not an error');
    assert.equal(erase(join(dir, 'missing')).status, 0, 'no directory is not an error');
  });

  test('P5: export.mjs and profile.mjs write through the helpers', () => {
    const exp = readFileSync(join(SRC, 'export.mjs'), 'utf8');
    assert.match(exp, /privateDir\(OUT\)/);
    assert.match(exp, /const out = privateStream\(file\)/);
    assert.doesNotMatch(exp, /createWriteStream\(/, 'no file is opened around the helper');
    assert.doesNotMatch(exp, /mkdirSync\(/, 'no directory is made around the helper');
    const prof = readFileSync(join(SRC, 'profile.mjs'), 'utf8');
    assert.match(prof, /writePrivate\(path, /);
    assert.doesNotMatch(prof, /writeFileSync\(/);
  });
});
