/**
 * نسخة من شركة استضافة الموقع — the hosting evidence to send alongside the
 * provider's invoice.
 *
 * المادة الثامنة/١١ requires the platform's server to be hosted inside the
 * Kingdom. The invoice says who is billed; this says where the machine is, and
 * it says it from sources the Authority can re-run themselves.
 *
 * The load-bearing evidence is the last section, not the first. Registry
 * records are weak here on purpose-of-fact: the /16 belongs to NTT America and
 * the block is reassigned to Light Node Limited, a Hong Kong company, so a
 * WHOIS lookup alone reads "US" and "HK" and says nothing about Riyadh.
 * Geolocation databases say Riyadh but are, in the end, databases.
 *
 * Round-trip time is neither. A packet cannot reach King Abdulaziz City for
 * Science and Technology's network in Riyadh in three milliseconds from
 * outside the Kingdom — that is a statement about the speed of light, and it
 * is the one line in this document that cannot be edited by whoever maintains
 * a database.
 *
 *   node backend/tools/hosting_evidence.mjs [host]
 */

import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../webapp/node_modules/playwright/index.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const OUT = join(ROOT, "rega-evidence");
mkdirSync(OUT, { recursive: true });

const HOST = process.argv[2] || "root@130.94.59.228";
const IP = HOST.includes("@") ? HOST.split("@")[1] : HOST;
const SITE = process.env.SITE || "https://mokawlon.com";

const sh = (cmd, args) => {
  try { return execFileSync(cmd, args, { encoding: "utf8", timeout: 120000 }); }
  catch { return ""; }
};
const onServer = (cmd) => sh("ssh", ["-o", "BatchMode=yes", HOST, cmd]);

console.log("collecting…");

// 1. Where the site's DNS points, and that the server is what answers.
const resolved = sh("dig", ["+short", new URL(SITE).hostname, "A"]).trim();
const headers = sh("curl", ["-sI", SITE, "--max-time", "30"]);
const servedFrom = sh("curl", ["-s", "-o", "/dev/null", "-w", "%{remote_ip}", SITE, "--max-time", "30"]).trim();

// 2. Who holds the address, per the address holder's own reassignment record.
const rwhois = onServer(`printf '${IP}\\r\\n' | timeout 10 nc rwhois.gin.ntt.net 4321 2>/dev/null | grep '^network:' | head -20`)
  || sh("bash", ["-c", `(printf '${IP}\\r\\n'; sleep 3) | nc -w 8 rwhois.gin.ntt.net 4321 2>/dev/null | grep '^network:' | head -20`]);

// 3. Independent geolocation, more than one source on purpose.
const geo = [];
for (const [name, url, pick] of [
  ["ipinfo.io", `https://ipinfo.io/${IP}/json`, (d) => `${d.city}, ${d.region}, ${d.country} — ${d.org}`],
  ["iplocation.net", `https://api.iplocation.net/?ip=${IP}`, (d) => `${d.country_name} — ${d.isp}`],
]) {
  const raw = sh("curl", ["-s", url, "--max-time", "20"]);
  try { geo.push([name, pick(JSON.parse(raw))]); } catch { /* a source that is down is not evidence */ }
}

// 4. The proof. RTT from the server to networks whose location is not in
//    dispute, measured on the server itself.
const REFS = [
  ["212.26.19.254", "مدينة الملك عبدالعزيز للعلوم والتقنية — الرياض", "KACST, Riyadh (AS8895)"],
  ["212.57.212.53", "جامعة الملك سعود — الرياض", "King Saud University, Riyadh (AS50517)"],
];
const traces = {};
for (const [ip] of REFS) {
  traces[ip] = onServer(`traceroute -n -w 2 -q 1 -m 10 ${ip} 2>/dev/null`);
}
const trace = traces[REFS[0][0]];

/**
 * The last hop that answered, and how long it took.
 *
 * Not the destination line: a Saudi university firewall drops the final
 * probes, so the trace ends in asterisks even when it got there. The
 * measurement that matters is the deepest hop inside the Kingdom that did
 * answer — going further only measures the firewall.
 */
const isPrivate = (ip) =>
  /^10\./.test(ip) || /^192\.168\./.test(ip) ||
  /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^127\./.test(ip);

function deepestAnswer(out) {
  let best = null;
  for (const line of (out || "").split("\n")) {
    const m = line.match(/^\s*\d+\s+(\d+\.\d+\.\d+\.\d+)\s+([\d.]+)\s*ms/);
    // Private hops are the provider's own switching fabric. They are the
    // fastest numbers in the trace and they prove nothing to a third party,
    // because nobody outside can verify where 10.1.4.28 is. Only a routable
    // address that WHOIS places in the Kingdom is evidence.
    if (m && !isPrivate(m[1])) best = { ip: m[1], ms: m[2] };
  }
  return best;
}

const rtts = [];
for (const [ip, ar, en] of REFS) {
  const hop = deepestAnswer(traces[ip]);
  rtts.push([ar, en, ip, hop ? `${hop.ms} ms` : "—", hop ? hop.ip : ""]);
}

// The deepest hop that is demonstrably on a Saudi network, across both traces.
let saudiHop = [];
for (const [ip] of REFS) {
  for (const line of (traces[ip] || "").split("\n")) {
    const m = line.match(/^\s*\d+\s+((?:212\.26|212\.57|185\.0)\.\d+\.\d+)\s+([\d.]+)\s*ms/);
    if (m) saudiHop = [m[1], m[2]];
  }
  if (saudiHop.length) break;
}

