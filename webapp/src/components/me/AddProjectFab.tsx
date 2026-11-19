// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { motion, useReducedMotion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { ADD_PROJECT } from "@/lib/models/myProject";
import { EASE, SLOW, seconds } from "@/lib/motion";

/**
 * «أضف مشروع», floating over «مشاريعي» (28a31f79; the owner, 16 Nov 2026: «in my projects … add a button to add a
 * project instead of the one that we will delete it»): the app's FloatingActionButton.extended, as a website's — it
 * springs in from below once the page is drawn, lifts under the pointer and presses in. The same form as «أطلب تنفيذ
 * خدمة أو مشروع» (/me/requests/new). Transform and opacity only; a reduced-motion visitor gets it in place.
 */
export function AddProjectFab() {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 28, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: seconds(SLOW), ease: EASE.pop, delay: reduced ? 0 : 0.18 }}
      className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] end-5 z-40 sm:bottom-8 sm:end-8"
    >
      <motion.span className="block" whileHover={reduced ? undefined : { y: -2 }} whileTap={reduced ? undefined : { scale: 0.95 }}>
        <Link
          href="/me/requests/new"
          data-fab="myProjectsAdd"
          className="flex items-center gap-2 rounded-full bg-linear-to-br from-brand-splash to-accent-strong py-3.5 ps-4 pe-5 text-[14px] font-bold text-white shadow-[0_14px_30px_-12px_rgba(16,40,27,0.75)] ring-1 ring-white/10 transition-shadow duration-medium hover:shadow-[0_18px_36px_-12px_rgba(16,40,27,0.85)]"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
          {ADD_PROJECT}
        </Link>
      </motion.span>
    </motion.div>
  );
}
