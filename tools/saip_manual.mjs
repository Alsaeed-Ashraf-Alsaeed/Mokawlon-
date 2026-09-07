/**
 * Builds دليل الاستخدام والواجهات — the screenshot manual SAIP asks for
 * alongside the source code.
 *
 * From the guidance in `requirements/`: *"دليل الاستخدام والواجهات: ملف PDF
 * يحتوي على لقطات شاشة (Screenshots) واضحة لجميع واجهات التطبيق، مع شرح طريقة
 * عمله (User Manual)"*.
 *
 * Screens are captured from the **live site**, not from a dev server, so what
 * SAIP receives is what the public sees. Each one gets an Arabic caption
 * saying what the screen is for — "لقطات شاشة" alone is a gallery, and the
 * requirement is a manual.
 *
 * Public pages only. Anything behind sign-in would need a session, and a
 * screenshot of a redirect to the login page documents nothing.
 *
 *   node tools/saip_manual.mjs
 */

import { mkdirSync, writeFileSync, readFileSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../webapp/node_modules/playwright/index.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = join(ROOT, "saip");
const SHOTS = join(OUT, "screens");
const SITE = process.env.SAIP_SITE || "https://mokawlon.com";

const enc = encodeURIComponent;

/** Every public screen, with what it does. The captions are the manual. */
const SCREENS = [
  ["home", "/", "الصفحة الرئيسية",
    "مدخل المنصة: البحث عن مقاولين وعقارات، والوصول إلى الأقسام الرئيسية."],
  ["properties", "/properties", "العقارات",
    "لوحة الإعلانات العقارية مع أدوات التصفية حسب المدينة والنوع والسعر."],
  ["properties-map", "/properties/map", "خريطة العقارات",
    "عرض الإعلانات على الخريطة، ويُفتح كل دبوس على تفاصيل الإعلان."],
  ["property-new", "/me/properties/new", "إضافة إعلان عقاري",
    "نموذج نشر الإعلان، ويشترط رقم ترخيص الإعلان وتاريخ انتهائه من الهيئة العامة للعقار."],
  ["contractors", "/contractors", "دليل المقاولين",
    "دليل مقدمي خدمات المقاولات مرتباً حسب التقييم، مع التصفية بالمدينة والتخصص."],
  ["trades", "/trades", "التخصصات",
    "تصفح المقاولين حسب التخصص."],
  ["contractors-city", `/contractors/${enc("الرياض")}`, "المقاولون حسب المدينة",
    "صفحة مخصصة لكل مدينة، وهي مدخل الزوار من محركات البحث."],
  ["requests", "/requests", "طلبات المشاريع",
    "الطلبات المنشورة من أصحاب المشاريع ليقدم عليها المقاولون."],
  ["request-quote", "/request-quote", "طلب عروض أسعار",
    "يشرح صاحب المشروع طلبه مرة واحدة فتصله عروض من مقاولي مدينته."],
  ["marketplace", "/marketplace", "سوق المواد والمعدات",
    "بيع وشراء مواد البناء والمعدات بين المستخدمين."],
  ["ideas", "/ideas", "معرض الأفكار والأعمال",
    "صور أعمال سابقة للمقاولين، ويمكن حفظها في دفاتر أفكار."],
  ["cost-estimator", "/cost-estimator", "حاسبة تكلفة البناء",
    "تقدير تكلفة البناء حسب المنطقة والمساحة ومستوى التشطيب."],
  ["login", "/login", "تسجيل الدخول",
    "الدخول برقم الجوال ورمز تحقق يصل عبر واتساب أو رسالة نصية."],
  ["join", "/join", "إنشاء حساب",
    "تسجيل حساب جديد كصاحب مشروع أو كمقاول."],
  ["complaints", "/complaints", "تقديم شكوى",
    "صفحة استقبال الشكاوى: النموذج، والإجراءات المعلنة ومددها، ورقم القيد الذي يصدر فوراً."],
  ["complaints-track", "/complaints/track", "متابعة شكوى",
    "متابعة الشكوى برقم القيد ورقم الجوال: الحالة وتاريخ القيد ومدة المعالجة وسجل الإجراءات."],
  ["complaints-policy", "/complaints/policy", "سياسة معالجة الشكاوى",
    "الوثيقة المنظمة لاستقبال الشكاوى ومعالجتها وحقوق مقدمها."],
  ["support", "/support", "الدعم والمساعدة",
    "قنوات التواصل، والإبلاغ عن المحتوى، وحذف الحساب."],
  ["terms", "/terms", "الشروط والأحكام",
    "اتفاقية استخدام المنصة."],
  ["privacy", "/privacy", "سياسة الخصوصية",
    "ما تجمعه المنصة من بيانات ولماذا وكيف تُحذف."],
];

mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
// 1x and JPEG, deliberately. At retina scale in PNG this manual came to 45 MB,
// which is past what an upload form will take — and legibility is set by the
// CSS width of the image on an A4 page, not by the pixels behind it. A screen
// nobody can submit documents nothing.
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 1,
  locale: "ar-SA",
});

