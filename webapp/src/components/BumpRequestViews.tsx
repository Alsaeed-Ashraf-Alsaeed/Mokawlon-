// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import dynamic from "next/dynamic";
import { useUidCookie } from "@/lib/auth/uidCookie";

/**
 * The gate in front of `BumpRequestViewsLive` — see `BumpPropertyViews` for
 * why the Firebase half is loaded only once a session cookie says there is
 * somebody to count.
 */
const Live = dynamic(
  () => import("./BumpRequestViewsLive").then((m) => m.BumpRequestViewsLive),
  { ssr: false },
);

export function BumpRequestViews(props: { customerPhone: string; date: string }) {
  const uid = useUidCookie();
  if (!uid) return null;
  return <Live {...props} />;
}
