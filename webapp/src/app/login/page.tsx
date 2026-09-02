"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { PhoneOtpFlow } from "@/components/auth/PhoneOtpFlow";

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
  const raw = params.get("next") ?? "/me";
  const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/me";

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
