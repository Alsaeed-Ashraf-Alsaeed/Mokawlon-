// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * /me/nafath on the new backend: the account's Nafath, as the app's «حسابي» has it since ff096127 — the card the app's
 * NafathBanner draws (its title, its words, «وثّق هويتك عبر النفاذ»), whose press opens the Nafath sheet straight to
 * the national id (NafathSheet, the two-digit number in تطبيق نفاذ, no page left behind); the sheet opens by itself on
 * arrival, which is why the visitor came. Verified, the page reads the account again, and the card turns into the badge.
 * A Firebase build keeps NafathPanel's redirect to the provider.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { NAFATH_COMING_SOON, nafathCopy, type NafathGate } from "@/lib/nafath";
import { MEDIUM, seconds } from "@/lib/motion";
import { NafathSoonPill } from "@/components/me/NafathNotice";
import { NafathSheet } from "./NafathSheet";

/** The badge's words, as NafathPanel says them. */
export const NAFATH_VERIFIED_WORDS = {
  title: "هويتك موثقة عبر النفاذ الوطني",
  body: "لا نعرض رقم الهوية في أي صفحة، ولا يمكن لأي حساب — بما في ذلك حسابك — قراءته. المحفوظ لدينا هو أن الهيئة أكدت هويتك، لا الرقم نفسه.",
} as const;

/**
 * The card's sections rise in one after another (V's `rise-in`), carrying on from MeShell's header above them, whose stroke,
 * title and lede rise on 0–2: so the page reads in from the top. Each section rises, never the card: the card is the swap's
 * motion element (badge ⇄ card), and a filled CSS animation on it would hold its transform and opacity over motion's. The
 * button rises in a box of its own for the same reason: `.btn` lifts on hover and sinks on a press by its transform.
 */
export const NAFATH_ACCOUNT_RISE_FROM = 3;
const at = (i: number) => ({ "--i": NAFATH_ACCOUNT_RISE_FROM + i }) as React.CSSProperties;

export function NafathAccount({ verified, gate }: { verified: boolean; gate: NafathGate }) {
  const router = useRouter();
  const reduce = useReducedMotion() ?? false;
  const copy = nafathCopy(gate, NAFATH_COMING_SOON);
  // On arrival the sheet is up, as a press of the app's card raises it; closed, the card offers it again. Not while Nafath
  // is not open: the app's card then says «قريبًا» and has no button into a start that cannot run.
  const [open, setOpen] = useState(!verified && !copy.soon);
  const fade = {
    initial: reduce ? false as const : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, y: -6 },
    transition: { duration: reduce ? 0 : seconds(MEDIUM) },
  };

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {verified ? (
          <motion.div key="verified" {...fade} data-nafath="verified" className="card border-accent/30 bg-accent/5 p-5">
            <p className="rise-in flex items-center gap-2 font-semibold text-accent" style={at(0)}>
              <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-accent text-sm text-white">✓</span>
              {NAFATH_VERIFIED_WORDS.title}
            </p>
            <p className="rise-in mt-3 text-sm leading-7 text-ink-muted" style={at(1)}>{NAFATH_VERIFIED_WORDS.body}</p>
          </motion.div>
        ) : (
          <motion.div key="unverified" {...fade} data-nafath="unverified" className="card border-orange-200 bg-orange-50/70 p-5">
            <p className="rise-in flex flex-wrap items-center gap-2 font-semibold text-ink" style={at(0)}>
              <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-orange-100 text-sm text-orange-800">!</span>
              {copy.title}
              {copy.soon && <NafathSoonPill />}
            </p>
            <p className="rise-in mt-2 text-sm leading-7 text-ink-muted" style={at(1)}>{copy.body}</p>
            {!copy.soon && (
              <div className="rise-in mt-5" style={at(2)}>
                <button type="button" onClick={() => setOpen(true)} className="btn btn-primary">
                  {copy.cta}
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <NafathSheet
        // Not tied to the badge: the page reads the account again on verified, and the sheet stays on its «تم» until
        // the visitor closes it, as the app's does.
        open={open}
        onClose={(done) => {
          setOpen(false);
          if (done) router.refresh();
        }}
        onVerified={() => router.refresh()}
      />
    </>
  );
}
