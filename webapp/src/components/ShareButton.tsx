// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";

/**
 * Share the page, the way the platform shares.
 *
 * `navigator.share` opens the native sheet on the phones most visitors are on;
 * everywhere else the URL goes to the clipboard with a moment of confirmation.
 * The URL is taken from `location.href` at tap time rather than passed in, so
 * the button cannot drift from the page it sits on. A page that has a message
 * to send with the link passes it as `text`: a contractor's page sends the
 * app's WhatsApp message (each_worker_page.dart's `_shareProfile`), and the
 * sheet carries it with the link to WhatsApp or wherever the visitor picks.
 */
export function ShareButton({ title, text, className }: { title: string; text?: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share(shareData(title, url, text));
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

/** What the native sheet is handed: the title and the link, and the message when the page has one. */
export function shareData(title: string, url: string, text?: string): ShareData {
  return text ? { title, text, url } : { title, url };
}
