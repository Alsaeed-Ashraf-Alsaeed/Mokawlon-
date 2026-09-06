import { chromium } from "playwright";
const [,, url, prefix, w, h] = process.argv;
const W = +(w||1440), H = +(h||900);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H } });
await p.goto(url, { waitUntil: "networkidle", timeout: 45000 }).catch(()=>{});
await p.waitForTimeout(800);
const total = await p.evaluate(() => document.body.scrollHeight);
const steps = Math.min(9, Math.ceil(total / H));
for (let i = 0; i < steps; i++) {
  await p.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), i * H);
  await p.waitForTimeout(650);
  await p.screenshot({ path: `${prefix}-${i}.png` });
}
console.log(`${steps} shots, page ${total}px`);
await b.close();
