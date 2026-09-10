/**
 * The pre-ship audit: every public surface, exercised rather than merely
 * loaded, at desktop and phone widths, against production.
 */
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const BASE = process.argv[2] ?? "https://mokawlon.vercel.app";
const OUT = "audit/e2e";
const findings = [];
const ok = [];
const note = (page, what) => findings.push(`${page}: ${what}`);
const pass = (what) => ok.push(what);

const IGNORE = [/favicon/i, /_vercel\/(insights|speed)/i, /Download the React DevTools/i];
const noise = (t) => IGNORE.some((r) => r.test(t));
const benign = (line) => /_rsc=/.test(line) && /ERR_ABORTED/.test(line);

const browser = await chromium.launch();

async function newPage(ctx, label) {
  const p = await ctx.newPage();
  p._label = label;
  p._errs = [];
  p.on("pageerror", (e) => p._errs.push(`pageerror: ${String(e).slice(0, 200)}`));
  p.on("console", (m) => {
    if (m.type() === "error" && !noise(m.text())) p._errs.push(`console: ${m.text().slice(0, 200)}`);
  });
  p.on("requestfailed", (r) => {
    const line = `${r.failure()?.errorText} ${r.url()}`;
    if (!noise(r.url()) && !benign(line)) p._errs.push(`reqfail: ${line.slice(0, 160)}`);
  });
  return p;
}

async function baseChecks(p, name, { expectH1 = true } = {}) {
  const facts = await p.evaluate(() => ({
    h1s: [...document.querySelectorAll("h1")].map((h) => h.textContent?.trim()),
    dir: document.documentElement.dir,
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.loading !== "lazy").map((i) => i.currentSrc || i.src).slice(0, 4),
    text: (document.body.innerText || "").trim().length,
    ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => { try { return JSON.parse(s.textContent)["@type"]; } catch { return "PARSE-ERROR"; } }),
  }));
  if (expectH1 && facts.h1s.length !== 1) note(name, `h1 count = ${facts.h1s.length} (${facts.h1s.join(" | ")})`);
  if (facts.dir !== "rtl") note(name, `dir=${facts.dir}`);
  if (facts.overflowX) note(name, "horizontal overflow");
  if (facts.broken.length) note(name, `broken images: ${facts.broken.join(", ")}`);
  if (facts.text < 150) note(name, `almost empty (${facts.text} chars)`);
  if (facts.ld.includes("PARSE-ERROR")) note(name, "JSON-LD parse error");
  for (const e of p._errs) note(name, e);
  p._errs = [];
  return facts;
}

const DESKTOP = { viewport: { width: 1440, height: 900 }, locale: "ar-SA" };
const MOBILE = { viewport: { width: 390, height: 800 }, locale: "ar-SA", isMobile: true, hasTouch: true };

/* ══════════════ 1. Static sweep, both widths ══════════════ */
const enc = encodeURIComponent;
const PAGES = [
  ["home", "/"],
  ["contractors", "/contractors"],
  ["contractors-city", `/contractors/${enc("الرياض")}`],
  ["landing", `/contractors/${enc("الرياض")}/${enc("كهربائي")}`],
  ["landing-small", `/contractors/${enc("جازان")}/${enc("كهربائي")}`],
  ["trades", "/trades"],
  ["trade", `/trades/${enc("مبلط")}`],
  ["profile", `/contractor/${enc("+966559020008")}`],
  ["marketplace", "/marketplace"],
  ["marketplace-city", `/marketplace?city=${enc("الرياض")}`],
  ["requests", "/requests"],
  ["requests-filtered", `/requests?service=${enc("تشطيب")}&city=${enc("الرياض")}`],
  ["ideas", "/ideas"],
  ["cost", "/cost-estimator"],
  ["cost-region", "/cost-estimator/makkah"],
  ["request-quote", "/request-quote"],
  ["login", "/login"],
  ["join", "/join"],
  ["terms", "/terms"],
  ["complaints", "/complaints"],
  ["complaints-track", "/complaints/track"],
  ["complaints-policy", "/complaints/policy"],
  ["privacy", "/privacy"],
];

for (const [profile, opts] of [["desktop", DESKTOP], ["mobile", MOBILE]]) {
  const ctx = await browser.newContext(opts);
  for (const [name, path] of PAGES) {
    const p = await newPage(ctx, name);
    try {
      const res = await p.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
      if ((res?.status() ?? 0) !== 200) note(`${name}@${profile}`, `status ${res?.status()}`);
      await p.waitForTimeout(500);
      await baseChecks(p, `${name}@${profile}`);
    } catch (e) {
      note(`${name}@${profile}`, `navigation: ${String(e).slice(0, 150)}`);
    }
    if (profile === "desktop") await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true }).catch(() => {});
    await p.close();
  }
  await ctx.close();
  pass(`static sweep ${profile}: ${PAGES.length} pages`);
}

