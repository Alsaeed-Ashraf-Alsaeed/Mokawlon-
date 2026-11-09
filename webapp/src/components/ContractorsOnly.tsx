// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * What only a contractor is offered on a cached page — the offer panel of a project — taken away from a signed-in
 * customer, as the app shows the bid section to `_isContractor` alone (applications_section.dart: `!isGuestUser &&
 * me != null && !me.wasCustomer`) and to its owner the owner's view instead (`_isOwner`).
 *
 * The page is one cached page for every visitor, so who is looking is asked here, after hydration, the way
 * `InviteToBid` asks it: the visitor's own account (B1, GET /me), once, and again when the tab comes back into view
 * (`askAndReadOnReturn`). A guest is asked nothing and keeps what the page draws for one (the sign-in link). The
 * project's own customer is `HiddenFromOwner`'s (its read is the project's D10, shared with the page's report menu).
 * Until the answer, and on any answer that is not a customer's, the panel stays drawn: a contractor never waits on it,
 * and a customer sees it for one request's time — then D13 would refuse their offer by name in any case.
 *
 * A build for Firebase draws it as before: its form compares the signed-in number with the project's.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { isCustomersAnswer } from "@/lib/models/inviteToBid";
import { HiddenFromOwner, askAndReadOnReturn } from "./HiddenFromOwner";

export function ContractorsOnly({
  active,
  requestId,
  children,
}: {
  /** Whether what it holds is a contractor's at all: the project still takes offers. Else drawn for everybody. */
  active: boolean;
  requestId: string | null;
  children: React.ReactNode;
}) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  if (!active || builtSignIn !== "api" || !marked) return <>{children}</>;
  return (
    <HiddenFromOwner owned={requestId ? { requestId } : null}>
      <NotForCustomers>{children}</NotForCustomers>
    </HiddenFromOwner>
  );
}

function NotForCustomers({ children }: { children: React.ReactNode }) {
  const [customer, setCustomer] = useState(false);
  // `accountId` "" names nobody: the read is the visitor's own account (`ownerReadPath`), and only its role is read.
  useEffect(() => askAndReadOnReturn({ accountId: "" }, isCustomersAnswer, setCustomer), []);
  return customer ? null : <>{children}</>;
}
