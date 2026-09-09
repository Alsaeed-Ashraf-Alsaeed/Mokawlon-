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
 * `MyPropertyActions`, a marketplace listing has `MyListingActions`, a
 * goods listing has `MyGoodActions` — and the app has had delete and edit on
 * a project card since `asked_services_page.dart` shipped them. The site had
 * neither: «طلباتي» listed projects with links to their offers and their public
 * page, and no way to change or remove one. Somebody who mistyped their phone
 * number into a project description could read it on the board and do nothing
 * about it.
 *
 * ## What each write is
 *
 * All three are the client SDK against `firestore.rules`, which is the boundary
 * for the app's writes too:
 *
 *  * **edit** is a link to the composer — an edit to a project the queue has
 *    not passed puts it back in the queue, and an approved one stays on the
 *    board (see `RequestForm`);
 *  * **close / reopen** writes `status` and `isOpen` together, because `isOpen`
 *    is the field the board's `where` reads and two writes that could disagree
 *    is how a project gets closed on one screen and stays listed on every
 *    other. Hidden while a project is still with an admin: there is nothing to
 *    close that anyone can see, and the rules refuse the write anyway;
 *  * **delete** is the `askedServices` rule's `isOwner(phone) || isModerator()`
 *    — the same path `APP_STORE_REVIEW_NOTES.md` commits to for removing
 *    content within 24 hours.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppLink as Link } from "@/components/nav/AppLink";
import { deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { awaitingReview, requestSlugFor, type AskedServiceStatus } from "@/lib/models/askedService";

export function MyRequestActions({
  phone,
  date,
  status,
  applicationsCount,
}: {
  phone: string;
  /** The document id, which is also the project's date. */
  date: string;
  status: AskedServiceStatus;
  /** Named in the delete confirmation: deleting a project with offers on it
   *  throws away work other people did, and they should be told that before
   *  they do it, not after. */
  applicationsCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ref = doc(db, "users", phone, "askedServices", date);
  const underReview = awaitingReview(status);
  const closed = status === "closed";
  // The lifecycle states the accept and completion flows own. Closing or
  // reopening a hired or finished project would quietly un-hire or un-finish
  // it with one press.
  const locked = status === "inProgress" || status === "completed";

  async function setOpen(open: boolean) {
    setBusy(true);
    setError(null);
    try {
      await updateDoc(ref, { status: open ? "open" : "closed", isOpen: open });
      router.refresh();
    } catch {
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
      await deleteDoc(ref);
      router.refresh();
    } catch {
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
