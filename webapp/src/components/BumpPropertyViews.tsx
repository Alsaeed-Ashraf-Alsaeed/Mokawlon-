// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";

/**
 * The gate in front of `BumpPropertyViewsLive`.
 *
 * The counter only moves for a signed-in viewer, and the Live half imports
 * `firebase/firestore` + `firebase/auth` to move it. Importing that statically
 * put the 668 KB Firebase SDK on the critical path of every listing page —
 * the most crawled, most shared pages on the site — for visitors who are
 * signed out and for whom it early-returned anyway. The cookie says whether
 * there is a session worth loading the SDK for; the Live half still confirms
 * it with Firebase Auth before writing.
 */
const Live = dynamic(
  () => import("./BumpPropertyViewsLive").then((m) => m.BumpPropertyViewsLive),
  { ssr: false },
);

export function BumpPropertyViews(props: {
  propertyId: string;
  ownerPhone: string;
}) {
  const uid = useUidCookie();
  if (!uid) return null;
  // The owner's own opens do not count — decided here so the SDK is not even
  // fetched for them.
  if (uid.replace(/\D/g, "") === props.ownerPhone.replace(/\D/g, "")) return null;
  return <Live {...props} />;
}
