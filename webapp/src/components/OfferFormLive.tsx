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
 * Read cost: one D12 when the page opens, and one more each time the tab comes back into view; the write is D13 and its
 * read-back, on the press.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { loadQuoteEngine } from "@/components/offers/quoteChoice";
import type { QuoteProject } from "@/components/offers/quoteEngine";
import { QuoteSheet, type QuoteSent } from "@/components/quote/QuoteSheet";
import { QuoteIcon } from "@/components/quote/quoteIcons";
import { BAR, myOfferHref, quoteStanding, type QuoteTone, type WithLostToHire } from "@/components/quote/myQuoteStanding";
import { SHEET_PROBLEM, fieldsFor, type QuoteFields } from "@/components/quote/quoteSheetModel";
import { ReadsAgainOnReturn } from "@/components/quote/ReadsAgainOnReturn";
import { SentNote } from "@/components/quote/SentNote";
import type { QuoteDraft } from "@/lib/api/quotes";
import { formatRiyals } from "@/lib/models/priceTalk";
import { readBidDefaults } from "@/lib/prefs";

/** Each standing's colour on the dark band the bar sits on: the app's five, lifted to read on deep green. */
const TONE: Record<QuoteTone, string> = {
  accepted: "text-emerald-300",
  withdrawn: "text-slate-300",
  notPicked: "text-zinc-300",
  refused: "text-red-300",
  waiting: "text-amber-300",
};

export function OfferFormLive({
  customerPhone,
  serviceDate,
  customerName,
  projectSummary,
  projectLocation,
}: {
  /** The customer's number on Firebase; "" on the new backend. */
  customerPhone: string;
  /** The project's date on Firebase, its id on the new backend. */
  serviceDate: string;
  customerName: string;
  projectSummary: string;
  projectLocation: string;
}) {
  const router = useRouter();
  // Who is signed in, as the build's engine says once it has looked: undefined until then, null for nobody; the number
  // on Firebase, "" on the new backend (it knows the caller).
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [existing, setExisting] = useState<WithLostToHire | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  const [initial, setInitial] = useState<QuoteFields | null>(null);
  const [told, setTold] = useState(false);
  const project: QuoteProject = { customerPhone, id: serviceDate, customerName, projectSummary, projectLocation };

  /** The contractor's quote on this project, quietly: the bar's state is replaced, nothing else. */
  async function read(first: boolean) {
    try {
      const opened = await (await loadQuoteEngine()).open({
        customerPhone, id: serviceDate, customerName: "", projectSummary: "", projectLocation: "",
      });
      if (first) setMe(opened ? opened.me : null);
      if (opened) setExisting(opened.existing);
    } catch {
      // A refused or failed read leaves the bar as it was; the first one offers the form, which still works.
      if (first) setMe((m) => (m === undefined ? null : m));
    } finally {
      if (first) setReady(true);
    }
  }

  // One read, and only for a signed-in visitor (the gate in front, OfferForm, draws the sign-in for anybody else).
  useEffect(() => {
    void read(true);
  }, [customerPhone, serviceDate]);

  // Nobody signed in, once the engine has looked: the gate in front drew the sign-in link for them.
  if (me === null) return null;

  // A customer does not bid on their own project. Firebase's number says so; on the new backend no number is in hand —
  // as in the app's API build — and D13 refuses it by name («لا يمكنك تقديم عرض على مشروعك»).
  if (me && me === customerPhone) return null;

  if (!ready) {
    // Shaped like the bar that replaces it, so the panel does not change height when the quote lands.
    return (
      <div aria-busy="true" className="flex items-center gap-3 rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/10">
        <span className="flex-1 space-y-2">
          <span className="block h-3 w-28 animate-pulse rounded-full bg-white/15" />
          <span className="block h-4 w-20 animate-pulse rounded-full bg-white/10" />
        </span>
        <span className="h-12 w-36 animate-pulse rounded-full bg-white/15" />
      </div>
    );
  }

  function apply() {
    // A new offer opens on the contractor's standing answers (the device's «عرضي الافتراضي»).
    setInitial(fieldsFor(null, readBidDefaults()));
    setOpening((n) => n + 1);
    setTold(false);
    setOpen(true);
  }

  async function send(draft: QuoteDraft): Promise<QuoteSent> {
    if (typeof me !== "string") return { ok: false, message: SHEET_PROBLEM.failed };
    try {
      const filed = await (await loadQuoteEngine()).file(project, me, draft, existing);
      if (!filed.ok) return { ok: false, message: filed.message };
      setExisting(filed.quote);
      return { ok: true };
    } catch {
      return { ok: false, message: SHEET_PROBLEM.failed };
    }
  }

  const standing = existing ? quoteStanding(existing) : null;

  return (
    <div>
      <ReadsAgainOnReturn onReturn={() => void read(false)} />
      <motion.div
        layout
        className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/10 backdrop-blur-md"
      >
        {existing && standing ? (
          <>
            {/* A quote filed: how it stands, its price, and the door to its own page. */}
            <div className="min-w-0 flex-1">
              <p data-standing={standing.tone} className={`flex items-center gap-1.5 text-[13px] font-bold ${TONE[standing.tone]}`}>
                <QuoteIcon name={standing.icon} className="h-4 w-4 shrink-0" />
                <span className="truncate">{standing.label}</span>
              </p>
              {existing.price > 0 && (
                <p className="mt-0.5 text-lg font-extrabold tabular-nums text-white">{formatRiyals(existing.price)}</p>
              )}
            </div>
            <Link
              href={myOfferHref(serviceDate)}
              className="btn bg-white px-5 text-[15px] font-bold text-accent-strong shadow-[0_8px_22px_rgba(0,0,0,0.18)] hover:-translate-y-px hover:bg-tint"
            >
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
            className="btn w-full bg-white px-6 text-[15px] font-bold text-accent-strong shadow-[0_8px_22px_rgba(0,0,0,0.18)] hover:bg-tint"
          >
            <QuoteIcon name="send" className="h-[17px] w-[17px] -scale-x-100" strokeWidth={2} />
            {BAR.apply}
          </motion.button>
        )}
      </motion.div>
      {told && !open && <SentNote onDone={() => setTold(false)} className="mt-3" />}
      <QuoteSheet
        open={open}
        opening={opening}
        editing={false}
        mine={null}
        initial={initial}
        send={send}
        onSent={() => {
          setTold(true);
          router.refresh();
        }}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
