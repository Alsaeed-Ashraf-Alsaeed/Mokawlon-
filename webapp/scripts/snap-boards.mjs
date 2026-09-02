import { chromium } from "playwright";
const BASE = "https://mokawlon.vercel.app";
const b = await chromium.launch();
for (const [name, path] of [["requests-board", "/requests"], ["marketplace-board", "/marketplace"]]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, locale: "ar-SA" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0,150)));
  await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
  await p.waitForTimeout(600);
  await p.screenshot({ path: `audit/${name}.png` });
  console.log(name, "errors:", errs.length ? errs : "none");
  await ctx.close();
}
await b.close();
