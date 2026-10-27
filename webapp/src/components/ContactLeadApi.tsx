// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * `ContactLeadLive`'s twin for a build for the new backend (W-8k): a click on the call or WhatsApp link inside it tells
 * the contractor, once per visit of the page, through the API's C9 — the server writes the notice, with the visitor as
 * its actor and its own copy (W-8i, 0344), so nothing of the visitor is read or sent from here, and there is no
 * Firebase at all. Not awaited and never throws: the link's navigation is not delayed by it, and C9 answers 204
 * whatever happened. Looking at one's own profile tells nobody: the server writes nothing for oneself.
 */
import { useRef, type ReactNode } from "react";

import { contractorContacted } from "@/lib/api/contacts";

/** A contractor's profile, by the API's id (the page's `saveKey`). */
export type ApiLeadTarget = { kind: "contractor"; accountId: string };

export function ContactLeadApi({
  target,
  className,
  children,
}: {
  target: ApiLeadTarget;
  className?: string;
  children: ReactNode;
}) {
  const announced = useRef(false);

  function announce() {
    if (announced.current) return;
    announced.current = true;
    void contractorContacted(target.accountId).catch(() => {});
  }

  return (
    // `onClickCapture`, as `ContactLeadLive` listens: a `tel:` link can take the tab away before a bubbled handler runs.
    <div className={className} onClickCapture={() => announce()}>
      {children}
    </div>
  );
}
