"use client";

import { AppLink as Link } from "@/components/nav/AppLink";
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
    <main className="mx-auto max-w-md px-4 pb-20 pt-20 text-center">
      <h1 className="text-xl font-bold">حدث خطأ غير متوقع</h1>
      <p className="mt-2 leading-relaxed text-ink-muted">
        تعذر تحميل هذه الصفحة. يمكنك المحاولة مرة أخرى.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="rounded-card bg-accent px-5 py-2.5 font-semibold text-white transition-opacity duration-fast hover:opacity-90"
        >
          إعادة المحاولة
        </button>
        <Link
          href="/"
          className="rounded-card border border-line px-5 py-2.5 font-medium text-ink-muted transition-colors duration-fast hover:text-ink"
        >
          الرئيسية
        </Link>
      </div>
      {error.digest && (
        <p className="mt-6 text-xs text-ink-faint" dir="ltr">
          {error.digest}
        </p>
      )}
    </main>
  );
}
