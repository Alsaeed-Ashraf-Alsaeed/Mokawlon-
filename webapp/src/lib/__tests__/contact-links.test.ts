// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHICH NUMBER A CONTACT LINK DIALS, across every page at once.
//
// ## Why a source scan and not a page test
//
// `diff_boards` — the Phase B acceptance gate — compares which ROWS a list
// serves and in what ORDER. It cannot see a detail page publishing a column the
// API withholds, and every finding of this class so far has lived exactly in
// that gap (`mokawlon-e6`). The column side needs its own gate and this is its
// first form.
//
// The property is one sentence: A CONTACT LINK DIALS THE ADVERTISED NUMBER,
// NEVER THE ACCOUNT'S LOGIN NUMBER. `backend/core/src/listing-detail.ts:228` says
// it in capitals for the API — "A null contact means no call button, not the
// login" — because `contact_phone` is what a seller chose to publish and
// `accounts.phone` is the credential they authenticate with.
//
// The webapp had `(l.contactPhone || l.ownerPhone)` on marketplace and
// `(p.contactPhone || p.ownerPhone)` on properties. Two things hid it: it is a
// detail-page column, so the row-level gate is blind to it, and it only fired on
// the SUBSET of adverts with a blank contact, so a spot check landing on a
// populated row saw nothing.
//
// A text scan is a weak instrument in general and the right one here, because
// the regression is textual: somebody re-adds the `||`. The repo already uses
// ratchets of this shape for phone literals. What keeps it honest is the
// positive control at the bottom — the detector is run against a string that
// SHOULD trip it, so an expression that stops matching cannot pass as an absence.
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const APP = new URL("../../app", import.meta.url).pathname;

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return pages(full);
    return name.endsWith(".tsx") || name.endsWith(".ts") ? [full] : [];
  });
}

/**
 * The file with its COMMENTS REMOVED, because a text guard should read code.
 *
 * The first run of this test red on its own documentation: the fix's comment
 * quotes the expression it replaced — `(l.contactPhone || l.ownerPhone)` — and
 * the detector cannot tell a warning from the thing warned about. Describing a
 * forbidden pattern is one more occurrence of it, which is a known shape here
 * and arrived within a minute of the guard existing.
 *
 * Block comments and whole-line `//` comments only. A naive `//` strip would eat
 * `https://wa.me/…`, which is the exact expression this file is about — so the
 * line comment rule requires `//` to be the first non-space on the line, and the
 * control below proves a URL survives it.
 */
function code(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(?:\/\/|\*)/.test(l))
    .join("\n");
}

/** Every `tel:` / `wa.me/` interpolation, with the expression it dials. */
function contactLinks(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(?:tel:|wa\.me\/)\$\{([^}]*)\}/g)) out.push(m[1]);
  return out;
}

/** A login number reached for as a contact: the shape this file forbids. */
const LOGIN_FALLBACK = /\b\w+Phone\s*\|\|\s*[\w.]*(?:ownerPhone|publisherPhone|phone)\b/;

describe("a contact link dials the advertised number, never the login one", () => {
  const files = pages(APP);

  it("the scan actually reaches the pages it is about", () => {
    // An absence sited in an empty search is not an absence.
    expect(files.length).toBeGreaterThan(20);
    for (const known of ["marketplace", "properties", "ads"]) {
      expect(files.some((f) => f.includes(known))).toBe(true);
    }
    const withLinks = files.filter((f) => contactLinks(code(readFileSync(f, "utf8"))).length > 0);
    expect(withLinks.length).toBeGreaterThan(0);
  });

  it("NO PAGE FALLS BACK FROM AN ADVERTISED CONTACT TO A LOGIN NUMBER", () => {
    const bad = files
      .map((f) => ({ f, m: LOGIN_FALLBACK.exec(code(readFileSync(f, "utf8"))) }))
      .filter((x) => x.m !== null)
      .map((x) => `${x.f.slice(APP.length)}: ${x.m![0]}`);
    expect(bad, "a blank advertised contact means NO call button, not the login "
      + "number — see backend/core/src/listing-detail.ts:228").toEqual([]);
  });

  it("and no contact link interpolates an owner or publisher number directly", () => {
    const bad: string[] = [];
    for (const f of files) {
      for (const expr of contactLinks(code(readFileSync(f, "utf8")))) {
        if (/ownerPhone|publisherPhone|publisher\.phone/.test(expr)) {
          bad.push(`${f.slice(APP.length)}: ${expr}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("THE DETECTOR FIRES on the exact code that was there", () => {
    // The positive control, and it is not optional: both assertions above are
    // "found nothing", which a broken regex also reports. These are the two
    // expressions this file was written against, verbatim.
    expect(LOGIN_FALLBACK.test('const contact = (l.contactPhone || l.ownerPhone).replace(/\\D/g, "");'))
      .toBe(true);
    expect(LOGIN_FALLBACK.test("const contact = (p.contactPhone || p.ownerPhone).trim();"))
      .toBe(true);
    expect(contactLinks("<a href={`tel:${p.ownerPhone}`}>")).toEqual(["p.ownerPhone"]);
    expect(contactLinks("href={`https://wa.me/${publisher.phone}`}")).toEqual(["publisher.phone"]);
    // And it does not fire on the correct form, or it would forbid the fix.
    expect(LOGIN_FALLBACK.test("const contact = l.contactPhone.replace(/\\D/g, '');")).toBe(false);
    expect(LOGIN_FALLBACK.test("const contact = ad.contactPhone.trim();")).toBe(false);

    // THE COMMENT STRIPPER KEEPS CODE AND DROPS PROSE, both directions. The
    // first line is why it exists; the second is what a naive `//` strip would
    // destroy, and it is the very expression this file scans for.
    expect(code("// (l.contactPhone || l.ownerPhone)").trim()).toBe("");
    expect(code("/* (p.contactPhone || p.ownerPhone) */").trim()).toBe("");
    expect(code(' * quoting `(x.contactPhone || x.ownerPhone)`').trim()).toBe("");
    expect(code("href={`https://wa.me/${contact}`}")).toContain("wa.me");
    expect(code("const contact = l.contactPhone;")).toContain("contactPhone");
  });
});
