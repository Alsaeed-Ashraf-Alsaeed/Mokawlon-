import fs from "node:fs";
import { chromium } from "playwright";

const [,, cookieFile, outDir, base] = process.argv;
const session = fs.readFileSync(cookieFile, "utf8").trim();
const UID = "+966559020008";

const PAGES = [
  "/me", "/me/profile", "/me/properties", "/me/properties/new",
  "/me/requests", "/me/offers", "/me/chats", "/me/goods", "/me/saved",
  "/me/ads", "/me/ads/new", "/me/ideabooks", "/me/notifications",
  "/me/settings", "/me/verification", "/me/blocked",
  "/admin", "/admin/reports", "/admin/verification", "/admin/ads",
  "/admin/properties",
];

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
await ctx.addCookies([
  { name: "mokawlon_session", value: session, url: base, httpOnly: true, sameSite: "Lax" },
  { name: "mokawlon_uid", value: UID, url: base, sameSite: "Lax" },
]);

const p = await ctx.newPage();
const problems = [];
p.on("pageerror", (e) => problems.push(`JS: ${e.message.slice(0, 140)}`));
p.on("console", (m) => { if (m.type() === "error") problems.push(`console: ${m.text().slice(0, 140)}`); });

for (const route of PAGES) {
  problems.length = 0;
  const res = await p.goto(base + route, { waitUntil: "networkidle", timeout: 45000 }).catch((e) => ({ status: () => `ERR ${e.message.slice(0,60)}` }));
  await p.waitForTimeout(700);
  const name = route.replace(/\//g, "_") || "_root";
  await p.screenshot({ path: `${outDir}/auth${name}.png` });
  const url = p.url().replace(base, "");
  const h1 = await p.locator("h1").first().innerText().catch(() => "(no h1)");
  const overflow = await p.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(
    `${String(res.status?.() ?? "?").padEnd(5)} ${route.padEnd(24)} -> ${url.padEnd(24)} h1="${h1.replace(/\n/g," ").slice(0,28)}"` +
    (overflow > 0 ? `  ⚠ h-overflow ${overflow}px` : "") +
    (problems.length ? `  ⚠ ${problems[0]}` : ""));
}
await b.close();
