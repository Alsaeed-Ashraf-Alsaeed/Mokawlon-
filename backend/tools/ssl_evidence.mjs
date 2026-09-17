/**
 * شهادة الأمان (SSL/TLS) — the security certificate the site presents, read
 * from the Riyadh server itself rather than from a screenshot of a padlock.
 *
 * The handshake is made against the server's own address with the site's name
 * as SNI, so the document says what 130.94.59.228 serves, not what a cached
 * resolver happens to reach. Let's Encrypt certificates last ninety days and
 * Caddy renews them on its own, so re-run this before sending.
 *
 *   node backend/tools/ssl_evidence.mjs [domain] [ip]
 */

import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../webapp/node_modules/playwright/index.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const OUT = join(ROOT, "rega-evidence");
mkdirSync(OUT, { recursive: true });

const DOMAIN = process.argv[2] || "mokawlon.com";
const IP = process.argv[3] || "130.94.59.228";

const sh = (cmd, args, input = "") => {
  try { return execFileSync(cmd, args, { encoding: "utf8", input, timeout: 60000, stdio: ["pipe", "pipe", "pipe"] }); }
  catch (e) { return String(e.stdout || ""); }
};

/** One handshake per name, against the server's address. */
function inspect(name) {
  const hello = sh("openssl", ["s_client", "-connect", `${IP}:443`, "-servername", name, "-showcerts"], "");
  const leaf = (hello.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/) || [""])[0];
  if (!leaf) throw new Error(`no certificate from ${IP} for ${name}`);
  const x = sh("openssl", ["x509", "-noout", "-subject", "-issuer", "-startdate", "-enddate",
    "-serial", "-fingerprint", "-sha256", "-ext", "subjectAltName"], leaf);
  const pick = (re, from = x) => (from.match(re) || [, "—"])[1].trim();
  return {
    name,
    subject: pick(/subject=(.+)/),
    issuer: pick(/issuer=(.+)/),
    from: new Date(pick(/notBefore=(.+)/)),
    to: new Date(pick(/notAfter=(.+)/)),
    serial: pick(/serial=(.+)/),
    sha256: pick(/Fingerprint=(.+)/),
    san: pick(/Subject Alternative Name:\s*\n\s*(.+)/),
    protocol: pick(/Protocol\s*:\s*(.+)/, hello),
    cipher: pick(/Cipher\s*:\s*(.+)/, hello),
    verify: pick(/Verify return code:\s*(.+)/, hello),
    // who signed whom, without the base64 bodies nobody reads
    chain: ((hello.match(/Certificate chain\n[\s\S]+?\n---\n/) || [""])[0])
      .replace(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----\n/g, "").replace(/\n---\n$/, ""),
  };
}

const certs = [inspect(DOMAIN), inspect(`www.${DOMAIN}`)];
if (!certs.every((c) => c.verify.startsWith("0 "))) throw new Error("a certificate did not verify");

const headers = sh("curl", ["-sI", `https://${DOMAIN}`, "--resolve", `${DOMAIN}:443:${IP}`, "--max-time", "30"]);
const hsts = (headers.match(/^strict-transport-security:\s*(.+)$/im) || [, "—"])[1].trim();
const redirect = sh("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code} → %{redirect_url}",
  `http://${DOMAIN}`, "--resolve", `${DOMAIN}:80:${IP}`, "--max-time", "30"]).trim();

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const day = (d) => d.toLocaleDateString("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh", dateStyle: "long" });
const stamp = new Date().toLocaleString("ar-SA-u-ca-gregory", {
  timeZone: "Asia/Riyadh", dateStyle: "long", timeStyle: "short",
});

