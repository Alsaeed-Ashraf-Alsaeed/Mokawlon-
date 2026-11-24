// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PhoneOtpFlow } from "@/components/auth/PhoneOtpFlow";
import { CODE_BUTTON, GUEST_ENTRY, SIGN_IN_TITLES, SIGN_IN_WORDS, WELCOME_TITLE } from "@/components/auth/signInWords";
import { AuthShell } from "@/components/auth/AuthShell";
import { Skeleton } from "@/components/ui/Skeleton";
import { safeNext } from "@/lib/safe";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { refresh } from "@/lib/api/auth";
import { claimAutomaticResume, resumeSignIn, tabStorage } from "@/lib/auth/resume";

/**
 * Sign in.
 *
 * Client-rendered and `noindex` (see robots.ts): there is nothing here for a
 * crawler, and a login page competing with the directory for crawl budget is
 * pure waste.
 */
function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  // Only a same-origin path is honoured. An absolute URL here would make this
  // an open redirect — a phishing link that logs a real user in and then bounces
  // them to somebody else's page.
  //
  // The check is "resolves to our own origin", not "looks like a path", because
  // the two are not the same string test. `/\evil.com` starts with a single
  // slash and is still absolute: a backslash and a forward slash are
  // interchangeable in a special-scheme URL, so a browser reads it as
  // `//evil.com`. Next's router agrees — it compares origins, finds one that is
  // not ours, and performs a full-page navigation off-site. Resolving the value
  // the same way the router will is the only version of this check that cannot
  // be one encoding trick short.
  const raw = params.get("next") ?? "/me";
  const next = safeNext(raw);

  // On the new backend a sign-in outlives its fifteen-minute `mk_at`: `mk_rt`, which the browser sends to
  // /api/v1/auth only, renews it. The gate sends a visitor whose `mk_at` has lapsed here, so before asking
  // for a code /login asks for the next pair, and with a sign-in to resume goes back where it was going:
  // at most once a minute in a tab, and with the form shown after a few seconds whatever the refresh is
  // doing (`@/lib/auth/resume`, which says why). Any refusal, or no answer, is the form. Firebase sign-in
  // has no such step (`builtSignIn`, fixed at build).
  const [resuming, setResuming] = useState(builtSignIn === "api");
  // The step the person is on, told by the flow: its title is the app's (welcome_screen.dart's line under «أهلاً بك», otp_page.dart's app
  // bar), as the public funnel names it (`QuoteRequestForm`); the new number's wall carries its own «حساب جديد».
  const [stage, setStage] = useState<"phone" | "code" | "wall">("phone");
  // Decided once a visit: React runs this effect twice in development, and the second run must not read
  // the first one's mark as a resume a moment ago.
  const mayResume = useRef<boolean | null>(null);
  useEffect(() => {
    if (builtSignIn !== "api") return;
    mayResume.current ??= claimAutomaticResume(tabStorage(), Date.now());
    if (!mayResume.current) {
      setResuming(false);
      return;
    }
    return resumeSignIn(refresh, () => router.replace(next), () => setResuming(false));
  }, [router, next]);

  return (
    <main>
      <AuthShell
        title="تسجيل الدخول"
        lede="أدخل رقم جوالك وسنرسل لك كود تحقق عبر واتساب."
        points={[
          {
            t: "إعلاناتك في مكان واحد",
            d: "عدّل، أوقف، أو جدّد ترخيص أي إعلان عقاري من حسابك.",
          },
          {
            t: "محادثاتك محفوظة",
            d: "نفس المحادثات على الجوال وعلى المتصفح، دون مشاركة رقمك.",
          },
          {
            t: "عروضك وطلباتك",
            d: "تابع العروض التي وصلتك أو التي قدّمتها، وقارن بينها.",
          },
        ]}
        footer={
          <p className="text-sm text-ink-muted">
            ليس لديك حساب؟{" "}
            <Link href="/join" spinner={false} className="link-rule font-semibold text-accent">
              إنشاء حساب
            </Link>
          </p>
        }
      >
        {resuming ? (
          <div role="status" className="flex flex-col gap-4">
            <Skeleton shape="line" className="w-24" />
            <Skeleton className="h-12 w-full" />
            <Skeleton shape="pill" className="h-12 w-full" />
            <p className="text-center text-sm text-ink-faint">جارٍ التحميل…</p>
          </div>
        ) : (
          <>
            {/* The welcome screen's head, as the app draws it: «أهلاً بك», and under it «سجّل دخولك بالجوال للمتابعة». The code step is
                titled «التحقق من الرقم» (otp_page.dart); the new number's wall carries its own «حساب جديد». */}
            {stage === "phone" && (
              <div className="mb-4">
                <h2 className="text-2xl font-bold">{WELCOME_TITLE}</h2>
                <p className="mt-1.5 text-sm text-ink-muted">{SIGN_IN_TITLES.phone}</p>
              </div>
            )}
            {stage === "code" && <h2 className="mb-4 text-lg font-bold">{SIGN_IN_TITLES.code}</h2>}
            {/* The app's words on the three steps, the same the public funnel draws: «تسجيل الدخول» on the number step, «أدخل رمز
                التحقق» over the code, «تأكيد» on its button (welcome_screen.dart, otp_page.dart). */}
            <PhoneOtpFlow onSignedIn={() => router.replace(next)} submitLabel={CODE_BUTTON} onStage={setStage} words={SIGN_IN_WORDS} />
            {/* «الدخول كزائر», under the sign-in button as on the welcome screen (`_continueAsGuest`): it leaves sign-in for the home,
                signed out. Nothing is made and nothing is sent: a plain link. */}
            {stage === "phone" && (
              <Link href="/" spinner={false} className="mt-3 block py-3 text-center font-semibold text-accent">
                {GUEST_ENTRY}
              </Link>
            )}
          </>
        )}
      </AuthShell>
    </main>
  );
}

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense
      fallback={
        <main className="grid min-h-[calc(100dvh-var(--header-h))] place-items-center px-5">
          <div role="status" className="flex w-full max-w-sm flex-col gap-4 rounded-[var(--radius-hero)] border border-card-edge bg-card p-7 shadow-[var(--shadow-inset-light),var(--shadow-raised)]">
            <Skeleton shape="line" className="w-2/5" />
            <Skeleton className="h-12 w-full" />
            <Skeleton shape="pill" className="h-12 w-full" />
            <p className="text-center text-sm text-ink-faint">جارٍ التحميل…</p>
          </div>
        </main>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
