// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The gate in front of `ContactLeadLive` — the same split as `ReviewReply`.
 *
 * A signed-out visitor (every crawler and most first visits) renders the
 * buttons and nothing else: no Firebase SDK, no listener, no cost. There is
 * also nobody to attribute the lead to, which is the honest reason as well as
 * the cheap one.
 */
import dynamic from "next/dynamic";

import { useUidCookie } from "@/lib/auth/uidCookie";

import type { ContactLeadTarget } from "./ContactLeadLive";

const Live = dynamic(
  () => import("./ContactLeadLive").then((m) => m.ContactLeadLive),
  { ssr: false },
);

export function ContactLead({
  target,
  className,
  children,
}: {
  target: ContactLeadTarget;
  className?: string;
  children: React.ReactNode;
}) {
  const uid = useUidCookie();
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
