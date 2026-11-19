// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { PRIVACY } from "@/lib/generated/legal";

/**
 * What the privacy policy says, held to what the site does (PP-1, 14 October 2026).
 *
 * generatedDrift.test.ts holds this copy to the app's text, and 0170_config.test.mjs holds the published
 * version to its fingerprint. These hold the text to the code: the parties a page can reach, the one place
 * the site reads the device's location, the date a version of the text was published, and the two hosted
 * pages built from the same Dart.
 */
const SRC = join(process.cwd(), "src");
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/** The party each host the site's security policy admits belongs to, as «ثالثًا» names it. Written out. */
const PARTY_OF: [RegExp, string][] = [
  [/(?:^|\.)(?:googleapis\.com|firebaseio\.com|cloudfunctions\.net|run\.app|firebasestorage\.app|firebaseapp\.com|google\.com|gstatic\.com)$/, "Google (خدمات Firebase)"],
  // gstatic.com: Google's reCAPTCHA script, which Firebase's SMS sign-in draws (smsEngine.ts) — Firebase Authentication's.
  [/(?:^|\.)mapbox\.com$/, "Mapbox"],
  [/^eauthenticate\.saudibusiness\.gov\.sa$/, "المركز السعودي للتنافسية والأعمال"],
];

/**
 * Hosts that are ours, and so no party to name: the store box (files.mokawlon.com, W-2c), which serves the photos
 * uploaded through the new backend. Exact names, written out: another host of ours is added here deliberately, and a
 * host under our domain that is somebody else's service is a party like any other.
 */
const OURS = new Set(["files.mokawlon.com"]);

/** Each version of the text, by its fingerprint, and the «آخر تحديث» it was published under. Written out. */
const DATED: Record<string, string> = {
  "privacy-bef9fcef67c2": "29 أغسطس 2026",
  "privacy-922b6304ba05": "14 أكتوبر 2026",
};

describe("the privacy policy says what the site does", () => {
  const sharing = PRIVACY.split("ثالثًا: مع من تتم المشاركة")[1]?.split("رابعًا:")[0] ?? "";

  it("names, in its closed list, the party of every host a page here may reach", () => {
    // «حصرًا»: the list is closed, so a host the policy admits and the list does not name is a disclosure
    // the policy denies. Read from proxy.ts, the definer of what a page can reach.
    expect(sharing).toContain("ومع الجهات التالية حصرًا");
    const proxy = read("src/proxy.ts");
    const shared = proxy.match(/const SHARED_DIRECTIVES = \[([\s\S]*?)\];/);
    const scripts = proxy.match(/const SCRIPT_HOSTS =\s*"([^"]*)"/);
    expect(shared && scripts, "the policy's directives moved in proxy.ts").toBeTruthy();
    const sources = [...shared![1].matchAll(/"([^"]*)"/g)].flatMap((m) => m[1].split(" ")).concat(scripts![1].split(" "));
    const hosts = [...new Set(sources.flatMap((s) => s.match(/^(?:https|wss):\/\/([^/\s]+)/)?.[1] ?? []))]
      .map((h) => h.replace(/^\*\./, ""));
    expect(hosts.length, "no host found: the parse is broken, not the policy").toBeGreaterThan(5);
    for (const host of hosts.filter((h) => !OURS.has(h))) {
      const party = PARTY_OF.find(([pattern]) => pattern.test(host))?.[1];
      expect(party, `${host} belongs to no party the list names: name it in «ثالثًا» first`).toBeDefined();
      expect(sharing, `${host}: «ثالثًا» does not name ${party}`).toContain(`\n- ${party}:`);
    }
  });

  it("dates each version of its text, and gives a new one a date of its own", () => {
    // The policy promises the date of its last update at its top («ثامنًا»). A text that changes moves its
    // fingerprint, so it is missing here until somebody gives it the date it was published under.
    const version = `privacy-${createHash("sha256").update(PRIVACY, "utf8").digest("hex").slice(0, 12)}`;
    expect(DATED[version], `${version}: the text changed — add it here with its date, and move «آخر تحديث» to it`).toBeDefined();
    expect(PRIVACY).toContain(`آخر تحديث: ${DATED[version]}`);
    expect(new Set(Object.values(DATED)).size, "two versions under one «آخر تحديث»").toBe(Object.keys(DATED).length);
  });

  it("says the site reads the device's location on «موقعي الحالي», which is the only place it does, and the header lets it", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? (e.name === "__tests__" ? [] : walk(join(dir, e.name))) : [join(dir, e.name)]);
    const callers = walk(SRC)
      .filter((f) => /\.[jt]sx?$/.test(f) && /navigator\.geolocation\.(?:getCurrentPosition|watchPosition)/.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f))
      .sort();
    // The property map's own «موقعي الحالي» went with its phase-2 port (the app's map has none, 3eb0ef22): the
    // location picker is the one reader left, and the policy's sentence stays true of it.
    expect(callers, "a new reader of the device's location: tell the policy first").toEqual([
      "components/map/LocationPicker.tsx",
    ]);
    for (const caller of callers) expect(read(join("src", caller)), caller).toContain("موقعي الحالي");
    expect(PRIVACY).toContain("إلا حين تضغط زر «موقعي الحالي» على الخريطة وتأذن بذلك في متصفحك");
    // `geolocation=()` made the button do nothing in Chromium while WebKit read the location anyway.
    expect(read("next.config.ts")).toContain('value: "camera=(), microphone=(), geolocation=(self), interest-cohort=()"');
  });

  it("is hosted as backend/tools/build_site.mjs builds it, and so is the support page", () => {
    // The hosted pages are a second copy: one drifted from the app's text, and the support page's complaints
    // section was written into the HTML and never into the script, which deleted it on its next run.
    const run = spawnSync(process.execPath, [join(process.cwd(), "..", "backend/tools/build_site.mjs"), "--check"], { encoding: "utf8" });
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(run.stdout).toContain("same site/privacy/index.html");
    expect(run.stdout).toContain("same site/support/index.html");
  });
});
