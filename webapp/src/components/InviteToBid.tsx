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
 * this action on Firebase, and a new Firestore writer is not added now. Nor does a
 * signed-in CONTRACTOR (PARITY-INVITE): the app offers it to customers only
 * (`canAssess`), so the visitor's own account is asked first — the same `/me` read
 * HiddenFromOwner asks on this page, shared while in flight, and asked again when
 * the tab comes back into view — and the button is drawn on a customer's answer
 * alone, hidden until it. The half that lists the customer's projects is loaded
 * only then.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";

import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { isCustomersAnswer } from "@/lib/models/inviteToBid";
import { askAndReadOnReturn } from "./HiddenFromOwner";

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
  return (
    <ForCustomers contractorId={contractorId}>
      <Api contractorId={contractorId} contractorName={contractorName} className={className} />
    </ForCustomers>
  );
}

function ForCustomers({ contractorId, children }: { contractorId: string; children: React.ReactNode }) {
  const [customer, setCustomer] = useState(false);
  useEffect(() => askAndReadOnReturn({ accountId: contractorId }, isCustomersAnswer, setCustomer), [contractorId]);
  return customer ? <>{children}</> : null;
}
