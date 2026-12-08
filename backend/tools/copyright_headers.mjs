/**
 * Puts a copyright and authorship notice at the top of every source file that
 * the SAIP filing includes.
 *
 * The application names an author and a rights holder; the files themselves
 * said neither. A notice inside the work is what ties the two together for
 * anyone reading the code later — a licensee, a court, or the examiner
 * comparing the covers against the listing.
 *
 * The file set is taken from the same rules `saip_package.mjs` uses, on
 * purpose: a header on a file the filing excludes is noise, and a filed file
 * without one is the gap this exists to close.
 *
 * Idempotent. It looks for the marker before writing, so re-running after new
 * files are added stamps only those. The year a NEW header carries is the fixed `YEAR` below, never the clock, and the
 * marker accepts any four-digit year, so a file stamped in another year is not stamped again.
 *
 *   SAIP_AUTHOR="…" SAIP_OWNER="…" node backend/tools/copyright_headers.mjs [--check | --help]
 *
 * An argument it does not know is REFUSED before anything is read or written. It used to read only `--check` and
 * treat every other argument, `--help` included, as «stamp the whole tree»: asking for help stamped 409 files, webapp/
 * among them, and it bit two agents (`docs/LESSONS.md`, 25 Nov 2026). `backend/etl/test/copyright-headers-args.test.mjs`
 * runs it in a throwaway tree to hold that.
 */

import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";

const USAGE = `usage: node backend/tools/copyright_headers.mjs [--check | --help]
  (no argument)  stamp the notice onto every source file that lacks it
  --check        write nothing; list the files that lack it; exit 1 if there are any
  --help, -h     this text; writes nothing
Any other argument is refused with exit code 2, and nothing is written.`;

const ARGS = process.argv.slice(2);
const KNOWN = new Set(["--check", "--help", "-h"]);
const UNKNOWN = ARGS.filter((a) => !KNOWN.has(a));
if (UNKNOWN.length > 0) {
  console.error(`unknown argument: ${UNKNOWN.join(" ")}\n${USAGE}`);
  process.exit(2);
}
if (ARGS.includes("--help") || ARGS.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}

const ROOT = new URL("../..", import.meta.url).pathname;
const CHECK = ARGS.includes("--check");

const AUTHOR = process.env.SAIP_AUTHOR || "السيد بدير";
const OWNER = process.env.SAIP_OWNER || "مؤسسة فوز المدنية";
// The year of every NEW header: 2026, the year AGENTS.md names for a new file's header. It is a constant and not
// `new Date().getFullYear()` on purpose: with the clock, the marker changed on 1 January 2027, `--check` called every file
// headerless and a stamping run put a SECOND header on every file of the set. Changing it later stamps new files with the
// new year and leaves the stamped ones alone, because the marker below accepts any year.
const YEAR = 2026;

// Mirrors saip_package.mjs. Kept as its own copy rather than imported because
// that file does work on import — it renders PDFs.
const EXCLUDE_DIRS = new Set([
  "node_modules", "build", ".dart_tool", ".next", ".git", ".vercel",
  "ios", "android", "web", "macos", "linux", "windows", "test",
]);
const EXCLUDE_FILES = new Set(["firebase_options.dart", "next-env.d.ts"]);
const ROOTS = [
  ["mobile-app/lib", [".dart"]],
  ["webapp/src", [".ts", ".tsx"]],
  // The Cloud Functions live under backend/ since b2df18186 («Four folders»); a root that is not there stamps and checks nothing,
  // silently, so a test holds every root to a directory that exists (copyright-headers-args.test.mjs).
  ["backend/functions", [".js", ".ts"]],
];

/**
 * What says "this file already carries the notice".
 *
 * It has to be one that cannot occur in the file for any other reason. The
 * first attempt used the platform name and counted fifteen files that merely
 * mention مقاولون in a comment. The second used «جميع الحقوق محفوظة», which is
 * the site footer's own text and appears in the component that renders it. So
 * the marker is the comment line itself, prefix and all: `// © ` and four
 * digits and the owner and a full stop, at the START of a line. Any year, so a
 * file stamped in 2025 or 2031 is not stamped again; never the owner's name
 * alone, and never the phrase alone.
 */
const NOTICE = `// © ${YEAR} ${OWNER}.`;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const MARKER = new RegExp(`^// © \\d{4} ${escapeRe(OWNER)}\\.`, "m");

function collect(dir, exts, acc = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return acc; }
  for (const name of entries) {
    if (EXCLUDE_DIRS.has(name) || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collect(full, exts, acc);
    else if (exts.includes(extname(name)) && !EXCLUDE_FILES.has(name)) {
      if (full.includes("/generated/")) continue;
      acc.push(full);
    }
  }
  return acc;
}

/**
 * Four lines, and no more.
 *
 * Every file in this codebase opens with a doc comment explaining what it is
 * and why, and those comments are the reason the code reads the way it does. A
 * long legal banner above each one buries the sentence a reader actually needs
 * under boilerplate they will learn to skip — and they would skip the notice
 * with it. Short enough to read once per file is the point.
 */
const header = () => `// منصة مقاولون
${NOTICE} جميع الحقوق محفوظة.
// المؤلف: ${AUTHOR}
`;

const files = ROOTS.flatMap(([r, exts]) => collect(join(ROOT, r), exts));
let stamped = 0, already = 0;
const missing = [];

for (const f of files) {
  const src = readFileSync(f, "utf8");
  if (MARKER.test(src)) { already++; continue; }
  if (CHECK) { missing.push(f); continue; }

  // A shebang, if any, has to stay on line one or the file stops executing.
  const shebang = src.startsWith("#!") ? src.slice(0, src.indexOf("\n") + 1) : "";
  const body = src.slice(shebang.length);
  writeFileSync(f, shebang + header() + body);
  stamped++;
}

if (CHECK) {
  console.log(`${files.length} files, ${already} carry the notice, ${missing.length} do not`);
  for (const m of missing.slice(0, 20)) console.log(`  ${m.replace(ROOT, "")}`);
  process.exit(missing.length ? 1 : 0);
}
console.log(`${files.length} files: ${stamped} stamped, ${already} already had it`);
