// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { AppLink as Link } from "@/components/nav/AppLink";
import { Container } from "@/components/layout/Container";
import { useEffect } from "react";

/**
 * The route-level error boundary.
 *
 * Without it a thrown render — a Firestore read failing, a malformed document —
 * shows Next's default English error screen. The message stays deliberately
 * vague: the underlying error can contain a document path or a field name, and
 * neither belongs on a stranger's screen.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The digest is what correlates this screen with the server log entry; the
    // message itself is already logged server-side.
    console.error("route error", error.digest ?? error.message);
  }, [error]);

  return (
    <main className="relative isolate flex min-h-[calc(100dvh-var(--header-h))] items-center overflow-hidden bg-[linear-gradient(180deg,var(--color-surface)_0%,var(--color-ground)_70%)]">
      {/* The 404's light: the aurora, a dot field fading out from the middle, a grain. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="aurora opacity-60" />
        <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,#000_25%,transparent_72%)]" />
        <div className="grain-layer absolute inset-0" />
      </div>

      <Container className="relative py-20 text-center">
        <div className="stagger-in flex flex-col items-center">
        {/* The wave brings the mark in; it floats on the span inside, so the two animations never share one element. */}
        <div aria-hidden="true">
        <span className="glass animate-float-y mx-auto grid size-20 place-items-center rounded-[1.75rem] text-accent shadow-lift">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 8.5v5" />
            <path d="M12 17h.01" />
            <circle cx="12" cy="12" r="9" />
          </svg>
        </span>
        </div>

        <h1 className="mt-7 text-balance text-h1 font-extrabold">حدث خطأ غير متوقع</h1>
        <p className="mx-auto mt-4 max-w-md text-lede text-pretty text-ink-muted">
          تعذر تحميل هذه الصفحة. يمكنك المحاولة مرة أخرى، أو الرجوع إلى الصفحة
          الرئيسية.
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={reset} className="btn btn-primary">
            إعادة المحاولة
          </button>
          <Link href="/" className="btn btn-outline">
            الصفحة الرئيسية
          </Link>
        </div>

        {error.digest && (
          <p className="mt-10 rounded-full bg-ink/[0.04] px-3 py-1 font-mono text-xs text-ink-faint" dir="ltr">
            {error.digest}
          </p>
        )}
        </div>
      </Container>
    </main>
  );
}
