// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The step-up form, the build's (W-12a): the API's A7 (ElevateFormApi) or Firebase's `elevateModerator` callable
 * (ElevateForm), each reached by import() alone, so a build for the new backend downloads no Firebase with /admin.
 */
import dynamic from "next/dynamic";
import { builtSignIn } from "@/lib/auth/builtSignIn";

const Api = dynamic(() => import("./ElevateFormApi").then((m) => m.ElevateFormApi), { ssr: false });
const Firebase = dynamic(() => import("./ElevateForm").then((m) => m.ElevateForm), { ssr: false });

export function ElevateByBuild() {
  return builtSignIn === "api" ? <Api /> : <Firebase />;
}