const table = (c) => `<table>
<tr><th>النطاق</th><td class="ltr">${esc(c.name)}</td></tr>
<tr><th>الأسماء المشمولة بالشهادة</th><td class="ltr">${esc(c.san)}</td></tr>
<tr><th>الجهة المُصدِرة</th><td class="ltr">${esc(c.issuer)}</td></tr>
<tr><th>صالحة من</th><td>${esc(day(c.from))}</td></tr>
<tr><th>صالحة حتى</th><td>${esc(day(c.to))}</td></tr>
<tr><th>الرقم التسلسلي</th><td class="ltr">${esc(c.serial)}</td></tr>
<tr><th>البصمة (SHA-256)</th><td class="ltr">${esc(c.sha256)}</td></tr>
<tr><th>بروتوكول التشفير</th><td class="ltr">${esc(c.protocol)} — ${esc(c.cipher)}</td></tr>
<tr><th>نتيجة التحقق</th><td class="ltr">${esc(c.verify)}</td></tr>
</table>`;

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font: 12px/1.9 -apple-system, "Segoe UI", Tahoma, sans-serif; color:#111; }
  h1 { font-size:19px; text-align:center; margin:0 0 4px; }
  .sub { text-align:center; color:#555; font-size:12px; margin-bottom:22px; }
  h3 { font-size:13px; margin:18px 0 6px; }
  table { width:100%; border-collapse:collapse; font-size:12px; }
  th, td { border:1px solid #bbb; padding:8px 10px; text-align:right; vertical-align:top; }
  th { background:#f2f2f2; width:34%; font-weight:600; }
  td.ltr { direction:ltr; text-align:left; font-family:monospace; font-size:11px; word-break:break-all; }
  .note { margin-top:18px; font-size:11.5px; color:#444; line-height:2; }
  pre { direction:ltr; text-align:left; white-space:pre-wrap; word-break:break-all;
        font:8.5px/1.5 monospace; color:#333; border:1px solid #ddd; padding:8px; }
  h2 { font-size:13px; margin:0 0 6px; page-break-before:always; }
</style></head><body>
<h1>شهادة الأمان (SSL/TLS)</h1>
<div class="sub">${esc(DOMAIN)} — الشهادة التي يقدّمها خادم المنصة في الرياض (${esc(IP)})</div>
${certs.map((c) => `<h3>${esc(c.name)}</h3>${table(c)}`).join("\n")}
<h3>إعدادات الاتصال الآمن</h3>
<table>
<tr><th>فرض HTTPS (HSTS)</th><td class="ltr">${esc(hsts)}</td></tr>
<tr><th>تحويل الاتصال غير المشفّر</th><td class="ltr">http://${esc(DOMAIN)} — ${esc(redirect)}</td></tr>
</table>
<div class="note">
  <p>جميع الاتصالات بالمنصة مشفّرة؛ أي طلب عبر HTTP يُحوَّل تلقائيًا إلى HTTPS، والمتصفح مُلزَم
  بعدم الاتصال إلا عبر HTTPS لمدة سنتين (HSTS).</p>
  <p>تُجدَّد الشهادة تلقائيًا قبل انتهائها بواسطة خادم الويب (Caddy)، فلا ينقطع التشفير عند
  انتهاء مدتها.</p>
  <p>يمكن التحقق من الشهادة بشكل مستقل عبر
  <span dir="ltr">ssllabs.com/ssltest/analyze.html?d=${esc(DOMAIN)}</span> أو
  <span dir="ltr">crt.sh/?q=${esc(DOMAIN)}</span>.</p>
  <p>تاريخ الاستخراج: ${esc(stamp)} (بتوقيت الرياض).</p>
</div>
<h2>سلسلة الشهادات كما وردت من الخادم</h2>
${certs.map((c) => `<pre>${esc(c.name)}\n${esc(c.chain.trim())}</pre>`).join("\n")}
</body></html>`;

writeFileSync(join(OUT, "ssl-certificate.html"), html);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.pdf({
  path: join(OUT, "ssl-certificate.pdf"),
  format: "A4", printBackground: true,
  margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" },
});
await browser.close();

console.log("rega-evidence/ssl-certificate.pdf");
for (const c of certs) console.log(`  ${c.name}: ${c.issuer}, until ${c.to.toISOString().slice(0, 10)}, ${c.protocol}, verify ${c.verify}`);
console.log(`  HSTS: ${hsts}\n  http: ${redirect}`);
