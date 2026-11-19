// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «تم إرسال عرضك للعميل», once the sheet closed on a completed write (the app's SnackBar after `_openApplySheet`): said
 * only after a write that went — never for a sheet closed unsent — and gone again after four seconds, as a SnackBar goes.
 */
import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { SHEET } from "./quoteSheetModel";
import { QuoteIcon } from "./quoteIcons";

export const SENT_NOTE_MS = 4000;

export function SentNote({ onDone, className = "" }: { onDone: () => void; className?: string }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => done.current(), SENT_NOTE_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <motion.p
      role="status"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
      className={`flex items-center gap-2 rounded-xl bg-[#e6f0e9] px-3.5 py-2.5 text-sm font-bold text-accent ${className}`}
    >
      <QuoteIcon name="checkCircle" className="h-[18px] w-[18px] shrink-0" />
      {SHEET.told}
    </motion.p>
  );
}
