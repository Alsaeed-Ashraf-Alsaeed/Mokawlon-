// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";

/**
 * The gate in front of `SavePropertyToggleLive`. Signed-out visitors see
 * nothing either way (the app's device-local guest shortlist has no web
 * equivalent), so for them there is no reason to fetch the Firebase SDK the
 * Live half needs. See `BumpPropertyViews`.
 */
const Live = dynamic(
  () => import("./SavePropertyToggleLive").then((m) => m.SavePropertyToggleLive),
  { ssr: false },
);

export function SavePropertyToggle({ propertyId }: { propertyId: string }) {
  const uid = useUidCookie();
  if (!uid) return null;
  return <Live propertyId={propertyId} />;
}