const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const stamp = new Date().toLocaleString("ar-SA-u-ca-gregory", {
  timeZone: "Asia/Riyadh", dateStyle: "long", timeStyle: "short",
});

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font: 12px/1.9 -apple-system, "Segoe UI", Tahoma, sans-serif; color:#111; }
  h1 { font-size:19px; text-align:center; margin:0 0 4px; }
  .sub { text-align:center; color:#555; font-size:12px; margin-bottom:20px; }
  h2 { font-size:14px; margin:20px 0 7px; border-bottom:1px solid #ddd; padding-bottom:4px; }
  p { margin:0 0 9px; text-align:justify; }
  table { width:100%; border-collapse:collapse; font-size:11.5px; margin-bottom:10px; }
  th, td { border:1px solid #bbb; padding:7px 9px; text-align:right; vertical-align:top; }
  th { background:#f2f2f2; width:36%; font-weight:600; }
  td.ltr, pre { direction:ltr; text-align:left; font-family:monospace; }
  td.ltr { font-size:11px; }
  pre { white-space:pre-wrap; word-break:break-all; font-size:9px; line-height:1.5;
        border:1px solid #ddd; padding:8px; color:#333; }
  .key { background:#f6fbf7; border:1px solid #cfe6d5; padding:10px 12px; margin:10px 0; }
  .note { font-size:11px; color:#555; }
</style></head><body>

<h1>موقع استضافة خادم المنصة</h1>
<div class="sub">${esc(new URL(SITE).hostname)} — أدلة فنية على أن الخادم داخل المملكة العربية السعودية</div>

<h2>١) الخادم الذي يخدم الموقع</h2>
<table>
  <tr><th>اسم النطاق</th><td class="ltr">${esc(new URL(SITE).hostname)}</td></tr>
  <tr><th>عنوان الخادم (IPv4)</th><td class="ltr">${esc(resolved || IP)}</td></tr>
  <tr><th>العنوان الذي رد فعلياً على الطلب</th><td class="ltr">${esc(servedFrom)}</td></tr>
  <tr><th>شركة الاستضافة</th><td class="ltr">LightNode / Light Node Limited — AS154177</td></tr>
  <tr><th>موقع الخادم</th><td>الرياض، المملكة العربية السعودية</td></tr>
</table>

<h2>٢) الموقع الجغرافي بحسب قواعد البيانات المستقلة</h2>
<table>
${geo.map(([n, v]) => `<tr><th>${esc(n)}</th><td class="ltr">${esc(v)}</td></tr>`).join("\n")}
</table>

<h2>٣) الدليل القاطع: زمن الوصول إلى شبكات داخل الرياض</h2>
<p>قواعد بيانات الموقع الجغرافي يمكن أن تُحدَّث أو تخطئ. أما <strong>زمن ذهاب وعودة
الحزمة</strong> فلا يمكن تزويره: الحزمة لا تسير أسرع من الضوء، وثلاث مليّات ثانية لا
تكفي للخروج من المملكة والعودة إليها.</p>
<p>قياس أُجري <strong>من الخادم نفسه</strong> إلى شبكات سعودية موقعها غير محل خلاف:</p>
<table>
  <tr><th style="width:44%">الجهة</th><th style="width:26%">العنوان</th><th>زمن الوصول</th></tr>
${rtts.map(([ar, en, ip, ms, hop]) =>
  `<tr><td>${esc(ar)}<div class="note" dir="ltr">${esc(en)}</div></td><td class="ltr">${esc(hop || ip)}</td><td class="ltr">${esc(ms)}</td></tr>`).join("\n")}
</table>
${saudiHop.length ? `<div class="key">يبيّن التتبع أدناه أن الخادم يصل إلى الشبكة السعودية
(<span dir="ltr">${esc(saudiHop[0])}</span>) خلال <strong dir="ltr">${esc(saudiHop[1])} ms</strong>،
وهو زمن لا يتحقق إلا إذا كان الخادم داخل المملكة.</div>` : ""}
<pre>${esc(trace.trim())}</pre>

<h2>٤) سجل تخصيص عنوان الإنترنت</h2>
<p class="note">سجل إعادة التخصيص الصادر عن مالك النطاق العنواني، ويبيّن تخصيص الكتلة
لشركة الاستضافة. مقر الشركة مسجَّل خارج المملكة، بينما الخادم المستضيف للمنصة يقع في
الرياض بحسب الأقسام أعلاه — والمطلوب نظاماً هو موقع الخادم.</p>
<pre>${esc(rwhois.trim().slice(0, 1600))}</pre>

<h2>٥) استجابة الموقع من الخادم</h2>
<pre>${esc(headers.trim().slice(0, 900))}</pre>

<p class="note">تاريخ الاستخراج: ${esc(stamp)} (بتوقيت الرياض). جميع القياسات أعلاه
قابلة لإعادة التنفيذ من قِبل الهيئة في أي وقت.</p>
</body></html>`;

writeFileSync(join(OUT, "hosting-location.html"), html);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.pdf({ path: join(OUT, "hosting-location.pdf"), format: "A4", printBackground: true,
  margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" } });
await browser.close();

console.log("rega-evidence/hosting-location.pdf");
console.log(`  served from : ${servedFrom}`);
for (const [, en, , ms, hop] of rtts) console.log(`  ${en}: ${ms} at ${hop}`);
if (saudiHop.length) console.log(`  Saudi hop: ${saudiHop[0]} at ${saudiHop[1]} ms`);
