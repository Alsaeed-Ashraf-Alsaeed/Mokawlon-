"use client";
// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { useState } from "react";
import { builtSignIn } from "@/lib/auth/builtSignIn";

/**
 * The callback of the server that started the verification. On the new backend, T2, on this site's own origin: the
 * reverse proxy routes `/api/v1` to the API (next.config.ts's rewrite under `next dev`), and T1's mock address is this
 * page on the same site (`mockProvider`). It built Firebase's address on every build, so a verification T1 started
 * never reached T2 (the W-3d review's F1). On Firebase, where `nafathCallback` is deployed: the same resolution as
 * `lib/complaints.ts`.
 */
function callbackUrl(): string {
  if (builtSignIn === "api") return "/api/v1/nafath/callback";
  const base = process.env.NEXT_PUBLIC_FUNCTIONS_BASE_URL;
  if (base) return `${base.replace(/\/$/, "")}/nafathCallback`;
  const known =
    process.env.NEXT_PUBLIC_SUBMIT_COMPLAINT_URL ||
    process.env.NEXT_PUBLIC_TRACK_COMPLAINT_URL;
  if (known) return known.replace(/\/[^/]+$/, "/nafathCallback");
  return "";
}

export function MockConsent({ state, nonce }: { state: string; nonce: string }) {
  const [going, setGoing] = useState(false);
  const url = callbackUrl();
  const ready = Boolean(state && nonce && url);

  function approve() {
    if (!ready || going) return;
    setGoing(true);
    // The "code" is the nonce we were handed. It proves the browser came
    // through the screen the server sent it to; it is not a credential and it
    // never leaves this deployment.
    // Against the page's own address: T2's is a path on this origin, Firebase's a URL of its own.
    const to = new URL(url, window.location.href);
    to.searchParams.set("state", state);
    to.searchParams.set("code", nonce);
    window.location.assign(to.toString());
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-16">
      <div className="rounded-2xl border-2 border-dashed border-warning/60 bg-warning/5 p-4 text-center">
        <p className="text-sm font-bold text-warning">
          شاشة محاكاة — ليست النفاذ الوطني الموحد
        </p>
        <p className="mt-1 text-xs text-ink-faint">
          Test double. This is NOT the Saudi National Single Sign-On.
        </p>
      </div>

      <h1 className="mt-8 text-h2 font-bold text-ink">تأكيد الهوية</h1>
      <p className="mt-3 leading-8 text-ink-muted">
        في النسخة النهائية ستظهر هنا شاشة النفاذ الوطني الموحد، وتؤكد هويتك من
        تطبيق نفاذ على جهازك. هذه الشاشة تحاكي تلك الخطوة حتى يكتمل الربط مع
        الجهة المشغّلة.
      </p>

      {!ready && (
        <p className="mt-6 rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger">
          رابط غير مكتمل. ابدأ التوثيق من صفحة حسابك.
        </p>
      )}

      <button
        type="button"
        onClick={approve}
        disabled={!ready || going}
        className="btn btn-primary mt-8"
      >
        {going ? "جارٍ العودة…" : "أؤكد هويتي والعودة إلى مقاولون"}
      </button>

      <a href="/me/nafath?nafath=cancelled" className="btn btn-outline mt-3">
        إلغاء
      </a>
    </main>
  );
}
