// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE CONTRACT LINE (the owner, 13 Nov 2026, first-hand: «add to the top of the chats that this is your contract with the user»,
 * «that chatting with the user is the contract», then «not in the chat . if should be in the main chats cards in the top it has
 * to be this is the contract»), SAID ONCE, IN A DIALOG (the owner, 16 Nov 2026, first-hand: «in the chats the your chat is the
 * contrat display it onece when the user opnes the chats for the first time in alert dialog and with a chek box don;t show
 * again»; the app's 440069ff, mobile-app/lib/ui/widgets/chat/chats_contract.dart). The card that stood above the conversations
 * is gone: this dialog replaces it, word for word the app's.
 *
 * It opens over the chats page (every tab, never inside a room), at most once in a run for an account, and never again in this
 * browser for that account once its box is ticked, however it closes (its button, a tap beside it, Escape). A run of the app is
 * this tab's session here: the tab's own store remembers having shown it, so a reload does not show it twice and a new visit
 * does (the app's in-memory `_shownThisRun`); the box is kept in the browser's store for each account (the app's
 * SharedPreferences). A store that cannot be read owes it, and the page's memory still keeps it to once. Opened only while the
 * tab is shown: a page opened behind another tab asks when it comes into view.
 *
 * Read cost: none here (the words are fixed, the choice is kept in the browser); the page names the account in its own
 * transaction.
 */
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { MilestoneDialog, useDialogId } from "@/components/milestones/MilestoneDialog";
import { EASE, MEDIUM, SLOW, seconds } from "@/lib/motion";

/** The owner's words (chatsContractText). */
export const CHATS_CONTRACT_TEXT = "محادثتك مع المستخدم هي العقد بينكما";
/** The box that keeps the dialog away for good (kChatsContractNever). */
export const CHATS_CONTRACT_NEVER = "لا تظهر مرة أخرى";
/** The dialog's one button (kChatsContractOk). */
export const CHATS_CONTRACT_OK = "فهمت";

/** What of a browser store this reads and writes. */
export type ContractStore = Pick<Storage, "getItem" | "setItem">;

/** The box, kept for each account (the app's `chatsContractOff|<account>`). */
export const contractNeverKey = (account: string): string => `chatsContractOff|${account}`;
/** The run's memory of having shown it, for each account. */
export const contractShownKey = (account: string): string => `chatsContractShown|${account}`;

/** This page's own memory of the run, beside the tab's store: what keeps the dialog to once when that store cannot be written. */
const shownHere = new Set<string>();

/** A store, or null when the browser refuses it (a private window, storage blocked). */
function storeOf(get: () => ContractStore): ContractStore | null {
  try {
    return get();
  } catch {
    return null;
  }
}

/**
 * Whether `account` is owed the dialog now (ChatsContractPrefs.owed): never for no account; not once it was shown this run; not
 * once its box is ticked in this browser. A store that cannot be read owes it.
 */
export function contractOwed(
  account: string, device: () => ContractStore, run: () => ContractStore, memory: Set<string> = shownHere,
): boolean {
  if (account === "" || memory.has(account)) return false;
  try {
    if (run().getItem(contractShownKey(account)) === "1") return false;
  } catch {
    // The run's store cannot be read: the page's memory above is the run.
  }
  try {
    return device().getItem(contractNeverKey(account)) !== "1";
  } catch {
    return true;
  }
}

/** Taken as the dialog opens (ChatsContractPrefs.claim): false when it was already shown this run. */
export function claimContract(account: string, run: () => ContractStore, memory: Set<string> = shownHere): boolean {
  if (memory.has(account)) return false;
  memory.add(account);
  const store = storeOf(run);
  try {
    if (store?.getItem(contractShownKey(account)) === "1") return false;
    store?.setItem(contractShownKey(account), "1");
  } catch {
    // Remembered in this page only.
  }
  return true;
}

/** The box ticked (ChatsContractPrefs.neverAgain): never again in this browser for `account`. A store that cannot be written
 *  forgets the tick, and the dialog is owed again at the next run, as if the box had been left alone. */
export function contractNeverAgain(account: string, device: () => ContractStore): void {
  try {
    device().setItem(contractNeverKey(account), "1");
  } catch {
    // Not kept.
  }
}

const device = (): ContractStore => window.localStorage;
const run = (): ContractStore => window.sessionStorage;

/** The dialog over the chats page, for the signed-in `account` (its id, as the page's transaction names it). */
export function ChatsContractDialog({ account }: { account: string }) {
  const [open, setOpen] = useState(false);
  const [never, setNever] = useState(false);
  const titleId = useDialogId();
  const reduced = useReducedMotion() ?? false;

  useEffect(() => {
    // After the page's first paint, and again when the tab comes into view, while it is owed: the app asks after its first
    // frame and again whenever the page is shown, only while nothing covers it.
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      if (!contractOwed(account, device, run) || !claimContract(account, run)) return;
      setOpen(true);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, [account]);

  // However it closes, the box is read as it was left.
  const close = () => {
    setOpen(false);
    if (never) contractNeverAgain(account, device);
  };

  return (
    <MilestoneDialog open={open} onClose={close} labelledBy={titleId} size="sm">
      <div className="flex flex-col items-center px-6 pb-6 pt-7 text-center">
        {/* A signed paper: the conversation is the agreement (Icons.history_edu_outlined). Its strokes draw in once. */}
        <span className="grid size-16 place-items-center rounded-full bg-tint/50 text-accent">
          <svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
            strokeLinecap="round" strokeLinejoin="round">
            {["M6 3h9l4 4v8", "M6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7", "M8.5 9h6M8.5 12.5h4", "M15.5 21l4.5-4.5 1.5 1.5-4.5 4.5H15.5z"].map((d, i) => (
              <motion.path
                key={d}
                d={d}
                initial={reduced ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: seconds(SLOW), delay: seconds(MEDIUM) * 0.4 * i, ease: EASE.enter }}
              />
            ))}
          </svg>
        </span>
        <h2 id={titleId} className="mt-4 text-[17px] font-bold leading-[1.55] text-ink">{CHATS_CONTRACT_TEXT}</h2>
        {/* The box and its words, one control: a tap on either ticks it, and a screen reader says them together. */}
        <label className="group mt-5 flex min-h-11 w-full cursor-pointer select-none items-center gap-3 rounded-xl px-3 py-2.5 text-start transition-colors duration-fast hover:bg-black/[0.035]">
          <input
            type="checkbox"
            checked={never}
            onChange={(e) => setNever(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={`grid size-[22px] shrink-0 place-items-center rounded-md border-2 transition-[background-color,border-color] duration-fast peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
              never ? "border-accent bg-accent text-white" : "border-black/25 bg-white group-hover:border-accent/60"
            }`}
          >
            <motion.svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2"
              strokeLinecap="round" strokeLinejoin="round"
              initial={false}
              animate={never ? { scale: 1, opacity: 1 } : { scale: reduced ? 1 : 0.4, opacity: 0 }}
              transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 26 }}>
              <path d="M5 12.5l4.2 4.2L19 7" />
            </motion.svg>
          </span>
          <span className="text-[14px] text-ink-muted">{CHATS_CONTRACT_NEVER}</span>
        </label>
        <button type="button" onClick={close} className="btn btn-primary mt-5 min-h-11 w-full py-3 text-[15px] transition-transform duration-fast active:scale-[0.98]">
          {CHATS_CONTRACT_OK}
        </button>
      </div>
    </MilestoneDialog>
  );
}
