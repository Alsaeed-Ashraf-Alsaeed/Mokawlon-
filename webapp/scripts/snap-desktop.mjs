import { chromium } from "playwright";
const BASE = "https://mokawlon.vercel.app";
const b = await chromium.launch();
const shots = [
  ["d-home", "/", false],
  ["d-contractors", "/contractors", false],
  ["d-requests", "/requests", false],
  ["d-marketplace", "/marketplace", false],
  ["d-landing", `/contractors/${encodeURIComponent("الرياض")}/${encodeURIComponent("كهربائي")}`, true],
  ["d-cost", "/cost-estimator/jeddah", true],
];
for (const [name, path, full] of shots) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: "ar-SA" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0,150)));
  await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
  await p.waitForTimeout(700);
  await p.screenshot({ path: `audit/${name}.png`, fullPage: full });
  console.log(name, "errors:", errs.length ? errs.join(" | ") : "none");
  await ctx.close();
}
await b.close();
