"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PhoneOtpFlow } from "@/components/auth/PhoneOtpFlow";
import { safeNext } from "@/lib/safe";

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

  return (
    <main className="mx-auto max-w-md px-4 pb-16 pt-10">
      <h1 className="text-2xl font-bold">تسجيل الدخول</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        أدخل رقم جوالك وسنرسل لك كود تحقق عبر واتساب.
      </p>

      <div className="card mt-6 p-5">
        <PhoneOtpFlow onSignedIn={() => router.replace(next)} />
      </div>

      <p className="mt-6 text-center text-sm text-ink-muted">
        ليس لديك حساب؟{" "}
        <Link href="/join" className="text-accent">
          إنشاء حساب
        </Link>
      </p>
    </main>
  );
}

export default function LoginPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={<main className="p-10 text-center text-ink-faint">...</main>}>
      <LoginInner />
    </Suspense>
  );
}
