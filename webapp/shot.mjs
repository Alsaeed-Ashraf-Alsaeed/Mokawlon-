import { chromium } from "playwright";
const [,, url, out, w, h, full] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +(w||1440), height: +(h||900) }, deviceScaleFactor: 1 });
await p.goto(url, { waitUntil: "networkidle", timeout: 45000 }).catch(()=>{});
await p.waitForTimeout(900);
await p.screenshot({ path: out, fullPage: full === "full" });
await b.close();