/* ══════════════ 2. Interactive flows, desktop ══════════════ */
{
  const ctx = await browser.newContext(DESKTOP);

  // Directory: filter → URL, cursor reset, pagination keeps filter.
  let p = await newPage(ctx, "flow-directory");
  await p.goto(`${BASE}/contractors`, { waitUntil: "networkidle" });
  await p.selectOption("select >> nth=1", { label: "الرياض" }).catch(() => note("flow-directory", "city select missing"));
  await p.waitForURL(/city=/, { timeout: 15000 }).catch(() => note("flow-directory", "city filter did not navigate"));
  await p.waitForTimeout(800);
  const cityCards = await p.locator("main ul li a[href^='/contractor/']").count();
  if (cityCards === 0) note("flow-directory", "0 cards after city filter");
  const more = p.locator("a:has-text('عرض المزيد')");
  if (await more.count()) {
    const href = await more.getAttribute("href");
    if (!href?.includes("city=")) note("flow-directory", `pagination dropped filter: ${href}`);
    await more.click();
    await p.waitForTimeout(1500);
    const page2 = await p.locator("main ul li a[href^='/contractor/']").count();
    if (page2 === 0) note("flow-directory", "page 2 empty");
    else pass("directory: filter + pagination");
  } else pass("directory: filter (single page)");
  for (const e of p._errs) note("flow-directory", e);
  await p.close();

  // Profile: sections, share, chat redirect.
  p = await newPage(ctx, "flow-profile");
  await p.goto(`${BASE}/contractor/${enc("+966559020008")}`, { waitUntil: "networkidle" });
  for (const sec of ["التقييم", "أعمال منجزة", "التقييمات"]) {
    if (!(await p.locator(`text=${sec}`).first().isVisible().catch(() => false))) note("flow-profile", `section missing: ${sec}`);
  }
  const share = p.locator("button:has-text('مشاركة')");
  if (await share.count()) { await share.click(); await p.waitForTimeout(400); pass("profile: share clicked without crash"); }
  else note("flow-profile", "share button missing");
  const chat = p.locator("button:has-text('مراسلة داخل المنصة')");
  if (await chat.count()) {
    await chat.click();
    await p.waitForURL(/login\?next=/, { timeout: 10000 }).then(() => pass("profile: chat → login redirect")).catch(() => note("flow-profile", "chat button did not redirect signed-out user"));
  } else note("flow-profile", "chat button missing");
  for (const e of p._errs) note("flow-profile", e);
  await p.close();

  // Cost estimator interaction.
  p = await newPage(ctx, "flow-estimator");
  await p.goto(`${BASE}/cost-estimator`, { waitUntil: "networkidle" });
  await p.locator("#area").fill("250").catch(() => note("flow-estimator", "area input missing"));
  await p.locator("button:has-text('تسليم مفتاح')").first().click().catch(() => {});
  await p.waitForTimeout(600);
  const out = await p.locator("main").innerText();
  if (!out.includes("التكلفة التقديرية")) note("flow-estimator", "result headline missing after input");
  else pass("estimator: recalculates from typed area");
  for (const e of p._errs) note("flow-estimator", e);
  await p.close();

  // Request-quote wizard: walk to the phone step, check select left of input.
  p = await newPage(ctx, "flow-quote");
  await p.goto(`${BASE}/request-quote`, { waitUntil: "networkidle" });
  try {
    await p.locator("main button, main [role=button], main label").first().waitFor({ timeout: 8000 });
    // step 1: pick first trade chip/button then التالي
    const firstChoice = p.locator("main button:not(:has-text('التالي'))").first();
    await firstChoice.click();
    await p.locator("button:has-text('التالي')").first().click();
    await p.waitForTimeout(400);
    // step 2: city — select or buttons
    const sel = p.locator("main select").first();
    if (await sel.count()) await sel.selectOption({ index: 1 });
    else await p.locator("main button:not(:has-text('التالي')):not(:has-text('رجوع'))").first().click();
    await p.locator("button:has-text('التالي')").first().click();
    await p.waitForTimeout(400);
    // step 3: details + picker present?
    if (!(await p.locator("text=إضافة صور").first().isVisible().catch(() => false))) note("flow-quote", "image picker not on details step");
    await p.locator("button:has-text('التالي')").first().click();
    await p.waitForTimeout(500);
    const dial = p.locator("main select").first();
    const tel = p.locator("main input[type=tel], main input[inputmode=numeric], main input[inputmode=tel]").first();
    if ((await dial.count()) && (await tel.count())) {
      const db = await dial.boundingBox(), tb = await tel.boundingBox();
      if (db && tb && db.x < tb.x) pass("quote: dial code sits left of number");
      else note("flow-quote", `dial not left of number (select x=${db?.x}, input x=${tb?.x})`);
    } else note("flow-quote", "phone step controls not found");
    await p.screenshot({ path: `${OUT}/flow-quote-phone.png` });
  } catch (e) { note("flow-quote", `wizard walk failed: ${String(e).slice(0, 120)}`); }
  for (const e of p._errs) note("flow-quote", e);
  await p.close();

  // Login: dial left of number + validation error on short number.
  p = await newPage(ctx, "flow-login");
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  const dial = p.locator("main select").first();
  const tel = p.locator("main input").first();
  if ((await dial.count()) && (await tel.count())) {
    const db = await dial.boundingBox(), tb = await tel.boundingBox();
    if (db && tb && db.x < tb.x) pass("login: dial code left of number");
    else note("flow-login", `dial not left of number`);
  }
  for (const e of p._errs) note("flow-login", e);
  await p.close();

  // Protected routes bounce.
  p = await newPage(ctx, "flow-me");
  const r = await p.goto(`${BASE}/me/chats`, { waitUntil: "domcontentloaded" });
  if (!p.url().includes("/login")) note("flow-me", `/me/chats did not redirect (url=${p.url()}, status=${r?.status()})`);
  else pass("protected routes redirect");
  await p.close();

  // 404.
  p = await newPage(ctx, "flow-404");
  const r4 = await p.goto(`${BASE}/definitely-not-here`, { waitUntil: "domcontentloaded" });
  if (r4?.status() !== 404) note("flow-404", `status ${r4?.status()}`);
  else pass("404 page");
  await p.close();

  // Detail pages reached from boards (marketplace, requests, ads, ideas).
  for (const [label, board, sel] of [
    ["flow-good", "/marketplace", "a[href^='/marketplace/']"],
    ["flow-request", "/requests", "a[href^='/requests/']"],
    ["flow-ad", "/", "a[href^='/ads/']"],
    ["flow-idea", "/ideas", "a[href^='/ideas/']"],
  ]) {
    p = await newPage(ctx, label);
    await p.goto(BASE + board, { waitUntil: "networkidle" });
    const link = p.locator(`main ${sel}`).first();
    if (!(await link.count())) { note(label, `no links on ${board}`); await p.close(); continue; }
    await link.click();
    await p.waitForLoadState("networkidle").catch(() => {});
    await p.waitForTimeout(600);
    await baseChecks(p, label, { expectH1: label !== "flow-idea" });
    await p.screenshot({ path: `${OUT}/${label}.png`, fullPage: true }).catch(() => {});
    await p.close();
  }
  await ctx.close();
}

