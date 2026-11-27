// Builds the two public pages the App Store submission requires:
//
//   site/privacy/index.html  — the privacy policy
//   site/support/index.html  — published contact information
//
// Run:  node backend/tools/build_site.mjs
// Then: firebase deploy --only hosting --project mokawlon-2c4da
// Check: node backend/tools/build_site.mjs --check — writes nothing, and exits 1 naming any page on disk
//        that is not what this script builds. The website's tests run it, so a page edited by hand, or
//        a Dart edit nobody rebuilt, fails there. Both happened: the privacy page drifted from the app's
//        text, and the support page's complaints section (REGA, 7 September 2026) was written into the
//        HTML and never here, so the next run of this script deleted it.
//
// ## Why the privacy page is generated rather than written
//
// Guideline 5.1.1 is enforced by comparison: App Review reads the hosted policy
// and checks it against what the app does and says. The app already shows this
// text on its own صفحة سياسة الخصوصية, so a hand-maintained second copy is a
// copy that will eventually disagree with the first — and a policy that
// contradicts the app is the rejection, not the absence of one.
//
// So the page is compiled from `mobile-app/lib/data/privacy_policy.dart`, which
// is the single source. Editing the policy means editing the Dart file and
// re-running this; there is no second place to forget.
//
// Run from anywhere — paths resolve against the repo root, not the shell's
// working directory:  node backend/tools/build_site.mjs

import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---------------------------------------------------------------- config

/// The support address. Apple wants a monitored contact on the support page,
/// and the same address goes in App Review Information.
///
/// Set to empty string to omit the email row entirely — better than publishing
/// an address nobody reads.
const SUPPORT_EMAIL = 'alsaidbedir@gmail.com';

/// Mirrors `Moderators.phones` in `lib/data.dart` — the numbers the app itself
/// offers under "تواصل معنا", so the page and the app agree.
const SUPPORT_PHONES = ['+966559020008', '+966539783865'];

// The product is the brand. The operating company's registered name used to
// appear in the footer and in the support page's "name" row; it says nothing
// to a visitor looking for مقاولون, and two names on one page read as two
// businesses. With it gone there is only [APP_NAME] — the footer used to
// print both sides of a dash and would otherwise now say the same word twice.
const APP_NAME = 'مقاولون';

// ------------------------------------------------------------- extraction

/// Pulls the policy out of the Dart source.
///
/// The text is a `'''…'''` raw block, so the closing delimiter is the only
/// thing to find. Anchored on the declaration rather than searching for the
/// first triple quote, so an unrelated block string added above it later
/// cannot silently become the policy.
function readPolicy() {
  // `mobile-app/lib/...`, not `lib/...`: the Flutter project moved under
  // `mobile-app/` and this path did not follow it, so the generator threw
  // ENOENT and nobody could regenerate the pages. The hosted policy then sat
  // at whatever the last successful run produced, which is exactly the silent
  // second copy this script exists to prevent — it kept telling readers the
  // city is free text for as long as the picker had been shipping.
  const source = readFileSync(
    join(ROOT, 'mobile-app/lib/data/privacy_policy.dart'), 'utf8');

  const open = source.indexOf("const String privacyPolicy = '''");
  if (open < 0) throw new Error('privacyPolicy declaration not found');

  const from = open + "const String privacyPolicy = '''".length;
  const to = source.indexOf("''';", from);
  if (to < 0) throw new Error('unterminated privacyPolicy block');

  const body = source.slice(from, to);

  // `privacyPolicyUpdatedAt` is interpolated into the Dart string, so the raw
  // source carries the `$name` rather than the date. Resolve it the same way
  // the app does, or the page would publish a literal dollar sign.
  const stamp = /const String privacyPolicyUpdatedAt = '([^']+)'/.exec(source);
  if (!stamp) throw new Error('privacyPolicyUpdatedAt not found');

  return body.replaceAll('$privacyPolicyUpdatedAt', stamp[1]).trim();
}

const escape = (s) => s
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');

// ----------------------------------------------------------------- render

