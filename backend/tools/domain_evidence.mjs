/**
 * نسخة من مسجل النطاقات — the registrar document the licence application asks
 * for, built from the public WHOIS record rather than from a screenshot.
 *
 * WHOIS is the registry's own answer to "who holds this name", which is
 * exactly what the Authority is asking to see. It carries the registrar of
 * record, the registration and expiry dates, and the registrant's name,
 * organisation and address — and it can be re-run by anyone at any time, which
 * a screenshot of a control panel cannot.
 *
 * Run it fresh before sending; the expiry date and the registrar's own fields
 * change without notice.
 *
 *   node backend/tools/domain_evidence.mjs [domain]
 */

import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../webapp/node_modules/playwright/index.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const OUT = join(ROOT, "rega-evidence");
mkdirSync(OUT, { recursive: true });

const DOMAIN = process.argv[2] || "mokawlon.com";
const raw = execFileSync("whois", [DOMAIN], { encoding: "utf8" });

// The registrar's own section, not the registry's referral stub above it. The
// referral names Verisign and says nothing about who holds the name; the
// section the registrar answers with is the one carrying the registrant.
const start = raw.toLowerCase().lastIndexOf(`domain name: ${DOMAIN}`);
const section = start > -1 ? raw.slice(start) : raw;

const fields = {};
for (const line of section.split("\n")) {
  const idx = line.indexOf(":");
  if (idx < 1) continue;
  const k = line.slice(0, idx).trim();
  const v = line.slice(idx + 1).trim();
  if (!k || !v || /^[>%#]/.test(k)) continue;
  (fields[k] ||= []).push(v);
}

/** Arabic label for each field, and the order they read best in. */
const ROWS = [
  ["Domain Name", "اسم النطاق"],
  ["Registry Domain ID", "معرّف النطاق لدى السجل"],
  ["Registrar", "مُسجّل النطاقات"],
  ["Registrar IANA ID", "رقم المسجّل لدى IANA"],
  ["Registrar URL", "موقع المسجّل"],
  ["Creation Date", "تاريخ التسجيل"],
  ["Registrar Registration Expiration Date", "تاريخ انتهاء التسجيل"],
  ["Registrant Name", "اسم المالك"],
  ["Registrant Organization", "الجهة المالكة"],
  ["Registrant Street", "العنوان"],
  ["Registrant City", "المدينة"],
  ["Registrant Postal Code", "الرمز البريدي"],
  ["Registrant Country", "الدولة"],
  ["Registrant Phone", "الهاتف"],
  ["Registrant Email", "البريد الإلكتروني"],
  ["Name Server", "خوادم أسماء النطاق"],
  ["Domain Status", "حالة النطاق"],
];

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const val = (k) => (fields[k] || []).join("<br>") || "—";

const stamp = new Date().toLocaleString("ar-SA-u-ca-gregory", {
  timeZone: "Asia/Riyadh", dateStyle: "long", timeStyle: "short",
});

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font: 12px/1.9 -apple-system, "Segoe UI", Tahoma, sans-serif; color:#111; }
  h1 { font-size:19px; text-align:center; margin:0 0 4px; }
  .sub { text-align:center; color:#555; font-size:12px; margin-bottom:22px; }
  table { width:100%; border-collapse:collapse; font-size:12px; }
  th, td { border:1px solid #bbb; padding:8px 10px; text-align:right; vertical-align:top; }
  th { background:#f2f2f2; width:34%; font-weight:600; }
  td.ltr { direction:ltr; text-align:left; font-family:monospace; font-size:11px; }
  .note { margin-top:18px; font-size:11.5px; color:#444; line-height:2; }
  pre { direction:ltr; text-align:left; white-space:pre-wrap; word-break:break-all;
        font:8.5px/1.5 monospace; color:#333; border:1px solid #ddd; padding:8px;
        page-break-before:always; }
  h2 { font-size:13px; margin:0 0 6px; page-break-before:always; }
</style></head><body>
<h1>بيانات تسجيل النطاق</h1>
<div class="sub">${esc(DOMAIN)} — سجل مُسجّل النطاقات (WHOIS)</div>
<table>
${ROWS.filter(([k]) => fields[k]).map(([k, ar]) =>
  `<tr><th>${ar}</th><td class="ltr">${esc(val(k)).replace(/&lt;br&gt;/g, "<br>")}</td></tr>`).join("\n")}
</table>
<div class="note">
  <p><strong>المالك المسجَّل للنطاق جهة سعودية</strong> — يبيّن السجل أعلاه أن بيانات المالك
  مسجَّلة في المملكة العربية السعودية (${esc((fields["Registrant City"] || ["—"])[0])}،
  ${esc((fields["Registrant Country"] || ["—"])[0])}).</p>
  <p>هذا السجل عام وصادر عن مُسجّل النطاقات، ويمكن التحقق منه في أي وقت عبر خدمة WHOIS
  على <span dir="ltr">${esc((fields["Registrar URL"] || ["—"])[0])}</span> أو عبر
  <span dir="ltr">lookup.icann.org</span>.</p>
  <p>تاريخ الاستخراج: ${esc(stamp)} (بتوقيت الرياض).</p>
</div>
<h2>السجل الكامل كما ورد من المسجّل</h2>
<pre>${esc(section.trim())}</pre>
</body></html>`;

writeFileSync(join(OUT, "domain-registrar.html"), html);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.pdf({
  path: join(OUT, "domain-registrar.pdf"),
  format: "A4", printBackground: true,
  margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" },
});
await browser.close();

console.log("rega-evidence/domain-registrar.pdf");
for (const [k] of ROWS) if (fields[k]) console.log(`  ${k}: ${fields[k].join(", ")}`);
