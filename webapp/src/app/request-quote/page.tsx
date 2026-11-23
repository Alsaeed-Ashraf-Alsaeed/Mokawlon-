// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Metadata } from "next";
import { currentPhone } from "@/lib/auth/server";
import { currentMe } from "@/lib/auth/account";
import { signInFrom } from "@/lib/auth/signInMode";
import { QuoteRequestForm } from "@/components/QuoteRequestForm";
import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { TAP_BAND } from "@/components/tapBand";
import { CONTRACTOR_INSTEAD, NOT_A_CUSTOMER } from "@/lib/requestPoster";

/*
 * The page is the funnel's frame (0511): a visitor proves their number (the code, and a name for a new account) and then fills the ONE project
 * form, the same component `/me/requests/new` draws, whose single send is the full brief; a signed-in visitor sees the form at once. The old
 * thin request and its follow-on step are gone with the edit of a project that waits.
 *
 * There is nothing to revalidate here, which is why there is no `revalidate`
 * export: the page reads the query string and the session cookie, renders a
 * client form, and touches Firestore not at all. The export that used to sit
 * here was doubly inert — a `searchParams` read makes the route dynamic
 * regardless — and it implied a caching story for a page that has no data to
 * cache.
 *
 * Firebase's `currentPhone()` is a cookie decode, not a document read, so a
 * visitor who opens this page and leaves still costs nothing. On the new
 * backend a signed-in visitor costs one transaction — the token checked, then
 * the sign-in's liveness and the account by its key (`currentMe()`, which also says whether it is a contractor's) — and
 * one with no sign-in nothing. Who they are decides how long the form is; WHAT
 * is on their account is read by the form itself, once, and only if they get
 * as far as publishing.
 */

type Search = Promise<{
  service?: string;
  city?: string;
  min?: string;
  max?: string;
}>;

export const metadata: Metadata = {
  title: "اطلب عروض أسعار من مقاولين",
  description:
    "اشرح مشروعك مرة واحدة، ويصلك عروض أسعار من مقاولين في مدينتك متخصصين في نوع العمل المطلوب. مجاناً ودون وسيط.",
  alternates: { canonical: "/request-quote" },
};

/** A budget bound as the request document will accept it: finite, positive, and
 *  under the ceiling the rules enforce. Anything else is unstated, which is the
 *  honest reading of a hand-edited query string. */
function budgetParam(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.round(n), 100_000_000);
}

