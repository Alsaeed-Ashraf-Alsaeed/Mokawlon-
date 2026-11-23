// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A contractor's door to their quote on a project's public page — the project page's quote bar (243870b0; the owner,
 * 16 Nov 2026: «remove this cards and instead [of] the button edit your offer you add display your offer that opened the
 * contractor offer and the edit button is there»).
 *
 * The contractor's own quote LEFT this page for «عرضي على هذا المشروع» (`/me/offers/<project id>`): no quote card here,
 * no price talk, no site visit, no withdrawal. With a quote filed the bar says how it stands — «عرضك قيد المراجعة» /
 * «تم قبول عرضك» / «لم يتم قبول عرضك» / «لم يتم اختيار عرضك» / «سحبت هذا العرض», and the price — with «تفاصيل عرضك»,
 * which opens that page. Before a quote it is «تقديم عرض سعر», which opens the quote sheet (QuoteSheet: the app's
 * QuoteFormSheet); the write files it, the ✓ says so, and the bar turns into the quote's standing.
 *
 * ## One offer per contractor, by construction
 *
 * The API files a contractor's quote under their account, so a second press re-files the one there. That is why this
 * reads the quote first: a contractor who has already bid sees what stands, never an empty form that would silently
 * overwrite it.
 *
 * ## The build's engine
 *
 * The read and the write are the build's (offers/quoteChoice.ts, W-2s): Firebase's offer document, or the new backend's
 * D12/D13 — by import() alone, so a build for the new backend downloads no Firestore with the bar. On the new backend
 * the project is addressed by its id (`serviceDate` carries it) and the API knows the contractor from the session.
 *
 * ## Inside the project page's bar
 *
 * It sits in the page's glass bar (components/project/ContractorBar.tsx), which writes the budget, or the lock line, beside
 * it. What its read found it tells the bar (`tellStanding`), so the bar knows whether a quote is filed without reading it
 * again, and never draws the quote's standing itself. On a project that no longer takes offers (`takesOffers` false) it
 * still reads: a quote filed is said whatever the project's state, and its page is where it is edited while it stands (one the
 * customer refused, its contractor withdrew or another hire turned out is closed for good, and is neither edited nor offered
 * again); with none it draws nothing, and the bar says the project is closed.
 *
 * Read cost: one D12 when the page opens, and one more each time the tab comes back into view; the write is D13 and its
 * read-back, on the press, and the press is also where the account the draft is kept under is read (`draftAccountOf`: one GET /me
 * on the new backend, at EVERY press and never on a look at the page).
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { loadQuoteEngine } from "@/components/offers/quoteChoice";
import type { QuoteProject } from "@/components/offers/quoteEngine";
import { QuoteSheet, SHEET_LOAD_FAILED, SHEET_RETRY, type QuoteSent, type SheetContext } from "@/components/quote/QuoteSheet";
import { QuoteIcon } from "@/components/quote/quoteIcons";
import { BAR, myOfferHref, quoteStanding, type QuoteTone, type WithLostToHire } from "@/components/quote/myQuoteStanding";
import { SHEET, forgetQuoteDraft, initialValues, readQuoteDraft, writeQuoteDraft, type QuoteSheetValues } from "@/components/quote/quoteSheetModel";
import { riyadhToday } from "@/lib/models/quoteTerms";
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { SentNote } from "@/components/quote/SentNote";
import type { QuoteDraft } from "@/lib/api/quotes";
import { formatRiyals } from "@/lib/models/priceTalk";
import { readBidDefaults } from "@/lib/prefs";
import { askIfMine } from "@/lib/api/ownAdvert";
import { signedInAccountId } from "@/lib/models/ownAdvert";
import { Skeleton } from "@/components/ui/Skeleton";
import { standingKey, tellStanding } from "@/components/project/barStanding";
import { requireNafath } from "@/components/me/nafath/requireNafath";

/**
 * Whose drafts this browser keeps for the sheet: the number the engine says on Firebase, else the account the API's own read
 * names (B1, shared with the page's other asks while one is in flight) — the page is one cached render for everybody, so it
 * cannot hand the form an account. Asked at the press on «تقديم عرض سعر», every press, and never kept for the next: the
 * browser can be another account's by then (a sign-in in a second tab), and a draft is the account's whose it was when the
 * sheet opened. '' when nobody can be named: no draft is kept then.
 */
