// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project catalogue and the trades as the reference seed reads them: from the app's Dart, never from the site's
// mirrors.
//
// ## Why
//
// The same reason as `property-catalogue.mjs` (19 Nov 2026): only the site lane may write under webapp/ (owner, 14 and
// 19 Nov 2026), so a catalogue the seed read from `webapp/src/lib/generated/projectSchema.ts` or `services.ts` reached
// the server only after the site regenerated its file — and the server refuses a project whose type is not a row of
// `project_types`, and a trade the catalogue does not hold cannot be asked for at all. On 20 Nov 2026 the owner asked
// for every service to be a project type («every single service should be there»), which adds types and trades the
// server must know before the app offers them.
//
// * The project catalogue is generated from `mobile-app/lib/data/projects/project_schema.dart` on the spot, by the same
//   generator the site's mirror is made with (`--out` a temporary file), and imported.
// * The trades are read from `mobile-app/lib/ui/widgets/service_icons.dart`, the canonical list: every `'label':
//   Icons.name` entry, in order, label trimmed — exactly what the site's drift test
//   (webapp/src/lib/__tests__/generatedDrift.test.ts) holds `services.ts` to.
// * The trades the app still OFFERS are `jobs` in `mobile-app/lib/data.dart`, what every picker lists (`loadJobs`). A trade
//   of the canonical list that `jobs` no longer names is retired (0575, legal issue 19: «عامل»): its row and icon stay for
//   whoever holds it, and nobody can ask for it again.
//
// So a change to either in the app needs `npm run seed:gen` in the same push; the seed test's «regenerating changes
// nothing» says so when it is missing.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GENERATOR = fileURLToPath(new URL('../../tools/generate_project_schema.mjs', import.meta.url));
const ICONS = fileURLToPath(new URL('../../../mobile-app/lib/ui/widgets/service_icons.dart', import.meta.url));
const DATA = fileURLToPath(new URL('../../../mobile-app/lib/data.dart', import.meta.url));

/** The generated module — `PROJECT_TYPES`, `PROJECT_FAMILIES`, the shared blocks and the rest — built from the Dart now. */
export async function loadProjectCatalogue() {
  const dir = mkdtempSync(join(tmpdir(), 'mk-project-catalogue-'));
  try {
    const out = join(dir, 'projectSchema.ts');
    execFileSync(process.execPath, [GENERATOR, '--out', out], { stdio: 'pipe' });
    return await import(pathToFileURL(out).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Every trade of `service_icons.dart`, in order: `{ label, icon }`, the label trimmed, the icon the Material name. */
export function loadTrades() {
  const source = readFileSync(ICONS, 'utf8');
  const trades = [...source.matchAll(/'((?:[^'\\]|\\.)+)':\s*Icons?\.(\w+)/g)]
    .map((m) => ({ label: m[1].trim(), icon: m[2] }));
  if (trades.length === 0) throw new Error('service_icons.dart: no trades read');
  const seen = new Set();
  for (const t of trades) {
    if (seen.has(t.label)) throw new Error(`service_icons.dart: ${t.label} is listed twice`);
    seen.add(t.label);
  }
  return trades;
}

/**
 * `jobs` in `data.dart`, trimmed: the trades the app's pickers offer (0575). Line comments go first, because the list carries
 * its own rules in comments and one of them QUOTES an entry; the same extraction the seed test holds the table to.
 */
export function loadJobs() {
  const block = readFileSync(DATA, 'utf8').match(/List<String> jobs = \[([\s\S]*?)\n\];/);
  if (!block) throw new Error('data.dart: the `jobs` list was not found');
  const body = block[1].split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');
  const jobs = [...body.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].trim());
  // A floor on the extractor: a regex that stops matching would retire every trade.
  if (jobs.length < 70) throw new Error(`data.dart: only ${jobs.length} entries read from \`jobs\``);
  return jobs;
}
