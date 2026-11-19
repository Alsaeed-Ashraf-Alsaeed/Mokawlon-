// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «حذف» on an advert's page, to its owner alone: sponsored_ad_page.dart's `_canDelete`, its publisher, in whatever state
 * the advert is in (waiting, refused, live, paused, past its run). As the app's `_delete`: the question first, in its
 * words and V's Dialog (the app's showConfirmDialog, `askFirst`: «حذف» in red, then «إلغاء»), never the browser's own box. «إلغاء»
 * sends nothing. «حذف» sends the withdrawal «إعلاناتي» sends (MyAdActions' engine, `loadMyAdEngine().remove`: the new
 * backend's DELETE /ads/:id). Done: «تم حذف الإعلان», and the owner is on «إعلاناتي», read afresh, in the withdrawn
 * advert's place in the history. The app pops the page, and the page they were on now shows an advert nobody can open
 * (the site's way back from an owner's page: E1's project page, AdForm). A refusal is the engine's sentence: every code
 * the route answers is in the shared table, so it is the app's writeFailureText. A failure is the app's
 * «تعذر حذف الإعلان». While it is sent the button holds a spinner, and once done its ✓ until the page goes.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { askFirst } from "@/components/askFirst";
import { MorphButton } from "@/components/ui/MorphButton";
import type { MorphState } from "@/components/ui/logic";
import { sayAlert, sayDone } from "@/components/properties/sayToast";
import { loadMyAdEngine } from "@/components/me/myAdChoice";
import { DELETE_FAILED } from "@/components/me/myAdEngine";
import { OWN_AD_DELETE as W } from "@/lib/models/adDetail";

/** Where the owner is once their advert is withdrawn: «إعلاناتي». */
export const AFTER_DELETE = "/me/ads";

export function AdOwnerDelete({ adId, className = "" }: { adId: string; className?: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<MorphState>("idle");
  const close = () => setAsking(false);

  async function remove() {
    setState("busy");
    try {
      const done = await (await loadMyAdEngine()).remove(adId);
      if (!done.ok) {
        setState("idle");
        sayAlert(done.message);
        return;
      }
      setState("done");
      sayDone(W.done);
      router.replace(AFTER_DELETE);
    } catch {
      setState("idle");
      sayAlert(DELETE_FAILED);
    }
  }

  return (
    <div data-owner-delete="" className={`mt-6 ${className}`}>
      <MorphButton
        state={state}
        variant="quiet"
        doneLabel={W.done}
        onClick={() => setAsking(true)}
        className="w-full border-danger/30 text-danger hover:border-danger hover:bg-danger/5"
      >
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
        </svg>
        {W.label}
      </MorphButton>
      {askFirst({ open: asking, words: W, onConfirm: () => void remove(), onClose: close })}
    </div>
  );
}
