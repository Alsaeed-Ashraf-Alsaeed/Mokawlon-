import { chromium } from "playwright";
const BASE = "https://mokawlon.vercel.app";
const b = await chromium.launch();
const shots = [
  ["profile", `/contractor/${encodeURIComponent("+966559020008")}`, 900],
  ["contractors-filter", "/contractors", 900],
  ["contractors-filtered", "/contractors?city=" + encodeURIComponent("الرياض"), 900],
];
for (const [name, path, h] of shots) {
  const ctx = await b.newContext({ viewport: { width: 390, height: h }, locale: "ar-SA" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0,150)));
  await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
  await p.waitForTimeout(800);
  await p.screenshot({ path: `audit/${name}.png`, fullPage: name === "profile" });
  console.log(name, "errors:", errs.length ? errs : "none");
  await ctx.close();
}
await b.close();