/// Shared chrome. Deliberately one self-contained file per page with inline
/// CSS: these are two static documents that must render on anything a reviewer
/// opens them with, and an external stylesheet is one more request that can
/// 404 and leave the page looking broken.
function page(title, bodyHtml) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} — ${APP_NAME}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px 16px 64px;
    background: #f6f7f9;
    color: #1a1a1a;
    font: 16px/1.9 -apple-system, BlinkMacSystemFont, "Segoe UI", Tahoma, Arial, sans-serif;
  }
  main { max-width: 760px; margin: 0 auto; background: #fff;
         border-radius: 14px; padding: 28px 24px; }
  h1 { font-size: 24px; margin: 0 0 4px; color: #0D854D; }
  .sub { color: #666; font-size: 14px; margin: 0 0 24px; }
  pre { white-space: pre-wrap; word-wrap: break-word; margin: 0;
        font: inherit; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center;
         padding: 12px 0; border-bottom: 1px solid #eee; }
  .row:last-child { border-bottom: 0; }
  .label { min-width: 90px; color: #666; font-size: 14px; }
  .value { font-weight: 700; direction: ltr; unicode-bidi: embed; }
  a { color: #0D854D; }
  footer { max-width: 760px; margin: 20px auto 0; color: #888;
           font-size: 13px; text-align: center; }
</style>
</head>
<body>
<main>
${bodyHtml}
</main>
<footer>${escape(APP_NAME)}</footer>
</body>
</html>
`;
}

function privacyPage() {
  return page('سياسة الخصوصية', `
<h1>سياسة الخصوصية</h1>
<p class="sub">النص أدناه مطابق لما يعرضه التطبيق داخل: حسابي ← الإعدادات ← سياسة الخصوصية، أو حسابي ← سياسة الخصوصية إن كنت تتصفح كزائر</p>
<pre>${escape(readPolicy())}</pre>
`);
}

function supportPage() {
  const phones = SUPPORT_PHONES.map((p) => `
  <div class="row">
    <span class="label">هاتف / واتساب</span>
    <span class="value"><a href="tel:${escape(p)}">${escape(p)}</a></span>
  </div>`).join('');

  const email = SUPPORT_EMAIL ? `
  <div class="row">
    <span class="label">البريد</span>
    <span class="value"><a href="mailto:${escape(SUPPORT_EMAIL)}">${escape(SUPPORT_EMAIL)}</a></span>
  </div>` : '';

  return page('الدعم', `
<h1>الدعم والتواصل</h1>
<p class="sub">${escape(APP_NAME)} — منصة تربط أصحاب المشاريع بالمقاولين ومقدمي خدمات البناء في المملكة العربية السعودية.</p>

<h2 style="font-size:18px;margin:24px 0 4px;">تواصل معنا</h2>
<p style="margin:0 0 8px;color:#444;">فريق الدعم يرد على الاستفسارات والبلاغات.</p>
${phones}${email}
<div class="row">
  <span class="label">الجهة</span>
  <span class="value" style="direction:rtl;">${escape(APP_NAME)}</span>
</div>

<h2 style="font-size:18px;margin:28px 0 4px;">تقديم شكوى</h2>
<p style="margin:0;color:#444;">
الشكوى الرسمية تُقيَّد في سجل الشكاوى ويصدر لها <strong>رقم قيد</strong> و<strong>تاريخ قيد</strong>
فور إرسالها، وتُعالَج وفق إجراءات ومدد معلنة، ويمكنك متابعة حالتها في أي وقت. لا يلزم أن يكون
لديك حساب. من داخل التطبيق: حسابي ← الإعدادات ← الشكاوى، أو حسابي ← الشكاوى إن كنت تتصفح كزائر. ومن الموقع:
<a href="https://mokawlon.com/complaints">تقديم شكوى</a>
أو <a href="https://mokawlon.com/complaints/track">متابعة شكوى</a>.
ولك في كل وقت الحق في التقدم بشكواك مباشرة إلى الهيئة العامة للعقار على الرقم الموحد
<span dir="ltr">19911</span> أو عبر <a href="https://rega.gov.sa">rega.gov.sa</a>.
</p>

<h2 style="font-size:18px;margin:28px 0 4px;">الإبلاغ عن محتوى مخالف</h2>
<p style="margin:0;color:#444;">
يمكن الإبلاغ عن أي محتوى أو حساب من داخل التطبيق عبر زر (⋮) الظاهر على الملف
الشخصي والإعلان وطلب الخدمة والمحادثة وصور الأعمال. نراجع كل بلاغ خلال ٢٤ ساعة،
ونحذف المحتوى المخالف ونوقف الحساب المسؤول عنه. كما يمكن حظر أي حساب مباشرة من
نفس القائمة، وإدارة المحظورين من: حسابي ← الإعدادات ← الحسابات المحظورة.
</p>

<h2 style="font-size:18px;margin:28px 0 4px;">حذف الحساب</h2>
<p style="margin:0;color:#444;">
يمكنك حذف حسابك وبياناتك بنفسك من داخل التطبيق: حسابي ← الإعدادات ← حذف الحساب. لا يتطلب ذلك
مراسلة الدعم.
</p>

<p style="margin:28px 0 0;">
  <a href="/privacy/">سياسة الخصوصية</a>
  &nbsp;·&nbsp;
  <a href="https://mokawlon.com/complaints">تقديم شكوى</a>
</p>
`);
}

// ------------------------------------------------------------------ write

const CHECK = process.argv.includes('--check');
let drifted = 0;

function emit(relPath, html) {
  const full = join(ROOT, relPath);
  if (CHECK) {
    let onDisk = null;
    try { onDisk = readFileSync(full, 'utf8'); } catch { /* absent counts as drift */ }
    if (onDisk === html) { console.log(`same ${relPath}`); return; }
    drifted++;
    console.log(`DRIFT ${relPath}: not what this script builds; run it without --check and commit the result`);
    return;
  }
  mkdirSync(dirname(full), {recursive: true});
  writeFileSync(full, html, 'utf8');
  console.log(`wrote ${relPath} (${html.length} bytes)`);
}

emit('site/privacy/index.html', privacyPage());
emit('site/support/index.html', supportPage());
if (CHECK && drifted) process.exit(1);

if (!SUPPORT_EMAIL) {
  console.warn(
    '\nNOTE: SUPPORT_EMAIL is empty, so the support page publishes phone\n' +
    'numbers only. Apple also asks for a monitored email in App Review\n' +
    'Information. Set SUPPORT_EMAIL at the top of this file and re-run.');
}
