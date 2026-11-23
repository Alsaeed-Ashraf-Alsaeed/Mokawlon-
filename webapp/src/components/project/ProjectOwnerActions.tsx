// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * The customer's own two doors at the top of their project's page (the app's `_topButtons` to its owner): «عدّل وأعد الإرسال»,
 * the form that published it, for a project a moderator refused or took down (0511: the save makes a NEW project and deletes this
 * one), and «حذف», asked first in the app's own question (`_confirmDelete`'s AlertDialog: «حذف
 * المشروع», «حذف» in red and «إلغاء») — V's Dialog, never the browser's own box. The delete is the build's request
 * engine's (`requestChoice.ts`: Firebase's rule, or the new backend's D7, which refuses a hired project until it is
 * cancelled and says so); done, the customer is back on «مشاريعي», as the app pops the page. The edit only with an address
 * to open (`editHref`): none unless a moderator refused or took the project down, and none once an offer is accepted (0511 and
 * E-a, the page asks `ownerMayEdit`), and «حذف» alone stays — except while
 * the work is under way, when `deletable` is false and «حذف» goes too: the server refuses a hired project's delete
 * (`request_hired`, «ألغِ المشروع أولًا»), and the hire's card offers «إلغاء المشروع» (the app's `_isOwner &&
 * !widget.askedService.isInProgress`, f6239dfca; the owner, 22 Nov 2026, «4-fix it»).
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { loadRequestEngine } from "@/components/me/requestChoice";
import { PROJECT_PAGE } from "@/lib/models/projectPage";
import { EASE, FAST, seconds } from "@/lib/motion";
import { Dialog } from "@/components/ui/Dialog";

const PILL =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/85 px-4 text-sm font-bold shadow-soft backdrop-blur-md transition-transform duration-fast hover:-translate-y-0.5 active:scale-95 disabled:opacity-60";

export function ProjectOwnerActions({ phone, projectId, editHref, deletable = true, takenDown = false }: {
  phone: string;
  projectId: string;
  editHref: string | null;
  /** «حذف» is drawn: not while the work is under way. */
  deletable?: boolean;
  /** A report's takedown hid the project (0384): READ-ONLY, with «عدّل وأعد الإرسال» alone (0511): never a «حذف», whatever `deletable` says. */
  takenDown?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // «حذف المشروع»'s question: open or not. Its answers close it; «حذف» then sends.
  const [asking, setAsking] = useState(false);
  const close = () => setAsking(false);

  async function remove() {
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

  // Neither door: nothing to draw.
  const canDelete = deletable && !takenDown;
  if (editHref === null && !canDelete) return null;

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        {editHref !== null && <Link href={editHref} className={`${PILL} text-ink`}>{PROJECT_PAGE.edit}</Link>}
        {canDelete && (
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className={`${PILL} text-red-700`}>
            {busy && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden />}
            {PROJECT_PAGE.delete}
          </button>
        )}
      </div>
      <Dialog
        open={asking}
        onClose={close}
        role="alertdialog"
        tone="danger"
        title={PROJECT_PAGE.deleteTitle}
        description={PROJECT_PAGE.deleteBody}
        actions={
          <>
            <button
              type="button"
              className="btn min-h-11 rounded-full bg-danger px-6 text-sm font-extrabold text-white transition-[filter,transform,scale] duration-fast hover:brightness-110 active:scale-[0.97]"
              onClick={() => {
                close();
                void remove();
              }}
            >
              {PROJECT_PAGE.delete}
            </button>
            <button type="button" className="btn btn-outline min-h-11 rounded-full px-6 text-sm font-bold" onClick={close}>
              {PROJECT_PAGE.deleteCancel}
            </button>
          </>
        }
      />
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
