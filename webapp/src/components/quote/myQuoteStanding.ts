// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * How a contractor's own quote stands, as the project page's bar says it once one is filed (243870b0; the owner, 16 Nov
 * 2026: «remove this cards and instead [of] the button edit your offer you add display your offer»): the app's
 * `myQuoteStatus` (applications_section.dart at 74970d0a) — a sentence and a colour, so «تم قبول عرضك» and «لم يتم قبول
 * عرضك» never look alike — the price when there is one, and «تفاصيل عرضك», which opens «عرضي على هذا المشروع». Before a
 * quote the bar offers «تقديم عرض سعر». Pure: no React.
 */
import { builtSignIn, type SignIn } from "@/lib/auth/builtSignIn";
import type { Application } from "@/lib/models/application";
import type { QuoteIconName } from "./quoteIcons";

/** The bar's two doors, and «عرضي على هذا المشروع»'s bar's (my_quote_page.dart's _editBar), word for word. */
export const BAR = {
  details: "تفاصيل عرضك",
  apply: "تقديم عرض سعر",
  edit: "تعديل عرضك",
} as const;

export type QuoteTone = "accepted" | "withdrawn" | "notPicked" | "refused" | "waiting";

/** D12's quote may say a hire of another quote turned it out (0479's `lostToHire`). */
export type WithLostToHire = Application & { lostToHire?: boolean };

/** Whether a hire of another quote turned this one out: a refused quote with the mark (the app's notPicked). */
export const notPicked = (a: WithLostToHire): boolean => a.status === "rejected" && a.lostToHire === true;

/** The reason D13's 409 `conflict` gives for an edit of a quote that no longer stands, or null while it may be edited: hired
 *  (`already_approved`), passed over for another hire (`not_picked`, 0485), refused by the customer (`quote_refused`) or
 *  withdrawn by its contractor (`quote_withdrawn`, 0510) — each a reason `apiMessage` has the app's sentence for. */
export function closedQuoteReason(a: WithLostToHire | null): "already_approved" | "not_picked" | "quote_refused" | "quote_withdrawn" | null {
  if (a === null) return null;
  if (a.status === "approved") return "already_approved";
  if (notPicked(a)) return "not_picked";
  if (a.status === "rejected") return "quote_refused";
  return a.status === "withdrawn" ? "quote_withdrawn" : null;
}

/** The quote's standing on the bar: `myQuoteStatus`, in its order. */
export function quoteStanding(a: WithLostToHire): { tone: QuoteTone; label: string; icon: QuoteIconName } {
  if (a.status === "approved") return { tone: "accepted", label: "تم قبول عرضك", icon: "checkCircle" };
  if (a.status === "withdrawn") return { tone: "withdrawn", label: "سحبت هذا العرض", icon: "undo" };
  if (notPicked(a)) return { tone: "notPicked", label: "لم يتم اختيار عرضك", icon: "minusCircle" };
  if (a.status === "rejected") return { tone: "refused", label: "لم يتم قبول عرضك", icon: "cancel" };
  return { tone: "waiting", label: "عرضك قيد المراجعة", icon: "hourglass" };
}

/** «تفاصيل عرضك»: «عرضي على هذا المشروع» by the project's id, the new backend's page. A Firebase build has no such page
 *  (its quote has no address of its own), so it opens «عروضي». */
export function myOfferHref(projectId: string, build: SignIn = builtSignIn): string {
  return build === "api" ? `/me/offers/${encodeURIComponent(projectId)}` : "/me/offers";
}
