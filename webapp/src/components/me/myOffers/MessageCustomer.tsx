// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «مراسلة العميل» on «عروضي»'s cards of work won, «مقبول - جارٍ» and «مقبول - مكتمل» (the owner, 17 Nov 2026, first-hand:
 * «the user offer moves to accepted - going with a button on the card that has message the normal user about the
 * project»), and «فتح المحادثة» on «عرضي على هذا المشروع» once hired (`label`): the project's own conversation, the one
 * the hire opened, found BY THE HIRE (J2 by hire, `openChatByHire`: the server finds the customer and refuses anyone it
 * does not hold hired on the project, in its own sentence), then its room, which names the customer as its thread does.
 * The app's my_offers_page.dart `_messageCustomer` and applications_section.dart `_openCustomerChat`.
 *
 * The button morphs, as the site's send button does: the chat icon gives way to a spinner while J2 is asked and to a ✓
 * while the room opens; refused, it opens back up with the API's sentence under it (the app's toast), and is free again.
 * A tap while it is working asks nothing more. Under reduced motion the states change at once.
 *
 * PROPS CONTRACT: `requestId` — the project's id on the API (a uuid; mount it only where `canOpenByHire` holds);
 * `projectSummary` — the project's line, sent only if J2 creates the conversation (trimmed and cut to 200 by the door);
 * `label` — the button's word, «مراسلة العميل» unless given.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { OfferIcon } from "./icons";
import { requireNafath } from "@/components/me/nafath/requireNafath";
import { OPEN_CHAT_FAILED, openChatByHire, openedByHire } from "./openByHire";

/** The card's word for the button (my_offers_page.dart). */
export const MESSAGE_CUSTOMER = "مراسلة العميل";

/** Where the open stands: not pressed (or refused), J2 asked, the room on its way. */
export type MessagePhase = "idle" | "opening" | "opened";

const POP = { type: "spring", duration: seconds(MEDIUM), bounce: 0.4 } as const;

export function MessageCustomer({
  requestId,
  projectSummary,
  label = MESSAGE_CUSTOMER,
}: {
  requestId: string;
  projectSummary: string;
  label?: string;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<MessagePhase>("idle");
  const [error, setError] = useState<string | null>(null);

  async function open() {
    if (phase !== "idle") return;
    setPhase("opening");
    setError(null);
    // Contact: Nafath first (requireNafath; 0498). Closed unverified, nothing is asked and the button is at rest again.
    if (!(await requireNafath())) return setPhase("idle");
    let out: { go: string } | { say: string };
    try {
      out = openedByHire(await openChatByHire(requestId, projectSummary));
    } catch {
      out = { say: OPEN_CHAT_FAILED };
    }
    if ("go" in out) {
      setPhase("opened");
      router.push(out.go);
      return;
    }
    setError(out.say);
    setPhase("idle");
  }

  const busy = phase !== "idle";
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col">
        <motion.button
          type="button"
          onClick={() => void open()}
          disabled={busy}
          aria-busy={phase === "opening"}
          data-phase={phase}
          whileHover={busy ? undefined : { y: -1.5 }}
          whileTap={busy ? undefined : { scale: 0.97 }}
          transition={{ duration: seconds(FAST), ease: EASE.emphasized }}
          className="relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-[linear-gradient(135deg,var(--color-accent),var(--color-accent-strong))] px-4 text-sm font-bold text-white shadow-[0_1px_2px_rgba(16,40,27,0.16),0_8px_20px_rgba(48,101,67,0.24)] outline-none focus-visible:ring-4 focus-visible:ring-accent/30 disabled:cursor-default"
        >
          <span className="relative flex size-[18px] items-center justify-center">
            <AnimatePresence mode="popLayout" initial={false}>
              {phase === "opened" ? (
                <motion.span key="opened" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={POP} className="flex">
                  <OfferIcon name="check" className="size-[18px]" strokeWidth={2.6} />
                </motion.span>
              ) : phase === "opening" ? (
                <motion.span key="opening" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={POP} className="flex">
                  <svg viewBox="0 0 24 24" className="size-[18px] motion-safe:animate-spin" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity={0.3} strokeWidth={2.6} />
                    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" />
                  </svg>
                </motion.span>
              ) : (
                <motion.span key="idle" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }} transition={POP} className="flex">
                  <OfferIcon name="chat" className="size-[18px]" strokeWidth={2} />
                </motion.span>
              )}
            </AnimatePresence>
          </span>
          <span className="truncate">{label}</span>
        </motion.button>
        <div aria-live="polite">
          <AnimatePresence initial={false}>
            {error && (
              <motion.p
                key={error}
                role="alert"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
                className="pt-2 text-sm text-red-700"
              >
                {error}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
