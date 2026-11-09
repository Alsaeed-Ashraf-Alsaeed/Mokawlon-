// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The owner's controls under one of their own projects: edit, close or
 * reopen, delete.
 *
 * ## Why this exists
 *
 * Everything else a person posts here already had them. A property has
 * `MyPropertyActions` and a marketplace listing has `MyListingActions` — and
 * the app has had delete and edit on a project card since
 * `asked_services_page.dart` shipped them. The site had neither: «طلباتي»
 * listed projects with links to their offers and their public page, and no way
 * to change or remove one. Somebody who mistyped their phone number into a
 * project description could read it on the board and do nothing about it.
 *
 * ## What each write is
 *
 * The build's engine's (`requestChoice.ts`, W-2n): on Firebase the client SDK
 * against `firestore.rules`, which is the boundary for the app's writes too; on
 * the new backend the API's D5 and D7, as the app's API build sends them.
 *
 *  * **edit** is a link to the composer — an edit to a project the queue has
 *    not passed puts it back in the queue, and an approved one stays on the
 *    board (see `RequestForm`);
 *  * **close / reopen** — on Firebase `status` and `isOpen` written together,
 *    because `isOpen` is the field the board's `where` reads; on the new backend
 *    D5, which refuses any other state. Closing asks first, as the app's status
 *    control does («هل تم العثور على مقاول ؟»): it takes the project out of
 *    every contractor's feed. Hidden while a project is still with an admin:
 *    there is nothing to close that anyone can see, and both refuse the write;
 *  * **delete** — on Firebase the `askedServices` rule's `isOwner(phone) ||
 *    isModerator()`, the same path `APP_STORE_REVIEW_NOTES.md` commits to for
 *    removing content within 24 hours; on the new backend D7, which takes the
 *    project down and keeps the row for the contractors who priced it.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { awaitingReview, requestSlugFor, type AskedServiceStatus } from "@/lib/models/askedService";
import { loadRequestEngine } from "./requestChoice";

export function MyRequestActions({
  phone,
  date,
  status,
  cancelled = false,
  applicationsCount,
}: {
  phone: string;
  /** The project's own id: on Firebase the document's, which is also its date; on the new backend its id. */
  date: string;
  status: AskedServiceStatus;
  /** «إلغاء المشروع» (0390): a cancelled project is closed for good — no reopen, which D5 refuses. */
  cancelled?: boolean;
  /** Named in the delete confirmation: deleting a project with offers on it
   *  throws away work other people did, and they should be told that before
   *  they do it, not after. */
  applicationsCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const project = { phone, id: date };
  const underReview = awaitingReview(status);
  const closed = status === "closed";
  // The lifecycle states the accept and completion flows own. Closing or
  // reopening a hired or finished project would quietly un-hire or un-finish
  // it with one press.
  const locked = status === "inProgress" || status === "completed" || cancelled;

  async function setOpen(open: boolean) {
    // The app's question before a close (asked_service_status.dart), in its words; a reopen is asked nothing.
    if (!open && !window.confirm("هل تم العثور على مقاول ؟\n\nسيتم إغلاق الطلب وإخفاؤه عن المقاولين، ويمكنك إعادة فتحه في أي وقت")) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadRequestEngine()).setOpen(project, open);
      if (!done.ok) {
        setError(done.message);
        return;
      }
      router.refresh();
    } catch {
      // The engine itself did not arrive: nothing was written.
      setError("تعذر تحديث حالة المشروع");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const warning = applicationsCount > 0
      ? `على هذا المشروع ${applicationsCount} عرضاً. سيتم حذفه نهائياً ولا يمكن التراجع. متابعة؟`
      : "سيتم حذف المشروع نهائياً ولا يمكن التراجع. متابعة؟";
    if (!window.confirm(warning)) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadRequestEngine()).withdraw(project);
      if (!done.ok) {
        setError(done.message);
        return;
      }
      router.refresh();
    } catch {
      // The engine itself did not arrive: nothing was written.
      setError("تعذر حذف المشروع");
    } finally {
      setBusy(false);
    }
  }

  const action =
    "text-sm font-semibold transition-opacity duration-fast hover:opacity-75 disabled:opacity-40";

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Link
        href={`/me/requests/${requestSlugFor(date)}/edit`}
        className="link-rule text-sm font-semibold text-accent"
      >
        {underReview ? "تعديل وإعادة الإرسال" : "تعديل"}
      </Link>

      {!underReview && !locked && (
        <button
          type="button"
          disabled={busy}
          onClick={() => setOpen(closed)}
          className={`${action} text-ink-muted`}
        >
          {closed ? "إعادة الفتح" : "إغلاق المشروع"}
        </button>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={remove}
        className={`${action} text-red-700`}
      >
        حذف
      </button>

      {error && (
        <span role="alert" className="text-sm text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}
