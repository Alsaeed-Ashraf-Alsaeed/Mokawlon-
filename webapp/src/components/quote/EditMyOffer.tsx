// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The primary button of «عرضي على هذا المشروع»'s bar (`/me/offers/<requestId>`): «تعديل عرضك» over a quote already
 * filed, «تقديم عرض سعر» before one (my_quote_page.dart's `_editBar`, its words and icons). It opens the quote sheet on
 * the contractor's quote as it stands now — read once, when pressed (D12, as the project page's form reads it), so the
 * sheet never opens on a quote older than the server's — files it (D13), shows the button's morph, and reads the page
 * again (router.refresh()) the moment the write went.
 *
 * The page mounts it only while the quote may still be edited (not hired, not passed over for another, the project still
 * taking offers): the app's `apply`, null otherwise. A filed quote the read could not bring back opens no empty form —
 * an empty form sent would overwrite the offer — but the failure and «إعادة المحاولة». A quote that read as standing when the
 * page was drawn and is closed by now (refused, withdrawn, passed over, hired) opens no sheet either: the press says why, in the
 * app's sentence for that refusal, and reads the page again (the site has no push to do it, as the app's page has).
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { requireNafath } from "@/components/me/nafath/requireNafath";
import { sayAlert } from "@/components/properties/sayToast";
import { loadQuoteEngine } from "@/components/offers/quoteChoice";
import type { QuoteProject } from "@/components/offers/quoteEngine";
import type { QuoteDraft } from "@/lib/api/quotes";
import { awaitingRoundFrom, type Application } from "@/lib/models/application";
import { riyadhToday } from "@/lib/models/quoteTerms";
import { readBidDefaults } from "@/lib/prefs";
import { QuoteSheet, type QuoteSent, type SheetContext } from "./QuoteSheet";
import { QuoteIcon } from "./quoteIcons";
import { BAR, closedQuoteReason } from "./myQuoteStanding";
import {
  SHEET,
  forgetQuoteDraft,
  initialValues,
  lockLineOf,
  quoteDraftBase,
  readQuoteDraft,
  wasDaysOf,
  writeQuoteDraft,
  type QuoteSheetValues,
} from "./quoteSheetModel";
import { SentNote } from "./SentNote";

export function EditMyOffer({ requestId, filed, budgetMin = 0, budgetMax = 0, startWindow = null, draftAccount = "" }: {
  requestId: string;
  filed: boolean;
  /** The customer's budget and «موعد البدء», as the page shows them, for the sheet (4c4af9409). */
  budgetMin?: number | null;
  budgetMax?: number | null;
  startWindow?: string | null;
  /** Whose draft the sheet keeps in this browser; '' keeps none. */
  draftAccount?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  const [mine, setMine] = useState<Application | null>(null);
  const [initial, setInitial] = useState<QuoteSheetValues | null>(null);
  const [context, setContext] = useState<SheetContext>({ today: riyadhToday(), lockLine: null, wasDays: 0 });
  const [failed, setFailed] = useState(false);
  const [told, setTold] = useState(false);
  // On the new backend the project is addressed by its id and the API knows the contractor from the session.
  const project: QuoteProject = { customerPhone: "", id: requestId, customerName: "", projectSummary: "", projectLocation: "" };

  /** The quote as it stands now, and the sheet's fields from it (a new quote's from the standing answers). */
  async function read() {
    setFailed(false);
    setInitial(null);
    try {
      const opened = await (await loadQuoteEngine()).open(project);
      // Nobody signed in, or a filed quote that did not come back: no form that could overwrite it.
      if (!opened || (filed && !opened.existing)) {
        setFailed(true);
        return;
      }
      const mine = opened.existing;
      // A quote the server has closed since this page was drawn (the customer refused it, its contractor withdrew it, another was
      // hired over it, or it was hired itself): no sheet is built on it. The sheet that opened to read it closes, the app's
      // refusal for that state is said, and the page is read again, so the bar loses its door and the lock line stands where it
      // was (the app's page after a read: `apply` is null while `myQuoteLockLine` says one). The words load on this one path only,
      // from the engine's own chunk (it is loaded already).
      const closed = closedQuoteReason(mine);
      if (closed !== null) {
        const { apiMessage } = await import("@/lib/api/messages");
        setOpen(false);
        sayAlert(apiMessage(closed));
        router.refresh();
        return;
      }
      const base = quoteDraftBase(mine);
      setMine(mine);
      setContext({
        today: riyadhToday(),
        // A price round that waits for an answer holds the price and every amount (0501's round_open).
        lockLine: lockLineOf(mine, mine ? awaitingRoundFrom(mine) : null),
        wasDays: wasDaysOf(mine),
        budget: { budgetMin: budgetMin ?? 0, budgetMax: budgetMax ?? 0 },
        startWindow,
        // The draft kept for this project, when the offer has not changed since it began.
        draft: readQuoteDraft(draftAccount, requestId, base),
        onDraft: (v) => (v ? writeQuoteDraft(draftAccount, requestId, base, v) : forgetQuoteDraft(draftAccount, requestId)),
      });
      setInitial(initialValues(mine, readBidDefaults().message));
    } catch {
      setFailed(true);
    }
  }

  async function press() {
    // A quote filed again contacts the customer: Nafath first (requireNafath; 0498), before the sheet.
    if (!(await requireNafath())) return;
    setOpening((n) => n + 1);
    setTold(false);
    setOpen(true);
    void read();
  }

  async function send(draft: QuoteDraft): Promise<QuoteSent> {
    try {
      const out = await (await loadQuoteEngine()).file(project, "", draft, mine);
      if (!out.ok) return { ok: false, message: out.message };
      setMine(out.quote);
      forgetQuoteDraft(draftAccount, requestId);
      return { ok: true };
    } catch {
      return { ok: false, message: SHEET.failed };
    }
  }

  return (
    <>
      <motion.button
        type="button"
        onClick={press}
        whileHover={{ y: -1.5 }}
        whileTap={{ scale: 0.97 }}
        className="btn btn-primary w-full gap-2 whitespace-nowrap px-5 text-[15px] font-bold"
      >
        <QuoteIcon name={filed ? "edit" : "send"} className={`h-[17px] w-[17px] ${filed ? "" : "-scale-x-100"}`} strokeWidth={2} />
        {filed ? BAR.edit : BAR.apply}
      </motion.button>
      {told && !open && <SentNote onDone={() => setTold(false)} className="mt-2" />}
      <QuoteSheet
        open={open}
        opening={opening}
        editing={filed}
        mine={mine}
        initial={initial}
        context={context}
        loadFailed={failed}
        onRetry={() => void read()}
        send={send}
        onSent={() => {
          setTold(true);
          router.refresh();
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
