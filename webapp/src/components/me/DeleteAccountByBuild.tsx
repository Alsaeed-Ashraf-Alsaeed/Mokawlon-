// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «حذف الحساب», the build's (W-11a): the new backend's two steps
 * (DeleteAccountApi: BG, then B6 with its code) or Firebase's `deleteAccount`
 * callable (DeleteAccount). Each half is reached by import() alone, as the block
 * list's engine is (blockedChoice.ts), so a build for the new backend downloads
 * no Firebase with the settings page, and a Firebase build none of the API's.
 */
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";

const Api = dynamic(() => import("./DeleteAccountApi").then((m) => m.DeleteAccountApi), { ssr: false });
const Firebase = dynamic(() => import("./DeleteAccount").then((m) => m.DeleteAccount), { ssr: false });

export function DeleteAccountByBuild() {
  return builtSignIn === "api" ? <Api /> : <Firebase />;
}
