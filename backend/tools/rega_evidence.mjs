/**
 * Builds the evidence pack that goes with the reply to REGA.
 *
 * Every page is captured from **production**, and the tracking page is
 * captured *filled in* — the form is completed with the real case number and
 * the phone it was filed under, submitted, and photographed showing the answer.
 * A screenshot of an empty lookup form proves a form exists; it does not prove
 * a register does.
 *
 * What it evidences, against REGA's eight points:
 *   2, 3, 6  the complaints page — the form and the published stages
 *   4, 5     رقم القيد and تاريخ القيد on a real case
 *   5, 6     مدة المعالجة and the dated سجل الإجراءات
 *   6        the policy document
 *
 *   node backend/tools/rega_evidence.mjs
 */

import { mkdirSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../webapp/node_modules/playwright/index.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const OUT = join(ROOT, "rega-evidence");
const SITE = process.env.SITE || "https://mokawlon.com";

/** The commissioning case, and the phone it was filed under. */
const CASE = process.env.CASE || "MK-2026-000001";
const PHONE = process.env.PHONE || "0559020008";

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 1000 },
  deviceScaleFactor: 2,
  locale: "ar-SA",
});

const shots = [];

async function capture(id, title, evidences, prepare) {
  const page = await ctx.newPage();
  await page.goto(`${SITE}${prepare.path}`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(900);
  if (prepare.act) await prepare.act(page);
  const file = join(OUT, `${id}.png`);
  await page.screenshot({ path: file, fullPage: true });
  shots.push({ id, title, evidences, file: `${id}.png` });
  console.log(`  ${id}`);
  await page.close();
}

// 1 — the page, the form, and the published procedure with its times.
await capture("1-complaints-page", "صفحة استقبال الشكاوى ونموذج تقديمها",
  "النقاط ٢ و ٣ و ٦", { path: "/complaints" });

// 2 — the published policy.
await capture("2-complaints-policy", "سياسة معالجة الشكاوى",
  "النقطة ٦", { path: "/complaints/policy" });

// 3 — a real case, looked up: number, date, duration, action log.
await capture("3-case-tracked",
  `متابعة الشكوى ${CASE} — رقم القيد وتاريخه ومدة المعالجة وسجل الإجراءات`,
  "النقاط ٤ و ٥ و ٦",
  {
    path: "/complaints/track",
    act: async (page) => {
      // Filled in and submitted, so the screenshot carries the answer rather
      // than an empty form.
      const inputs = page.locator("form input");
      await inputs.nth(0).fill(CASE);
      await inputs.nth(1).fill(PHONE);
      await page.getByRole("button", { name: /عرض حالة الشكوى/ }).click();
      await page.waitForTimeout(3500);
    },
  });

// 4, 5 — the same register inside the app.
//
// REGA refused the app *and* the site, and the reply says the register is in
// both. Three website exhibits do not evidence that half. These are rendered
// from the app's own widgets by `test/complaints_goldens_test.dart`, so they
// are the screens themselves rather than a mock-up.
const GOLDENS = join(ROOT, "mobile-app/test/goldens");
for (const [file, title, evidences] of [
  ["app-complaints-form.png",
   "التطبيق — شاشة تقديم الشكوى وإجراءات المعالجة المعلنة",
   "النقاط ٢ و ٣ و ٦ (داخل التطبيق)"],
  ["app-complaints-policy.png",
   "التطبيق — سياسة معالجة الشكاوى",
   "النقطة ٦ (داخل التطبيق)"],
]) {
  const src = join(GOLDENS, file);
  if (!existsSync(src)) {
    console.log(`  missing ${file} — run: flutter test test/complaints_goldens_test.dart --update-goldens`);
    continue;
  }
  copyFileSync(src, join(OUT, file));
  shots.push({ id: file.replace(/\.png$/, ""), title, evidences, file });
  console.log(`  ${file}`);
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" })
  .format(new Date());

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
  @page { size: A4; margin: 14mm 12mm; }
  body { font: 11px/1.8 -apple-system, "Segoe UI", Tahoma, sans-serif; color:#111; }
  .cover { page-break-after: always; padding-top: 50mm; text-align:center; }
  .cover h1 { font-size:22px; margin:0 0 8px; }
  .cover .sub { color:#555; font-size:13px; }
  .cover .meta { margin-top:26px; font-size:12px; color:#444; line-height:2; }
  table { width:100%; border-collapse:collapse; margin:26px auto 0; max-width:150mm;
          font-size:11px; }
  th,td { border:1px solid #ddd; padding:7px 9px; text-align:right; }
  th { background:#f4f4f4; }
  .shot { page-break-before: always; }
  .shot h2 { font-size:14px; margin:0 0 2px; }
  .shot .ev { font-size:11px; color:#306543; margin:0 0 8px; font-weight:700; }
  .shot img { width:100%; border:1px solid #ddd; }
</style></head><body>

<div class="cover">
  <h1>مرفقات الرد على ملاحظات الهيئة</h1>
  <p class="sub">منصة مقاولون — سجل الشكاوى</p>
  <div class="meta">
    الموقع: ${SITE}<br>
    رقم القيد المستخدم كنموذج: ${CASE}<br>
    تاريخ الإصدار: ${today}
  </div>
  <table>
    <tr><th>المرفق</th><th>يثبت</th></tr>
    ${shots.map((s) => `<tr><td>${s.title}</td><td>${s.evidences}</td></tr>`).join("\n    ")}
  </table>
</div>

${shots.map((s) => `<div class="shot">
  <h2>${s.title}</h2>
  <p class="ev">يثبت: ${s.evidences}</p>
  <img src="${s.file}">
</div>`).join("\n")}
</body></html>`;

const htmlPath = join(OUT, "evidence.html");
writeFileSync(htmlPath, html);

const page = await ctx.newPage();
await page.goto(`file://${htmlPath}`, { waitUntil: "load" });
await page.pdf({
  path: join(OUT, "rega-evidence.pdf"),
  format: "A4", printBackground: true,
  margin: { top: "14mm", bottom: "14mm", left: "12mm", right: "12mm" },
});
await page.close();
await browser.close();
console.log(`\n${shots.length} exhibits -> rega-evidence/rega-evidence.pdf`);
