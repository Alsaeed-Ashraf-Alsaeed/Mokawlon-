/**
 * The paperwork SAIP asks for that is neither code nor screenshots.
 *
 * 1. **عقد تنازل عن حقوق الملكية الفكرية** — the guidance asks for it when the
 *    application is filed in an establishment's name: *"إذا كان التطبيق لشركة،
 *    يتطلب وجود السجل التجاري، وإذا تم تطويره عبر مبرمج خارجي، يجب إرفاق عقد
 *    تنازل عن حقوق الملكية الفكرية لصالحك"*. Here the author is a natural
 *    person and the rights holder on the covers is the establishment, so the
 *    assignment is what makes those two names agree.
 *
 * 2. **خطاب السرية** — required only *"في حالة عدم تقديم الأكواد كاملة"*. The
 *    code PDFs are complete, so it is not needed; it is generated anyway
 *    because the portal's upload limit is the one thing that can force an
 *    extract at the last minute, and discovering that with no letter drafted
 *    is a wasted filing day.
 *
 * Both carry signature, date and seal blocks. They are instruments, and an
 * instrument nobody signed proves nothing.
 *
 *   SAIP_AUTHOR="…" SAIP_OWNER="…" SAIP_CR="…" SAIP_ID="…" \
 *     node backend/tools/saip_declarations.mjs
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../webapp/node_modules/playwright/index.mjs";

const ROOT = new URL("../..", import.meta.url).pathname;
const OUT = join(ROOT, "docs/saip");
mkdirSync(OUT, { recursive: true });

// The same defaults the code package uses, so the three documents agree. SAIP
// requires the author's name to match across the work and the application —
// *"أن يتطابق اسم المبرمج في المصنَّف مع اسم المؤلف في الطلب"* — and a
// mismatch between these files and the covers is the same failure.
const AUTHOR = process.env.SAIP_AUTHOR || "السيد بدير";
const OWNER = process.env.SAIP_OWNER || "مؤسسة فوز المدنية";
const CR = process.env.SAIP_CR || "7055348895"; // docs/company/commercial-registration.pdf
const NID = process.env.SAIP_ID || "…………………";

const WORKS = [
  ["مقاولون — تطبيق الجوال", "مصنف برمجي، لغة Dart / إطار Flutter، يغطي نظامي Android و iOS"],
  ["مقاولون — الموقع والخدمات الخلفية", "مصنف برمجي، لغة TypeScript / JavaScript"],
];

const style = `
  @page { size: A4; margin: 20mm 18mm; }
  body { font: 12px/2 -apple-system, "Segoe UI", Tahoma, sans-serif; color:#111; }
  h1 { font-size: 19px; text-align:center; margin:0 0 4px; }
  .sub { text-align:center; color:#555; font-size:12px; margin-bottom:26px; }
  h2 { font-size:14px; margin:22px 0 6px; }
  p { margin:0 0 10px; text-align:justify; }
  table { width:100%; border-collapse:collapse; margin:10px 0 16px; font-size:11.5px; }
  th, td { border:1px solid #bbb; padding:7px 9px; text-align:right; vertical-align:top; }
  th { background:#f2f2f2; font-weight:600; }
  ol, ul { margin:0 0 10px; padding-inline-start:20px; }
  li { margin-bottom:6px; }
  .sign { margin-top:34px; border-top:1px solid #ccc; padding-top:16px; font-size:12px; line-height:2.6; }
  .sign .row { display:flex; gap:26px; }
  .sign .row > div { flex:1; }
  .page-break { page-break-before: always; }
`;

const assignment = `
<h1>عقد تنازل عن حقوق الملكية الفكرية</h1>
<div class="sub">مصنفات برمجية — لأغراض التسجيل لدى الهيئة السعودية للملكية الفكرية</div>

<p>إنه في يوم ……… الموافق ……… / ……… / ٢٠……م، تم الاتفاق بين كل من:</p>
<ol>
  <li><strong>${AUTHOR}</strong>، سعودي الجنسية، بموجب الهوية الوطنية رقم ${NID}،
      ويُشار إليه فيما بعد بـ «الطرف الأول — المؤلف».</li>
  <li><strong>${OWNER}</strong>، بموجب السجل التجاري رقم ${CR}، ويمثلها في التوقيع على هذا
      العقد ……………………… بصفته ………………………، ويُشار إليها فيما بعد بـ «الطرف الثاني — صاحب الحق».</li>
</ol>

<h2>تمهيد</h2>
<p>لما كان الطرف الأول هو مؤلف المصنفات البرمجية الموضحة في الجدول أدناه، ولما كان الطرفان قد
اتفقا على أن تؤول حقوق الاستغلال المالي لهذه المصنفات إلى الطرف الثاني، فقد اتفقا وهما بكامل
الأهلية المعتبرة شرعاً ونظاماً على ما يلي:</p>

<table>
  <tr><th style="width:38%">المصنف</th><th>الوصف</th></tr>
  ${WORKS.map(([n, d]) => `<tr><td>${n}</td><td>${d}</td></tr>`).join("")}
</table>

<h2>المادة الأولى: التمهيد</h2>
<p>يُعد التمهيد أعلاه والجدول المرفق جزءاً لا يتجزأ من هذا العقد ومكملاً لأحكامه.</p>

<h2>المادة الثانية: محل التنازل</h2>
<p>يتنازل الطرف الأول للطرف الثاني تنازلاً نهائياً وغير مشروط عن كامل حقوق الاستغلال المالي
للمصنفات المذكورة، بما في ذلك حقوق النسخ والتعديل والتطوير والترجمة والتوزيع والنشر والترخيص
للغير والاستغلال التجاري بجميع صوره، وذلك في المملكة العربية السعودية وخارجها، ولكامل مدة
الحماية النظامية.</p>

<h2>المادة الثالثة: الحقوق الأدبية</h2>
<p>يظل الحق الأدبي في نسبة المصنفات إلى مؤلفها ثابتاً للطرف الأول، وهو حق غير قابل للتنازل
عملاً بنظام حماية حقوق المؤلف، ويلتزم الطرف الثاني بذكر اسمه بوصفه مؤلفاً للمصنفات.</p>

<h2>المادة الرابعة: إقرار الطرف الأول</h2>
<p>يقر الطرف الأول بأنه المؤلف الأصلي للمصنفات، وأنه لم يسبق له التنازل عنها أو عن أي جزء منها
للغير، وأنها خالية من أي حق أو ادعاء للغير، ويلتزم بضمان ذلك تجاه الطرف الثاني.</p>

<h2>المادة الخامسة: تسجيل المصنفات</h2>
<p>يوافق الطرف الأول على قيام الطرف الثاني بتسجيل المصنفات باسمه لدى الهيئة السعودية للملكية
الفكرية، ويلتزم بتقديم ما يلزم من مستندات أو توقيعات لإتمام التسجيل.</p>

<h2>المادة السادسة: المقابل</h2>
<p>تم هذا التنازل مقابل ……………………………………، وقد أقر الطرف الأول باستلامه / بالاتفاق عليه.</p>

<h2>المادة السابعة: النظام الواجب التطبيق</h2>
<p>يخضع هذا العقد لأنظمة المملكة العربية السعودية، وتختص الجهة القضائية المختصة بالنظر في أي
نزاع ينشأ عن تفسيره أو تنفيذه.</p>

<h2>المادة الثامنة: النسخ</h2>
<p>حُرِّر هذا العقد من نسختين أصليتين، بيد كل طرف نسخة للعمل بموجبها.</p>

<div class="sign">
  <div class="row">
    <div><strong>الطرف الأول — المؤلف</strong></div>
    <div><strong>الطرف الثاني — صاحب الحق</strong></div>
  </div>
  <div class="row">
    <div>الاسم: ${AUTHOR}</div>
    <div>المنشأة: ${OWNER}</div>
  </div>
  <div class="row">
    <div>التوقيع: ………………………</div>
    <div>الاسم والصفة: ………………………</div>
  </div>
  <div class="row">
    <div>التاريخ: ……… / ……… / ٢٠……م</div>
    <div>التوقيع والختم: ………………………</div>
  </div>
</div>
`;


const confidentiality = `
<div class="page-break"></div>
<h1>خطاب سرية الأكواد المصدرية</h1>
<div class="sub">يُرفق فقط في حال تقديم أجزاء من الأكواد بدلاً من الأكواد كاملة</div>

<p>السادة/ الهيئة السعودية للملكية الفكرية — الإدارة العامة لحقوق المؤلف&nbsp;&nbsp;&nbsp;المحترمون</p>
<p>السلام عليكم ورحمة الله وبركاته، وبعد:</p>

<p>نحن <strong>${OWNER}</strong>، بموجب السجل التجاري رقم ${CR}، نرفق لكم أجزاءً من الأكواد
المصدرية للمصنفات الموضحة أدناه، حيث إن الأكواد المتبقية تمثل سراً تجارياً للمنشأة، وعليه
نأمل الحفاظ على السرية التامة لأكواد المصنفات المقدمة، وعدم إتاحتها لأي طرف خارج نطاق أعمال
الفحص والتسجيل لدى الهيئة.</p>

<table>
  <tr><th style="width:38%">المصنف</th><th>الوصف</th></tr>
  ${WORKS.map(([n, d]) => `<tr><td>${n}</td><td>${d}</td></tr>`).join("")}
</table>

<p>وتفضلوا بقبول وافر التحية والتقدير.</p>

<div class="sign">
  <div class="row">
    <div>المنشأة: ${OWNER}</div>
    <div>المنصب: ………………………</div>
  </div>
  <div class="row">
    <div>الاسم: ………………………</div>
    <div>التاريخ: ……… / ……… / ٢٠……م</div>
  </div>
  <div class="row">
    <div>التوقيع: ………………………</div>
    <div>الختم: ………………………</div>
  </div>
</div>
`;

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>${style}</style></head><body>${assignment}${confidentiality}</body></html>`;

writeFileSync(join(OUT, "ownership.html"), html);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.pdf({
  path: join(OUT, "ownership.pdf"),
  format: "A4",
  printBackground: true,
  margin: { top: "20mm", bottom: "20mm", left: "18mm", right: "18mm" },
});
await browser.close();

console.log("docs/saip/ownership.pdf  —  عقد التنازل + خطاب السرية");
console.log(`  المؤلف: ${AUTHOR}`);
console.log(`  صاحب الحق: ${OWNER}`);