async function draftAccountOf(me: string | null | undefined): Promise<string> {
  if (typeof me === "string" && me !== "") return me;
  return signedInAccountId(await askIfMine({ accountId: "" }));
}

/** Each standing's colour (the app's `myQuoteStatus`): green, grey, a quieter grey, red, amber. */
const TONE: Record<QuoteTone, string> = {
  accepted: "text-emerald-700",
  withdrawn: "text-slate-500",
  notPicked: "text-zinc-500",
  refused: "text-red-700",
  waiting: "text-amber-700",
};

export function OfferFormLive({
  customerPhone,
  serviceDate,
  customerName,
  projectSummary,
  projectLocation,
  takesOffers = true,
  budgetMin = 0,
  budgetMax = 0,
  startWindow = null,
}: {
  /** The customer's number on Firebase; "" on the new backend. */
  customerPhone: string;
  /** The project's date on Firebase, its id on the new backend. */
  serviceDate: string;
  customerName: string;
  projectSummary: string;
  projectLocation: string;
  /** The project still takes offers: «تقديم عرض سعر» may open the sheet. */
  takesOffers?: boolean;
  /** The customer's budget (0 for a bound not stated) and «موعد البدء» (null for none), as the page shows them: beside the
   *  sheet's total and over its period (4c4af9409). Nothing new is disclosed: the page shows both. */
  budgetMin?: number | null;
  budgetMax?: number | null;
  startWindow?: string | null;
}) {
  const router = useRouter();
  // Who is signed in, as the build's engine says once it has looked: undefined until then, null for nobody; the number
  // on Firebase, "" on the new backend (it knows the caller).
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [existing, setExisting] = useState<WithLostToHire | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  const [initial, setInitial] = useState<QuoteSheetValues | null>(null);
  const [context, setContext] = useState<SheetContext>({ today: riyadhToday(), lockLine: null, wasDays: 0 });
  const [told, setTold] = useState(false);
  const [failed, setFailed] = useState(false);
  // Whose draft the sheet keeps (`quoteDraft|<account>|<project>`): the account of the LAST press, read at that press
  // (draftAccountOf), for the sheet that press opened.
  const [account, setAccount] = useState("");
  const project: QuoteProject = { customerPhone, id: serviceDate, customerName, projectSummary, projectLocation };
  const key = standingKey({ customerPhone, serviceDate });

  /** The contractor's quote on this project, quietly: the bar's state is replaced, nothing else. */
  async function read(first: boolean) {
    try {
      const opened = await (await loadQuoteEngine()).open({
        customerPhone, id: serviceDate, customerName: "", projectSummary: "", projectLocation: "",
      });
      if (first) setMe(opened ? opened.me : null);
      if (opened) setExisting(opened.existing);
      setFailed(false);
      tellStanding(key, opened?.existing ? "mine" : "none");
    } catch {
      // A read that failed, the first or one after it: not «no quote» — the app's section says it failed and offers
      // «إعادة المحاولة», and draws no door until a read comes back.
      setFailed(true);
      tellStanding(key, "failed");
    } finally {
      if (first) setReady(true);
    }
  }

  // One read, and only for a signed-in visitor (the gate in front, OfferForm, draws the sign-in for anybody else). Gone —
  // signed out in place — it leaves the bar holding no quote of anybody's.
  useEffect(() => {
    void read(true);
    return () => tellStanding(key, "none");
  }, [customerPhone, serviceDate]);

  // Nobody signed in, once the engine has looked: the gate in front drew the sign-in link for them.
  if (me === null) return null;

  // A customer does not bid on their own project. Firebase's number says so; on the new backend no number is in hand —
  // as in the app's API build — and D13 refuses it by name («لا يمكنك تقديم عرض على مشروعك»).
  if (me && me === customerPhone) return null;

  if (!ready) {
    // Shaped like the door that replaces it, where it will be: the bar keeps the project's words beside it meanwhile.
    return (
      <div aria-busy="true" className="flex justify-end">
        <Skeleton shape="pill" className="h-12 w-40" />
      </div>
    );
  }

  if (failed) {
    return (
      <div role="alert" className="flex w-full items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5">
        <svg aria-hidden viewBox="0 0 24 24" className="size-[19px] shrink-0 text-red-700" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
          <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 8v5M12 16h.01" />
        </svg>
        <p className="min-w-0 flex-1 text-[13px] text-red-800">{SHEET_LOAD_FAILED}</p>
        <button
          type="button"
          onClick={() => {
            setReady(false);
            void read(true);
          }}
          className="shrink-0 rounded-full px-3 py-1.5 text-xs font-bold text-red-800 transition duration-fast hover:bg-red-100 active:scale-[0.97]"
        >
          {SHEET_RETRY}
        </button>
      </div>
    );
  }

  // None filed, on a project that takes none: nothing to draw; the bar writes the lock line.
  if (!existing && !takesOffers) return null;

  async function apply() {
    // A quote contacts the customer: Nafath first (requireNafath; 0498), before the sheet, so nobody writes a quote to be
    // refused at the end.
    if (!(await requireNafath())) return;
    // A new offer opens on the contractor's standing message and the two first lines' names; on its draft, where one is
    // kept in this browser for this project (begun over no offer: base '').
    // Whose draft it is is read NOW, at every press: the account an earlier press (or the page's first read) saw may not be
    // the one signed in here any more.
    const who = await draftAccountOf(me).catch(() => "");
    setAccount(who);
    setInitial(initialValues(null, readBidDefaults().message));
    setContext({
      today: riyadhToday(),
      lockLine: null,
      wasDays: 0,
      budget: { budgetMin: budgetMin ?? 0, budgetMax: budgetMax ?? 0 },
      startWindow,
      draft: readQuoteDraft(who, serviceDate, ""),
      onDraft: (v) => (v ? writeQuoteDraft(who, serviceDate, "", v) : forgetQuoteDraft(who, serviceDate)),
    });
    setOpening((n) => n + 1);
    setTold(false);
    setOpen(true);
  }

  async function send(draft: QuoteDraft): Promise<QuoteSent> {
    if (typeof me !== "string") return { ok: false, message: SHEET.failed };
    try {
      const filed = await (await loadQuoteEngine()).file(project, me, draft, existing);
      if (!filed.ok) return { ok: false, message: filed.message };
      setExisting(filed.quote);
      tellStanding(key, "mine");
      // Sent: no draft is kept of it.
      forgetQuoteDraft(account, serviceDate);
      return { ok: true };
    } catch {
      return { ok: false, message: SHEET.failed };
    }
  }

  const standing = existing ? quoteStanding(existing) : null;

  return (
    <div className="w-full">
      <ReadsQuoteAgain read={() => void read(false)} />
      <motion.div layout="position" className="flex flex-wrap items-center justify-end gap-3">
        {existing && standing ? (
          <>
            {/* A quote filed: how it stands, its price, and the door to its own page. */}
            <div className="min-w-0 flex-1">
              <p data-standing={standing.tone} className={`flex items-center gap-1.5 text-[13px] font-bold ${TONE[standing.tone]}`}>
                <QuoteIcon name={standing.icon} className="h-4 w-4 shrink-0" />
                <span className="truncate">{standing.label}</span>
              </p>
              {existing.price > 0 && (
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">{formatRiyals(existing.price)}</p>
              )}
            </div>
            <Link href={myOfferHref(serviceDate)} className="btn btn-primary shrink-0 px-5 text-[15px] font-bold">
              <QuoteIcon name="eye" className="h-[17px] w-[17px]" />
              {BAR.details}
            </Link>
          </>
        ) : (
          <motion.button
            type="button"
            onClick={apply}
            whileHover={{ y: -1.5 }}
            whileTap={{ scale: 0.97 }}
            className="btn btn-primary shrink-0 px-6 text-[15px] font-bold"
          >
            <QuoteIcon name="send" className="h-[17px] w-[17px] -scale-x-100" strokeWidth={2} />
            {BAR.apply}
          </motion.button>
        )}
      </motion.div>
      {told && !open && <SentNote onDone={() => setTold(false)} className="mt-3" />}
      {takesOffers && (
        <QuoteSheet
          open={open}
          opening={opening}
          editing={false}
          mine={null}
          initial={initial}
          context={context}
          send={send}
          onSent={() => {
            setTold(true);
            router.refresh();
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/**
 * The quote read again when the page is shown again (D's `useReadsAgainWhenShown`: the tab back in view, the browser's or
 * the router's back and forward, one read per return): a quote withdrawn or edited on «عرضي على هذا المشروع» shows on the
 * bar, as the app's page bumps its section's read (`_sectionReads`). Its own mount, so the form's render stays hook-light.
 */
function ReadsQuoteAgain({ read }: { read: () => void }) {
  useReadsAgainWhenShown(read);
  return null;
}
