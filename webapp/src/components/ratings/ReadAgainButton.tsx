// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/Busy";

/**
 * «إعادة المحاولة» under a part of a server page that could not be read (a profile's list whose first page did not come, the
 * app's _Line with its retry): the page is read again, quietly (`router.refresh()`), and the button turns into a spinner until
 * the answer lands. What the page shows stays until then.
 */
export function ReadAgainButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      data-read-again
      aria-busy={pending}
      disabled={pending}
      onClick={() => start(() => router.refresh())}
      className="btn btn-outline min-w-32 transition-transform duration-fast active:scale-95"
    >
      {pending ? <Spinner className="size-4" /> : label}
    </button>
  );
}
