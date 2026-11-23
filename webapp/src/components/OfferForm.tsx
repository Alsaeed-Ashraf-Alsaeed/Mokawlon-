// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `OfferFormLive`.
 *
 * A signed-out visitor gets the sign-in link and the app badges — which is all
 * the Live half could do for them anyway, after loading the Firebase SDK to
 * find out. The 668 KB SDK is fetched only when the session cookie says there
 * is somebody who could actually bid. Same shape as `StartChatButton`.
 *
 * In a build for the new backend (W-2s) that cookie is the API's sign-in mark
 * (`mk_in`, `@/lib/auth/signedInMark`), as the account menu reads it, and the
 * Live half asks the API — no Firebase at all.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { AppLink as Link } from "@/components/nav/AppLink";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";

const Live = dynamic(
  () => import("./OfferFormLive").then((m) => m.OfferFormLive),
  { ssr: false },
);

export function OfferForm(props: {
  /** The customer's number on Firebase; "" on the new backend. */
  customerPhone: string;
  /** The project's date on Firebase, its id on the new backend. */
  serviceDate: string;
  customerName: string;
  projectSummary: string;
  projectLocation: string;
  /** The public slug, so sign-in comes back to this project. */
  slug: string;
  /** The project still takes offers; when not, a filed quote is still said, and nothing else is offered. */
  takesOffers?: boolean;
  /** The customer's budget and «موعد البدء», as the page shows them, for the sheet (4c4af9409). */
  budgetMin?: number | null;
  budgetMax?: number | null;
  startWindow?: string | null;
  /** Whose draft the sheet keeps in this browser; '' or absent keeps none. */
  draftAccount?: string;
}) {
  const takesOffers = props.takesOffers ?? true;
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);

  if (builtSignIn === "api" ? !marked : !uid) {
    // Nobody signed in: the door to sign in, beside the budget the bar writes; on a project closed to offers, nothing
    // (the bar says so), since there is no quote of theirs to say.
    if (!takesOffers) return null;
    return (
      <Link
        href={`/login?next=${encodeURIComponent(`/requests/${props.slug}`)}`}
        className="btn btn-primary shrink-0 px-5 text-[15px] font-bold"
      >
        سجّل الدخول وقدّم عرضك
      </Link>
    );
  }

  return <Live {...props} takesOffers={takesOffers} />;
}
