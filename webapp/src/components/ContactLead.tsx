// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of the lead counter's two halves — the same split as
 * `ReviewReply`: `ContactLeadLive` on a Firebase build, by the uid cookie, and
 * `ContactLeadApi` on a build for the new backend, by the API's sign-in mark.
 *
 * A signed-out visitor (every crawler and most first visits) renders the
 * buttons and nothing else: neither half is loaded, so no Firebase SDK, no
 * request, no cost. There is also nobody to attribute the lead to, which is
 * the honest reason as well as the cheap one.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";

import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { useUidCookie } from "@/lib/auth/uidCookie";

import type { ApiLeadTarget } from "./ContactLeadApi";
import type { ContactLeadTarget } from "./ContactLeadLive";

const Live = dynamic(
  () => import("./ContactLeadLive").then((m) => m.ContactLeadLive),
  { ssr: false },
);
// A build for the new backend (W-8k): the API's sign-in mark (`mk_in`) is the gate, as the save toggle's, and C9 the
// announcement — no Firebase at all.
const Api = dynamic(
  () => import("./ContactLeadApi").then((m) => m.ContactLeadApi),
  { ssr: false },
);

export function ContactLead({
  target,
  className,
  children,
}: {
  target: ContactLeadTarget | ApiLeadTarget;
  className?: string;
  children: React.ReactNode;
}) {
  const uid = useUidCookie();
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (target.kind === "contractor") {
    // Signed out, or a Firebase build handed an API id: the buttons still work, nobody is notified.
    if (builtSignIn !== "api" || !marked) return <div className={className}>{children}</div>;
    return (
      <Api target={target} className={className}>
        {children}
      </Api>
    );
  }
  // Signed out, or looking at your own profile: the buttons still work,
  // nobody is notified.
  if (!uid || uid === target.ownerPhone) {
    return <div className={className}>{children}</div>;
  }
  return (
    <Live viewer={uid} target={target} className={className}>
      {children}
    </Live>
  );
}
