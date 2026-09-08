// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";

/**
 * Share the page, the way the platform shares.
 *
 * `navigator.share` opens the native sheet on the phones most visitors are on;
 * everywhere else the URL goes to the clipboard with a moment of confirmation.
 * The URL is taken from `location.href` at tap time rather than passed in, so
 * the button cannot drift from the page it sits on.
 */
export function ShareButton({ title, className }: { title: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The user closing the native sheet arrives here as an AbortError.
      // Nothing failed; say nothing.
    }
  }

  return (
    <button type="button" onClick={share} className={className}>
      {copied ? "تم نسخ الرابط ✓" : "مشاركة"}
    </button>
  );
}
