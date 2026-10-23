// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
import { AppStoreBadges } from "@/components/AppStoreBadges";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";

// The mark changes only through a sign-in or out, which navigate or reload: nothing to subscribe to.
const subscribe = () => () => {};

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
}) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribe, () => holdsSignIn(document.cookie), () => false);

  if (builtSignIn === "api" ? !marked : !uid) {
    return (
      <>
        <p className="mt-3 text-sm leading-relaxed text-white/70">
          سجّل دخولك بحساب مقاول لتقديم عرضك، ويصل صاحب المشروع مباشرة دون وسيط.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(`/requests/${props.slug}`)}`}
          className="btn mt-6 w-full bg-white text-accent-strong hover:bg-tint"
        >
          سجّل الدخول وقدّم عرضك
        </Link>
        <AppStoreBadges tone="light" className="mt-6" />
      </>
    );
  }

  return (
    <div className="mt-5">
      <Live {...props} />
    </div>
  );
}
