import { chromium } from "playwright";
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, locale: "ar-SA" });
const p = await ctx.newPage();
for (const path of ["/contractors", "/marketplace"]) {
  await p.goto("https://mokawlon.vercel.app" + path, { waitUntil: "networkidle" });
  const culprits = await p.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    for (const el of document.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > vw + 2 || r.left < -2)) {
        bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0,3).join(".")} left=${Math.round(r.left)} right=${Math.round(r.right)} w=${Math.round(r.width)}`);
      }
      if (bad.length > 8) break;
    }
    return { vw, scrollW: document.documentElement.scrollWidth, bad };
  });
  console.log(path, JSON.stringify(culprits, null, 1));
}
await b.close();
