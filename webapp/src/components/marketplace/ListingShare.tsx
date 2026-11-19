// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";
/**
 * «مشاركة» on a good's page — the app's share in its bar (listing_page.dart, `_share`), sending the same message.
 *
 * Where the browser has a share sheet (the phones most visitors are on) the message goes to it, WhatsApp among its
 * choices; everywhere else the page's address goes to the clipboard and the button answers in place, ✓ «تم نسخ الرابط»,
 * as the site's other share does. Closing the sheet is not a failure and says nothing. The address is read at the
 * press, from the page's own origin and its canonical path, so it cannot drift from the page it sits on.
 */
import { useEffect, useRef, useState } from "react";
import { MorphButton, MORPH_HOLD } from "@/components/ui/MorphButton";
import type { MorphState } from "@/components/ui/logic";
import { listingShareText, type ShareFacts } from "@/lib/models/listingShare";

export function ListingShare({ facts, path, className = "" }: { facts: ShareFacts; path: string; className?: string }) {
  const [state, setState] = useState<MorphState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function share() {
    if (state !== "idle") return;
    const url = `${window.location.origin}${path}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: facts.title, text: listingShareText(facts, url) });
        return;
      }
      setState("busy");
      await navigator.clipboard.writeText(url);
      setState("done");
    } catch {
      // The sheet closed (an AbortError), or the clipboard said no: nothing to say.
      setState("idle");
      return;
    }
    timer.current = setTimeout(() => setState("idle"), MORPH_HOLD);
  }

  return (
    <MorphButton state={state} onClick={share} variant="outline" doneLabel="تم نسخ الرابط" className={className}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
      </svg>
      مشاركة
    </MorphButton>
  );
}