export default async function RequestQuotePage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const { service, city, min, max } = await searchParams;
  // A pair the wrong way round is no budget anybody stated: nothing on the site links with one, so it reads as unstated rather than
  // open the form on a pair the new backend's D3 would refuse (budget_backwards).
  const [low, high] = [budgetParam(min), budgetParam(max)];
  const backwards = low > 0 && high > 0 && low > high;
  // The number on the session, from whichever sign-in this build runs: Firebase's cookie, or the new backend's account
  // read as the signed-in visitor (W-2l) — null for a visitor neither recognises, and for an account with no number.
  const onNewBackend = signInFrom(process.env) === "api";
  const found = onNewBackend ? await currentMe() : null;
  const sessionPhone = onNewBackend ? (found?.me.phone ?? null) : await currentPhone();
  // A contractor's account posts no request (NOT-A-CUSTOMER, 0369): the form is not offered, the board is. A
  // contractor is an account with a contractor profile — the server's own test (core's createRequest, 0369), never
  // the sign-up's choice, so the offer and the refusal cannot disagree.
  const contractor = found !== null && found.me.contractor !== null;

  return (
    <main>
      {/* A split, not a centred column.
          The funnel is the sign-in and then the one project form, and a centred `max-w-xl` gave a desktop
          visitor a phone-width column in the middle of a blank page,
          with the reasons to fill it in nowhere at all. The reassurance rail
          beside it — free, no middleman, how it works — is what a landing page
          for a lead form has to carry, and it costs nothing on a phone where it
          simply stacks underneath. */}
      <div className="relative isolate overflow-hidden bg-ground">
        <div aria-hidden="true" className="aurora opacity-60" />
        <div aria-hidden="true" className="grid-lines absolute inset-0 -z-10 opacity-60" />

        <Container className="relative grid gap-12 pb-[var(--section-y)] pt-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pt-16">
          <div className="min-w-0">
            <p className="eyebrow rise-in mb-4">مجاناً ودون وسيط</p>
            <h1 className="rise-in text-balance text-h1 font-extrabold [--i:1]">اطلب عروض أسعار</h1>
            <p className="rise-in mt-4 max-w-xl text-lede text-pretty text-ink-muted [--i:2]">
              اشرح مشروعك مرة واحدة، ونوصله إلى مقاولين في مدينتك يعملون في نفس
              التخصص، ودون أي رسوم. {sessionPhone ? "" : "أثبت رقمك أولاً، ثم "}اكتب كل ما يلزم لتسعيره قبل الإرسال.
            </p>

            <div className="rise-in mt-9 [--i:3]">
              {contractor ? (
                <div className="rounded-[var(--radius-panel)] border border-card-edge bg-card p-6 text-center shadow-[var(--shadow-inset-light),var(--shadow-soft)]">
                  <p className="font-bold">{NOT_A_CUSTOMER}</p>
                  <Link href={CONTRACTOR_INSTEAD.href} className="link-rule mt-3 font-semibold text-accent">{CONTRACTOR_INSTEAD.label}</Link>
                </div>
              ) : (
                <QuoteRequestForm
                  initialService={service}
                  initialCity={city}
                  budgetMin={backwards ? 0 : low}
                  budgetMax={backwards ? 0 : high}
                  sessionPhone={sessionPhone}
                />
              )}
            </div>
          </div>

          <aside className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:self-start">
            <div className="edge-light rise-in rounded-[var(--radius-hero)] border border-card-edge bg-card p-7 shadow-[var(--shadow-inset-light),var(--shadow-raised)] [--i:2]">
              <h2 className="text-h3 font-bold">كيف تصل عروضك؟</h2>
              <ol className="reveal-stagger relative mt-5 space-y-5 before:absolute before:inset-y-4 before:start-4 before:w-px before:bg-line">
                {[
                  {
                    t: "تشرح مشروعك",
                    d: "نوع المشروع، مواصفاته، موقعه، وصور الموقع — كلها قبل الإرسال.",
                  },
                  {
                    t: "يصل الطلب للمقاولين",
                    // The new backend files every request pending: a moderator opens it, and only then is it
                    // announced (0264), as the done screen says (the W-2l review's F1). Firebase's is written open.
                    d: onNewBackend
                      ? "يراه المقاولون المطابقون لتخصصك ومدينتك بعد مراجعته، خلال 24 ساعة."
                      : "المطابقون لتخصصك ومدينتك يرونه فور نشره.",
                  },
                  {
                    t: "تصلك العروض",
                    d: "عادةً خلال يوم إلى يومين، وتقارن بينها وتختار.",
                  },
                ].map((s, i) => (
                  <li key={s.t} className="relative flex gap-4">
                    <span
                      aria-hidden="true"
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-white shadow-glow ring-4 ring-card"
                    >
                      {i + 1}
                    </span>
                    <span>
                      <span className="block font-bold">{s.t}</span>
                      <span className="mt-1 block text-sm leading-relaxed text-ink-muted">
                        {s.d}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>

              <ul className="mt-7 space-y-2.5 border-t border-line/60 pt-6 text-sm">
                {["مجاني تماماً", "بدون عمولة على الاتفاق", "رقمك لا يُنشر على الموقع"].map(
                  (t) => (
                    <li key={t} className="flex items-center gap-2.5 text-ink-muted">
                      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="check-draw shrink-0 text-accent">
                        <path d="m5 12.5 4.5 4.5L19 7" />
                      </svg>
                      {t}
                    </li>
                  ),
                )}
              </ul>
            </div>

            <p className="mt-5 px-2 text-sm leading-relaxed text-ink-faint">
              تفضّل تدور بنفسك؟{" "}
              {/* A 44px band over the 23px line for a phone's finger (TAP_BAND); link-rule's own underline is its ::after. */}
              <Link href="/contractors" spinner={false} className={`${TAP_BAND} link-rule font-semibold text-accent`}>
                تصفح دليل المقاولين
              </Link>
              .
            </p>
          </aside>
        </Container>
      </div>
    </main>
  );
}
