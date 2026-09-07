/**
 * Walks the live site in a real browser, screenshots every page, and records
 * what only a browser can see: console errors, failed network requests, broken
 * images, and pages that render empty despite returning 200.
 *
 * `curl` proved every route returns 200. That is not the same as working — a
 * page can answer 200 and still paint nothing because a client component threw,
 * an image 403'd, or a font never arrived.
 *
 *   node scripts/audit-live.mjs [baseUrl]
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.argv[2] ?? "https://mokawlon-elsaid-s-projects.vercel.app";
const OUT = "audit";

const enc = encodeURIComponent;
const PAGES = [
  ["home", "/"],
  ["contractors", "/contractors"],
  ["city-riyadh", `/contractors/${enc("الرياض")}`],
  ["city-trade", `/contractors/${enc("الرياض")}/${enc("كهربائي")}`],
  ["trades", "/trades"],
  ["trade-electrician", `/trades/${enc("كهربائي")}`],
  ["contractor-profile", `/contractor/${enc("+966556549215")}`],
  ["marketplace", "/marketplace"],
  ["ideas", "/ideas"],
  ["cost-estimator", "/cost-estimator"],
  ["requests", "/requests"],
  ["request-quote", "/request-quote"],
  ["login", "/login"],
  ["join", "/join"],
  ["terms", "/terms"],
  ["privacy", "/privacy"],
  // The complaints register is a licensing obligation, not a nice-to-have:
  // it gets swept like every other public page so a console error or a
  // layout break on it is caught here rather than by a regulator.
  ["complaints", "/complaints"],
  ["complaints-track", "/complaints/track"],
  ["complaints-policy", "/complaints/policy"],
  ["not-found", "/this-does-not-exist"],
];

/** Chrome's own noise, plus third-party telemetry we do not control. */
const IGNORE = [
  /favicon/i,
  /_vercel\/(insights|speed-insights)/i,
  /Download the React DevTools/i,
];

/**
 * Requests that failing is normal.
 *
 * Next prefetches a route's payload (`?_rsc=`) when a link enters the viewport
 * and aborts it when the link leaves or the page unloads. An aborted prefetch
 * is the mechanism working, not a broken request — treating it as a failure
 * buried the real findings under 60 lines of noise on the first run.
 */
const benignRequest = (line) =>
  /_rsc=/.test(line) && /ERR_ABORTED/.test(line);

const noise = (text) => IGNORE.some((r) => r.test(text));

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const report = [];

for (const [name, path] of PAGES) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "ar-SA",
    // A real UA: some hosts serve differently to headless defaults.
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36",
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const failedRequests = [];
  const pageErrors = [];

  page.on("console", (m) => {
    const t = m.text();
    const expected404 = name === "not-found" && /404/.test(t);
    if (m.type() === "error" && !noise(t) && !expected404) consoleErrors.push(t.slice(0, 300));
  });
  page.on("pageerror", (e) => pageErrors.push(String(e).slice(0, 300)));
  page.on("requestfailed", (r) => {
    const line = `${r.failure()?.errorText} ${r.url()}`;
    if (!noise(r.url()) && !benignRequest(line)) failedRequests.push(line.slice(0, 170));
  });
  page.on("response", (r) => {
    // The not-found probe is supposed to 404; anything else at >=400 is real.
    const expected404 = name === "not-found" && r.url().endsWith(path);
    if (r.status() >= 400 && !noise(r.url()) && !expected404) {
      failedRequests.push(`HTTP ${r.status()} ${r.url().slice(0, 140)}`);
    }
  });

  let status = 0;
  try {
    const res = await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
    status = res?.status() ?? 0;
  } catch (e) {
    pageErrors.push(`navigation: ${String(e).slice(0, 200)}`);
  }

  // Give lazy images and any client render a beat to settle.
  await page.waitForTimeout(1200);

  const facts = await page.evaluate(() => {
    const imgs = [...document.images];
    return {
      title: document.title,
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
      h1: document.querySelector("h1")?.textContent?.trim() ?? null,
      textLength: (document.body.innerText || "").trim().length,
      images: imgs.length,
      brokenImages: imgs
        .filter((i) => i.complete && i.naturalWidth === 0)
        .map((i) => i.currentSrc || i.src)
        .slice(0, 5),
      links: document.querySelectorAll("a[href]").length,
      // A control with no accessible name is invisible to a screen reader.
      unnamedControls: [...document.querySelectorAll("button, a[href], input, select, textarea")]
        .filter((el) => {
          if (el.getAttribute("aria-hidden") === "true") return false;
          const name =
            el.getAttribute("aria-label") ||
            el.getAttribute("title") ||
            el.textContent?.trim() ||
            (el.labels && el.labels.length) ||
            el.getAttribute("placeholder");
          return !name;
        })
        .map((el) => el.tagName.toLowerCase() + (el.className ? `.${String(el.className).split(" ")[0]}` : ""))
        .slice(0, 5),
      // Anything wider than the viewport means a horizontal scrollbar.
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    };
  });

  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });

  report.push({ name, path, status, ...facts, consoleErrors, pageErrors, failedRequests });
  await context.close();
}

await browser.close();
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));

/* --------------------------------------------------------------- summary */

let problems = 0;
for (const r of report) {
  const issues = [];
  const expect404 = r.name === "not-found";
  if (expect404 ? r.status !== 404 : r.status !== 200) issues.push(`status ${r.status}`);
  if (r.textLength < 200) issues.push(`renders almost nothing (${r.textLength} chars)`);
  if (!r.h1) issues.push("no <h1>");
  if (r.dir !== "rtl" || r.lang !== "ar") issues.push(`dir=${r.dir} lang=${r.lang}`);
  if (r.brokenImages.length) issues.push(`${r.brokenImages.length} broken images`);
  if (r.overflowX) issues.push("horizontal overflow");
  if (r.pageErrors.length) issues.push(`${r.pageErrors.length} page errors`);
  if (r.consoleErrors.length) issues.push(`${r.consoleErrors.length} console errors`);
  if (r.failedRequests.length) issues.push(`${r.failedRequests.length} failed requests`);

  if (issues.length) {
    problems++;
    console.log(`\n✗ ${r.name}  (${r.path})`);
    for (const i of issues) console.log(`    ${i}`);
    for (const e of [...r.pageErrors, ...r.consoleErrors].slice(0, 3)) console.log(`      ! ${e}`);
    for (const f of r.failedRequests.slice(0, 3)) console.log(`      → ${f}`);
    for (const b of r.brokenImages.slice(0, 2)) console.log(`      img ${b.slice(0, 110)}`);
  } else {
    console.log(`✓ ${r.name.padEnd(20)} ${String(r.status).padEnd(4)} ${r.textLength} chars, ${r.images} imgs, ${r.links} links`);
  }
}
console.log(`\n${report.length - problems}/${report.length} clean. Screenshots in ${OUT}/`);
