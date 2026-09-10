import { chromium, devices } from "playwright";
import { mkdirSync } from "node:fs";
const BASE = "https://mokawlon-elsaid-s-projects.vercel.app";
const enc = encodeURIComponent;
const PAGES = [
  ["m-home", "/"],
  ["m-contractors", "/contractors"],
  ["m-profile", `/contractor/${enc("+966559020008")}`],
  ["m-marketplace", "/marketplace"],
  ["m-cost", "/cost-estimator"],
  ["m-ideas", "/ideas"],
  ["m-join", "/join"],
];
mkdirSync("audit", { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 13"], locale: "ar-SA" });
for (const [name, path] of PAGES) {
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 }).catch(()=>{});
  await page.waitForTimeout(900);
  const f = await page.evaluate(() => ({
    // A horizontal scrollbar on a phone is the classic RTL/overflow bug.
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    vw: document.documentElement.clientWidth,
    // Anything sticking out past the viewport edge.
    widest: Math.max(0, ...[...document.querySelectorAll("*")]
      .map(el => { const r = el.getBoundingClientRect(); return Math.round(r.right); })),
    tinyText: [...document.querySelectorAll("p,span,a,li")]
      .filter(el => parseFloat(getComputedStyle(el).fontSize) < 11).length,
  }));
  await page.screenshot({ path: `audit/${name}.png`, fullPage: true });
  const bad = f.overflow > 2;
  console.log(`${bad ? "✗" : "✓"} ${name.padEnd(16)} overflow=${f.overflow}px vw=${f.vw} tinyText=${f.tinyText}`);
  await page.close();
}
await browser.close();
