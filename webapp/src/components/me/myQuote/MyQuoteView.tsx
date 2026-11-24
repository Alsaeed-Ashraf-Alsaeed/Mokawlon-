// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «عرضي على هذا المشروع» drawn from its read (myQuotePageOf): the cards in the order the owner picked, each piece that
 * acts mounted where the app draws it, and the bar fixed at the bottom. A server component; the page streams it in
 * behind its skeleton.
 */
import type { CSSProperties } from "react";
import { RateCustomerCard, type EndedStatus } from "@/components/RateCustomerCard";
import { WithdrawMyOffer } from "@/components/me/WithdrawMyOffer";
import { MessageCustomer } from "@/components/me/myOffers/MessageCustomer";
import { EditMyOffer } from "@/components/quote/EditMyOffer";
import { PriceTalkActions } from "@/components/offers/PriceTalkActions";
import { MyQuoteBar } from "./MyQuoteBar";
import { MyQuoteVisit } from "./MyQuoteVisit";
import { ProjectStrip } from "./ProjectStrip";
import { QuoteJourney } from "./QuoteJourney";
import { SiteCard } from "./SiteCard";
import { SectionGlyph } from "./icons";
import type { CardKey, MyQuotePageView } from "./myQuotePage";

/** «فتح المحادثة»: the button's word on this page (applications_section.dart's `hiredChatDoor`). */
export const OPEN_CHAT = "فتح المحادثة";

/** The page's cards in the order `view.cards` gives them, and its bar. */
export function MyQuoteView({ view, now }: { view: MyQuotePageView; now: Date }) {
  const q = view.quote;
  const card = (key: CardKey, i: number) => {
    switch (key) {
      case "project":
        return <ProjectStrip key={key} strip={view.strip} />;
      case "chat":
        // «فتح المحادثة»: the conversation the acceptance opened (J2 by hire), the page's second card.
        return (
          <div
            key={key}
            data-card="chat"
            className="rise-in rounded-panel border border-accent/15 bg-gradient-to-br from-accent-soft to-card p-3 shadow-soft"
            style={{ "--i": i } as CSSProperties}
          >
            <MessageCustomer requestId={view.requestId} projectSummary={view.projectSummary} label={OPEN_CHAT} />
          </div>
        );
      case "journey":
        return q ? (
          <QuoteJourney
            key={key}
            quote={q}
            project={{ applicationsCount: view.applicationsCount, isOpen: view.isOpen }}
            pieces={view.pieces}
            // The contractor's answers to the customer's price, or «سعر جديد» after a refusal, in the step that waits on them
            // (E2-R's PriceTalkActions, which files each round and reads the page again).
            answers={view.pieces.answers ? <PriceTalkActions side="contractor" requestId={view.requestId} offer={q} /> : null}
            visit={view.pieces.visit ? <MyQuoteVisit requestId={view.requestId} offer={q} /> : null}
            outcome={view.commission ? <Commission line={view.commission} /> : null}
            now={now}
          />
        ) : null;
      case "lock":
        return view.lock ? <LockLine key={key} line={view.lock} index={i} /> : null;
      case "rating":
        return (
          // The card asks F5 itself and draws nothing until it answers, or when no rating is owed: no empty gap then.
          <div key={key} data-card="rating" className="rise-in empty:hidden" style={{ "--i": i } as CSSProperties}>
            <RateCustomerCard
              requestId={view.requestId}
              status={view.status as EndedStatus}
              // The box names the customer and the project from what this page already read (D2's poster's first name, the details on one line).
              customerName={view.customerName}
              projectSummary={view.projectSummary}
            />
          </div>
        );
      case "site":
        return view.site ? <SiteCard key={key} site={view.site} index={i} /> : null;
    }
  };
  const bar = view.bar;
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      {view.cards.map(card)}
      {bar && (
        <MyQuoteBar
          apply={bar.apply ? <EditMyOffer requestId={view.requestId} filed={bar.filed} {...view.sheet} /> : null}
          // Withdrawn, the quote is closed for good and the bar has no door left (0510): its «تم سحب عرضك»
          // is a toast, which outlives the bar the page draws again without.
          withdraw={q && bar.withdraw ? <WithdrawMyOffer requestId={view.requestId} status={q.status} open={view.isOpen} look="bar" /> : null}
        />
      )}
    </div>
  );
}

/** Where the quote's edit would be, why there is none (the app's `myQuoteLock`). */
function LockLine({ line, index }: { line: string; index: number }) {
  return (
    <p
      data-card="lock"
      role="note"
      className="rise-in flex items-start gap-2.5 rounded-2xl border border-black/10 bg-black/[0.03] px-4 py-3.5 text-sm leading-relaxed text-ink-muted"
      style={{ "--i": index } as CSSProperties}
    >
      <SectionGlyph icon="lock" className="mt-0.5 size-4 text-ink-faint" />
      <span>{line}</span>
    </p>
  );
}

/** An accepted offer's commission, in its last step (the app's CommissionNote). */
function Commission({ line }: { line: string }) {
  return (
    <p className="flex items-center gap-2.5 rounded-xl bg-tint/50 px-3.5 py-2.5 text-sm text-ink">
      <SectionGlyph icon="receipt" className="size-4 text-accent" />
      <span>{line}</span>
    </p>
  );
}
