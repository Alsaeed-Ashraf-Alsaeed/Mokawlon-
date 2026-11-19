// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * One offer of «عروضي», as the app's _OfferCard draws it (my_offers_page.dart): its chip's word as the pill in the app's
 * colours, the way it opens at the row's end; the project's title, its customer and its city; then the offer as sent
 * (QuoteLine), what the customer did and whose move it is (OfferUpdatesBox), «مراسلة العميل» on work won, and «سحب
 * العرض» while the customer has not decided. No «ملخص عروضك» box and no commission line (87294e15).
 *
 * The WHOLE card opens «عرضي على هذا المشروع» — the title is the link, stretched over the card, so the buttons inside it
 * stay buttons of their own (a button inside a link is not HTML) and a keyboard or a screen reader meets one link per
 * card, named by its project. A tapped card dims under a spinner until the page answers, so nobody taps twice. Its edge
 * says what is next: amber when the move is the contractor's, the accent on work won.
 *
 * A server component: only MessageCustomer and WithdrawMyOffer run in the browser, each handed the project's id and no
 * more.
 */
import { AppLink } from "@/components/nav/AppLink";
import { Spinner } from "@/components/Busy";
import { WithdrawMyOffer } from "@/components/me/WithdrawMyOffer";
import { filterWords, type CardEdge, type PillTone } from "@/lib/models/myOffers";
import type { MyOfferCard } from "@/lib/data/myOffers";
import { MessageCustomer } from "./MessageCustomer";
import { OfferIcon } from "./icons";
import { OfferUpdatesBox } from "./OfferUpdatesBox";
import { QuoteLine } from "./QuoteLine";

/** _statusPill's colours: the accent, amber #B07A05, black54 — each on its own 10%. */
const PILL: Record<PillTone, string> = {
  accent: "bg-accent/10 text-accent",
  amber: "bg-[#B07A05]/10 text-[#B07A05]",
  muted: "bg-black/[0.054] text-ink-muted",
};

/** The card's edge: amber for a move owed, the accent for work won (both the app's thicker 1.4), the hairline else. */
const EDGE: Record<CardEdge, string> = {
  owed: "border-[1.5px] border-[#B07A05]/75 shadow-[0_0_0_4px_rgba(176,122,5,0.09),var(--shadow-soft)] hover:shadow-[0_0_0_4px_rgba(176,122,5,0.13),var(--shadow-lift)]",
  won: "border-[1.5px] border-accent/70 shadow-[0_0_0_4px_rgba(48,101,67,0.08),var(--shadow-soft)] hover:shadow-[0_0_0_4px_rgba(48,101,67,0.12),var(--shadow-lift)]",
  plain: "border border-card-edge shadow-soft hover:shadow-lift",
};

export function OfferCard({ card }: { card: MyOfferCard }) {
  const { quote } = card;
  return (
    <article
      data-offer={card.key}
      data-edge={card.edge}
      className={`group/card relative flex h-full flex-col gap-4 rounded-[var(--radius-card)] bg-card p-5 transition-[transform,translate,box-shadow] duration-(--duration-medium) ease-emphasized hover:-translate-y-1 motion-reduce:hover:translate-y-0 ${EDGE[card.edge]}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span data-pill={card.standing} className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold ${PILL[card.pill]}`}>
          {filterWords(card.standing).label}
        </span>
        {card.href && (
          <span aria-hidden="true" className="grid size-7 place-items-center rounded-full text-ink-faint transition-[transform,translate,color,background-color] duration-(--duration-medium) ease-emphasized group-hover/card:-translate-x-1 group-hover/card:bg-accent-soft group-hover/card:text-accent">
            <OfferIcon name="chevron" className="size-[18px]" strokeWidth={2.2} />
          </span>
        )}
      </div>

      <div className="min-w-0">
        <h2 className="line-clamp-2 text-[15px] font-semibold leading-relaxed text-ink">
          {card.href ? (
            <AppLink
              href={card.href}
              spinner={false}
              className="outline-none after:absolute after:inset-0 after:z-[1] after:rounded-[inherit] after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-accent/40"
            >
              {card.title}
            </AppLink>
          ) : (
            card.title
          )}
        </h2>
        {(card.customerName !== "" || card.location !== "") && (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
            {card.customerName !== "" && (
              <span className="inline-flex items-center gap-1">
                <OfferIcon name="person" className="size-3.5 text-ink-faint" />
                {card.customerName}
              </span>
            )}
            {card.location !== "" && (
              <span className="inline-flex items-center gap-1">
                <OfferIcon name="place" className="size-3.5 text-ink-faint" />
                {card.location}
              </span>
            )}
          </p>
        )}
      </div>

      <div className="h-px bg-divider" />

      <QuoteLine quote={quote} />

      <OfferUpdatesBox offerKey={card.key} updates={card.updates} />

      {(card.messagesCustomer || card.requestId !== null) && (
        <div className="relative z-[2] mt-auto flex flex-col">
          {card.messagesCustomer && card.requestId !== null && (
            <MessageCustomer requestId={card.requestId} projectSummary={card.projectSummary} />
          )}
          {/* «سحب العرض» while the customer has not decided; mounted on every card with an id, so the line saying it was
              withdrawn stays where the button was once the list is read again (WithdrawMyOffer, E2-P's). */}
          {card.requestId !== null && <WithdrawMyOffer requestId={card.requestId} status={quote.status} />}
        </div>
      )}

      {/* Tapped: the card dims under a spinner until the page answers (AppLink paints `data-pending`). */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3] grid place-items-center rounded-[inherit] bg-surface/60 opacity-0 backdrop-blur-[1px] transition-opacity duration-(--duration-fast) group-has-[[data-pending]]/card:opacity-100"
      >
        <Spinner className="size-6 text-accent" />
      </span>
    </article>
  );
}