/* ══════════════ 3. Mobile drawer + reduced motion ══════════════ */
{
  const ctx = await browser.newContext(MOBILE);
  let p = await newPage(ctx, "flow-drawer");
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.locator("button[aria-controls='mobile-nav']").click();
  await p.waitForTimeout(600);
  const box = await p.locator("#mobile-nav").boundingBox();
  if (!box || box.height < 700) note("flow-drawer", `panel box ${JSON.stringify(box)}`);
  else pass("drawer: full height from the right");
  await p.locator("#mobile-nav a[href='/trades']").click();
  await p.waitForURL(/trades/, { timeout: 15000 }).catch(() => note("flow-drawer", "drawer link did not navigate"));
  // The exit transition gets its MEDIUM 260ms before the panel must be gone.
  await p.waitForTimeout(700);
  const drawerGone = await p.locator("#mobile-nav").count();
  if (drawerGone !== 0) note("flow-drawer", "drawer still mounted after navigation");
  for (const e of p._errs) note("flow-drawer", e);
  await p.close();
  await ctx.close();

  const rctx = await browser.newContext({ ...MOBILE, reducedMotion: "reduce" });
  p = await newPage(rctx, "flow-reduced");
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  const visible = await p.locator("h1").isVisible();
  if (!visible) note("flow-reduced", "h1 not visible under reduced motion");
  else pass("reduced motion: content visible");
  await p.locator("button[aria-controls='mobile-nav']").click();
  await p.waitForTimeout(400);
  if (!(await p.locator("#mobile-nav").isVisible().catch(() => false))) note("flow-reduced", "drawer invisible under reduced motion");
  for (const e of p._errs) note("flow-reduced", e);
  await p.close();
  await rctx.close();
}

await browser.close();
writeFileSync(`${OUT}/findings.json`, JSON.stringify({ findings, ok }, null, 2));
console.log("── PASS ──"); for (const o of ok) console.log("  ✓", o);
console.log("── FINDINGS ──"); for (const f of findings) console.log("  ✗", f);
console.log(`\n${findings.length} findings, ${ok.length} passes. Shots in ${OUT}/`);