const captured = [];
for (const [id, path, title, caption] of SCREENS) {
  const page = await ctx.newPage();
  try {
    const res = await page.goto(`${SITE}${path}`, {
      waitUntil: "networkidle",
      timeout: 45000,
    });
    // A redirect to sign-in documents nothing; record it and move on rather
    // than shipping a manual full of login pages.
    const landed = new URL(page.url()).pathname;
    const redirected = landed !== path && landed.startsWith("/login");
    const status = res ? res.status() : 0;

    if (redirected || status >= 400) {
      console.log(`  skipped ${id} (${redirected ? "needs sign-in" : status})`);
      await page.close();
      continue;
    }
    // Let fonts and any above-the-fold imagery settle.
    await page.waitForTimeout(1200);
    const file = join(SHOTS, `${id}.jpg`);
    await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 72 });
    captured.push({ id, title, caption, path, file: `screens/${id}.jpg` });
    console.log(`  ${id}`);
  } catch (e) {
    console.log(`  skipped ${id} (${e.message.split("\n")[0]})`);
  }
  await page.close();
}

// The app's own screens, rendered from its widgets by
// `mobile-app/test/complaints_goldens_test.dart`. SAIP asks for "جميع واجهات
// التطبيق", and a manual built only from the website would be documenting a
// different work from the one being registered.
const GOLDENS = join(ROOT, "mobile-app/test/goldens");
for (const [file, title, caption] of [
  ["app-complaints-form.png", "التطبيق — تقديم شكوى",
   "شاشة تقديم الشكوى داخل التطبيق، وتتضمن النموذج وإجراءات المعالجة المعلنة ومددها."],
  ["app-complaints-policy.png", "التطبيق — سياسة معالجة الشكاوى",
   "الوثيقة المنظمة لاستقبال الشكاوى ومعالجتها، معروضة داخل التطبيق."],
]) {
  const src = join(GOLDENS, file);
  if (!existsSync(src)) continue;
  copyFileSync(src, join(SHOTS, file));
  captured.push({ id: file, title, caption, path: " (تطبيق الجوال)",
                  file: `screens/${file}` });
  console.log(`  ${file}`);
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" })
  .format(new Date());

const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
  @page { size: A4; margin: 14mm 12mm; }
  body { font: 11px/1.8 -apple-system, "Segoe UI", Tahoma, sans-serif; color:#111; }
  .cover { page-break-after: always; padding-top: 45mm; text-align:center; }
  .cover h1 { font-size: 24px; margin:0 0 6px; }
  .cover .sub { color:#555; font-size:13px; }
  .cover .meta { margin-top:30px; font-size:12px; color:#444; line-height:2; }
  .intro { page-break-after: always; text-align:right; }
  .intro h2 { font-size:15px; }
  .intro p { line-height:2; color:#333; }
  .screen { page-break-before: always; }
  .screen h2 { font-size:14px; margin:0 0 3px; }
  .screen .path { direction:ltr; text-align:left; font:9px monospace; color:#777;
                  margin:0 0 6px; }
  .screen p.cap { margin:0 0 8px; color:#333; }
  .screen img { width:100%; border:1px solid #ddd; }
</style></head><body>

<div class="cover">
  <h1>دليل الاستخدام والواجهات</h1>
  <p class="sub">منصة مقاولون — الموقع والتطبيق</p>
  <div class="meta">
    عدد الواجهات: ${captured.length}<br>
    المصدر: ${SITE}<br>
    تاريخ الإصدار: ${today}
  </div>
</div>

<div class="intro">
  <h2>طريقة عمل المنصة</h2>
  <p>منصة «مقاولون» منصة إلكترونية سعودية تجمع بين نشاطين: الإعلانات العقارية،
  وربط أصحاب المشاريع بمقاولي ومقدمي خدمات البناء.</p>
  <p>في القسم العقاري ينشر المعلن إعلانه بعد إدخال رقم ترخيص الإعلان وتاريخ
  انتهائه الصادرين عن الهيئة العامة للعقار، ولا يُنشر أي إعلان دون ترخيص،
  ويتوقف عرض الإعلان تلقائياً فور انتهاء صلاحية ترخيصه. ويُراجع كل إعلان من
  فريق المنصة قبل ظهوره.</p>
  <p>في قسم المقاولات ينشر صاحب المشروع طلبه فتصله عروض أسعار من المقاولين في
  مدينته، ويستعرض ملفاتهم وتقييماتهم وأعمالهم السابقة، ويتواصل معهم مباشرة عبر
  المحادثات داخل المنصة.</p>
  <p>ولكل مستخدم — سواء كان مسجلاً أو غير مسجل — تقديم شكوى عبر صفحة الشكاوى،
  فيصدر لها رقم قيد وتاريخ قيد فوراً، وتُعالج وفق إجراءات ومدد معلنة، ويمكن
  متابعتها والاطلاع على الإجراءات المتخذة بشأنها ومدة معالجتها.</p>
  <p>يعمل الموقع على متصفحات سطح المكتب والجوال، ويقابله تطبيق للأجهزة الذكية
  على نظامي أندرويد و iOS مقدَّم كمصنف مستقل.</p>
</div>

${captured.map((s) => `<div class="screen">
  <h2>${s.title}</h2>
  <p class="path">${SITE}${s.path}</p>
  <p class="cap">${s.caption}</p>
  <img src="${s.file}">
</div>`).join("\n")}
</body></html>`;

const htmlPath = join(OUT, "manual.html");
writeFileSync(htmlPath, html);

const page = await ctx.newPage();
await page.goto(`file://${htmlPath}`, { waitUntil: "load" });
await page.pdf({
  path: join(OUT, "manual.pdf"),
  format: "A4",
  printBackground: true,
  margin: { top: "14mm", bottom: "14mm", left: "12mm", right: "12mm" },
});
await page.close();
await browser.close();

console.log(`\n${captured.length} screens -> saip/manual.pdf`);
