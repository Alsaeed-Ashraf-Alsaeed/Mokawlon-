// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `InviteToBidApi` — «ادعُ للتقديم على مشروع», the app's
 * invite-to-bid action (webapp/spec/contractors.md, Journey 10), on a build for
 * the new backend (W-8l). The API's sign-in mark (`mk_in`) is the gate, listened
 * to as every gate that draws by it is.
 *
 * A signed-out visitor, and a Firebase build, render nothing: the site never had
 * this action on Firebase, and a new Firestore writer is not added now. The half
 * that lists the customer's projects is loaded only for a signed-in visitor.
 */
import { useSyncExternalStore } from "react";
import dynamic from "next/dynamic";

import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";

const Api = dynamic(
  () => import("./InviteToBidApi").then((m) => m.InviteToBidApi),
  { ssr: false },
);

export function InviteToBid({ contractorId, contractorName, className }: {
  contractorId: string;
  contractorName: string;
  className?: string;
}) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (builtSignIn !== "api" || !marked) return null;
  return <Api contractorId={contractorId} contractorName={contractorName} className={className} />;
}
