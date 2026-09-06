import { chromium } from "playwright";
const BASE = "https://mokawlon.vercel.app";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, locale: "ar-SA", isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", e => errs.push(String(e).slice(0,200)));
p.on("console", m => { if (m.type()==="error") errs.push("console: "+m.text().slice(0,200)); });
await p.goto(BASE + "/", { waitUntil: "networkidle", timeout: 45000 });
await p.screenshot({ path: "audit/drawer-0-closed.png" });

const btn = p.locator('button[aria-controls="mobile-nav"]');
console.log("menu button count:", await btn.count());
await btn.first().click();
await p.waitForTimeout(700);
await p.screenshot({ path: "audit/drawer-1-open.png" });

const panel = p.locator('#mobile-nav');
console.log("panel count:", await panel.count(), "visible:", await panel.isVisible().catch(()=>false));
if (await panel.count()) {
  const box = await panel.boundingBox();
  console.log("panel box:", JSON.stringify(box));
  console.log("viewport w:", 390);
}
// Tap a link and see the pending indicator + navigation
const link = panel.locator('a[href="/contractors"]');
console.log("nav link count:", await link.count());
if (await link.count()) {
  await link.first().click();
  await p.waitForTimeout(150);
  await p.screenshot({ path: "audit/drawer-2-tapped.png" });
  await p.waitForURL("**/contractors", { timeout: 20000 }).catch(() => console.log("nav timeout"));
  await p.waitForTimeout(900);
  await p.screenshot({ path: "audit/drawer-3-after.png" });
  console.log("url now:", p.url());
}
console.log("ERRORS:", errs.length ? errs : "none");
await b.close();
