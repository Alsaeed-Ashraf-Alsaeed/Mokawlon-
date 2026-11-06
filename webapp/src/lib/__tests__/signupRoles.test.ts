// منصة مقاولون — the two accounts are named and described on the site as the app names them (SIGNUP-ROLES, SIGNUP-GUIDE,
// ACCOUNT-SHEET; owner, 6 Nov 2026): every sentence held to the Dart declaration it was copied from, by reading the Dart,
// so a word changed on either side turns this red.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ACCOUNT_SHEET_LINE, SIGNUP_COMPARISON, SIGNUP_GUIDE, SIGNUP_ROLES, SIGNUP_SUBTITLES, SIGNUP_WALL_COPY, roleLabel,
} from "../signupRoles";

const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
const wall = repo("mobile-app/lib/ui/pages/signup_wall_page.dart");

/** The block of a top-level `const List<T> name = <T>[ … ];`. */
function list(name: string): string {
  const start = wall.search(new RegExp(`const List<\\w+> ${name} = <\\w+>\\[`));
  expect(start, name).toBeGreaterThanOrEqual(0);
  return wall.slice(start, wall.indexOf("\n];", start));
}
/** The single-quoted literals of a stretch of Dart, in order. An interpolated one (`$x`) is not a copyable sentence:
 *  none may be among the lists compared here, and the wall's one (`${widget.phone}`) is left to the page's own test. */
const literals = (src: string) =>
  // Comment lines first: their apostrophes ("the page's") would pair with a string's quote.
  [...src.replace(/^\s*\/\/.*$/gm, "").matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
/** The literals of `field: <String>[ … ]` inside one role's block. */
function strings(block: string, field: string): string[] {
  const start = block.indexOf(`${field}: <String>[`);
  expect(start, field).toBeGreaterThanOrEqual(0);
  return literals(block.slice(start + field.length + 2, block.indexOf("]", start)).replace(/^<String>\[/, ""));
}
const one = (block: string, field: string) => new RegExp(`\\b${field}: '([^']*)'`).exec(block)?.[1];

describe("the two accounts are the app's, word for word", () => {
  it("each role's value, title, who it is for, its one line, what it can and cannot do", () => {
    const blocks = list("signupRoles").split(/\n  SignupRole\(/).slice(1);
    const app = blocks.map((b) => ({
      value: one(b, "value"), title: one(b, "title"), forWhom: one(b, "forWhom"), short: one(b, "short"),
      abilities: strings(b, "abilities"), notFor: strings(b, "notFor"),
    }));
    expect(SIGNUP_ROLES.map((r) => ({ ...r, abilities: [...r.abilities], notFor: [...r.notFor] }))).toEqual(app);
    // CONTROL: both roles were read, with every line of each.
    expect(app.map((r) => [r.value, r.abilities.length, r.notFor.length])).toEqual([["customer", 7, 2], ["contractor", 8, 1]]);
  });

  it("the guide and the comparison, row for row", () => {
    expect([...SIGNUP_GUIDE]).toEqual(literals(list("signupGuide")));
    const rows = [...list("signupComparison").matchAll(/SignupDifference\('([^']*)', customer: (true|false), contractor: (true|false)\)/g)]
      .map((m) => ({ label: m[1], customer: m[2] === "true", contractor: m[3] === "true" }));
    expect(SIGNUP_COMPARISON.map((r) => ({ ...r }))).toEqual(rows);
    expect(rows).toHaveLength(8);
    expect(SIGNUP_GUIDE).toHaveLength(3);
  });

  it("no sentence compared is an interpolation", () => {
    const all = [...SIGNUP_GUIDE, ...SIGNUP_ROLES.flatMap((r) => [r.title, r.forWhom, r.short, ...r.abilities, ...r.notFor]),
      ...SIGNUP_COMPARISON.map((r) => r.label)];
    for (const s of all) expect(s).not.toMatch(/\$/);
  });

  it("the wall's own words, the sheet's line, the forms' subtitles and the profile's name are the app's", () => {
    const quoted = new Set(literals(wall));
    for (const [k, s] of Object.entries(SIGNUP_WALL_COPY)) expect({ k, found: quoted.has(s) }).toEqual({ k, found: true });
    const welcome = repo("mobile-app/lib/ui/pages/welcome_screen.dart");
    expect(literals(welcome)).toContain(ACCOUNT_SHEET_LINE);
    // The sheet's tiles are the roles' title and short, and its last line the guide's last (`signupGuide.last`).
    expect(welcome).toMatch(/title: r\.title,\s*subtitle: r\.short,/);
    expect(welcome).toContain("signupGuide.last");
    const subtitle = (f: string) => /subtitle: '([^']*)'/.exec(repo(`mobile-app/lib/ui/pages/${f}`))?.[1];
    expect(SIGNUP_SUBTITLES).toEqual({ customer: subtitle("customer_login_page.dart"), contractor: subtitle("constructor_login_page.dart") });
    const shell = repo("mobile-app/lib/ui/widgets/profile/profile_shell.dart");
    const m = /return user!\.wasCustomer \? '([^']*)' : '([^']*)';/.exec(shell);
    expect([roleLabel(true), roleLabel(false)]).toEqual([m?.[1], m?.[2]]);
  });
});
