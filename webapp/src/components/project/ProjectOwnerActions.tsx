// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * The customer's own two doors at the top of their project's page (the app's `_topButtons` to its owner): «تعديل», the
 * form that published it, and «حذف», asked first in the app's words. The delete is the build's request engine's
 * (`requestChoice.ts`: Firebase's rule, or the new backend's D7, which refuses a hired project until it is cancelled
 * and says so); done, the customer is back on «طلباتي», as the app pops the page.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { loadRequestEngine } from "@/components/me/requestChoice";
import { PROJECT_PAGE } from "@/lib/models/projectPage";
import { EASE, FAST, seconds } from "@/lib/motion";

const PILL =
  "inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white/85 px-4 text-sm font-bold shadow-soft backdrop-blur-md transition-transform duration-fast hover:-translate-y-0.5 active:scale-95 disabled:opacity-60";

export function ProjectOwnerActions({ phone, projectId, editHref }: { phone: string; projectId: string; editHref: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm(`${PROJECT_PAGE.deleteTitle}\n\n${PROJECT_PAGE.deleteBody}`)) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadRequestEngine()).withdraw({ phone, id: projectId });
      if (!done.ok) {
        setError(done.message || PROJECT_PAGE.deleteFailed);
        return;
      }
      router.push("/me/requests");
    } catch {
      setError(PROJECT_PAGE.deleteFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <Link href={editHref} className={`${PILL} text-ink`}>{PROJECT_PAGE.edit}</Link>
        <button type="button" disabled={busy} onClick={remove} className={`${PILL} text-red-700`}>
          {busy && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden />}
          {PROJECT_PAGE.delete}
        </button>
      </div>
      <AnimatePresence>
        {error && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className="max-w-xs rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 shadow-soft"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
