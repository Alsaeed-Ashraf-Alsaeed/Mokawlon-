// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every folder `backend/tools/saip_package.mjs` names as a work's source is a folder of the repository, with files of
// that work's kinds in it.
//
// The SAIP deposit described its second work («موقع مقاولون وخدماته الخلفية») from a root `functions` for months after
// the Cloud Functions moved to `backend/functions`. The tool's `collect()` swallows a folder it cannot read, so the
// package came out with the website alone and said nothing (the owner, 9 Dec 2026: «4-a», the old root becomes
// `backend/functions`, not the new backend folders). The tool renders its PDFs when it is loaded, so it cannot be
// imported and asked: this reads its WORKS table as text, the way copyright-headers-args.test.mjs reads ROOTS.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../src/phone-census.mjs';

const source = readFileSync(join(REPO, 'backend/tools/saip_package.mjs'), 'utf8');
const table = source.match(/const WORKS = \[\n([\s\S]*?)\n\];/);
const works = [...(table?.[1] ?? '').matchAll(/id: "([^"]+)",[\s\S]*?roots: \[([^\]]*)\],\s*exts: \[([^\]]*)\],/g)].map((m) => ({
  id: m[1],
  roots: [...m[2].matchAll(/"([^"]+)"/g)].map((r) => r[1]),
  exts: [...m[3].matchAll(/"([^"]+)"/g)].map((e) => e[1]),
}));
const ids = [...(table?.[1] ?? '').matchAll(/^\s*id: "([^"]+)",/gm)].map((m) => m[1]);

// The folders the tool itself skips, read from its own text so a folder it skips is never what makes a root pass here.
const skipped = new Set([...(source.match(/const EXCLUDE_DIRS = new Set\(\[([\s\S]*?)\]\);/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]));

describe('every root the SAIP package names is a folder of the repository, with its work\'s files in it', () => {
  test('the WORKS table is where this test reads it, and every work in it was read', () => {
    assert.ok(table, 'no `const WORKS = [ … ];` in the tool');
    assert.ok(skipped.has('node_modules'), 'the tool\'s EXCLUDE_DIRS was not read');
    assert.deepEqual(works.map((w) => w.id), ids, 'a work whose roots or exts this test could not read');
  });
  test('two works, as the deposit has them: the app, and the website with its Cloud Functions', () => {
    assert.deepEqual(works.map((w) => [w.id, w.roots]), [
      ['work1-flutter-app', ['mobile-app/lib']],
      ['work2-web-and-backend', ['webapp/src', 'backend/functions']],
    ]);
  });
  for (const { id, roots, exts } of works) {
    for (const root of roots) {
      test(`${id}: ${root} exists and holds a ${exts.join(' or ')} file`, () => {
        const dir = join(REPO, root);
        assert.ok(existsSync(dir) && statSync(dir).isDirectory(), `${root} is not a folder of the repository: the package would describe ${id} without it, silently`);
        const any = (d) => readdirSync(d, { withFileTypes: true }).some((e) =>
          e.isDirectory() ? !skipped.has(e.name) && !e.name.startsWith('.') && any(join(d, e.name)) : exts.some((x) => e.name.endsWith(x)));
        assert.ok(any(dir), `${root} holds no ${exts.join('/')} file the tool would read`);
      });
    }
  }
});
