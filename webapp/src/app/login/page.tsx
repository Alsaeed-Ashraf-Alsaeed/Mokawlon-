// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { PhoneOtpFlow } from "@/components/auth/PhoneOtpFlow";
import { AuthShell } from "@/components/auth/AuthShell";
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
            <Link href="/join" spinner={false} className="font-semibold text-accent">
              إنشاء حساب
            </Link>
          </p>
        }
      >
        <PhoneOtpFlow onSignedIn={() => router.replace(next)} />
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
          <p className="text-ink-faint">جارٍ التحميل…</p>
        </main>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
