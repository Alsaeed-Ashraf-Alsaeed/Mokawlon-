// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * RETIRED (the owner, 18 Nov 2026; the app's 55877fb5): the app draws its PlanEntryCard nowhere now, the milestones agreed
 * in the project's chat replacing the payment plan, and the site's project page (design F, bc23216b) mounts this door no
 * more. The door, its card, its words, planHrefFor and the plan pages stay as they are, reached from nowhere, as the app
 * keeps plan_entry_card.dart; what follows is how the door behaves wherever a page mounts it.
 *
 * The door into a project's payment schedule from the project's own page, for its two parties: the app's PlanEntryCard
 * (plan_entry_card.dart), drawn on the project once the customer approved a contractor — on the owner's view for the
 * customer, under the hired contractor's own quote for them. A plan notice (a milestone moved, photographs, the
 * acceptance, a rating) opens this page for both parties, as the app opens its project page; without this door the
 * site's tap reached a page with no way on to the schedule.
 *
 * The page is one cached page for every visitor (ISR), so who is looking is decided here, after hydration, as
 * HiddenFromOwner decides it: a guest is asked nothing and sees nothing; a signed-in visitor's browser asks the
 * customer's own read of the project (D10, shared with that widget's while in flight), and only when it is not theirs,
 * their own quote on it (D12) — the door is drawn on an approved one. At most two small reads, only on a project being
 * worked on or finished (the page asks for this door only then), and none for a guest. The schedule itself (E1) is read
 * only when somebody follows the door.
 *
 * Whoever follows it still meets the plan page's own check — the project the visitor's, or their quote the approved one —
 * so an answer gone stale (another tab signed in as somebody else) opens nothing it should not.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import type { ApiResult } from "@/lib/api/client";
import { askIfMine } from "@/lib/api/ownAdvert";
import { myQuote } from "@/lib/api/quotes";
import { holdsSignIn, subscribeToMark } from "@/lib/auth/signedInMark";
import { isOwnersAnswer } from "@/lib/models/ownAdvert";

/** The app's words (plan_entry_card.dart). */
export const PLAN_ENTRY_TITLE = "مراحل المشروع والدفعات";
/** The app's sentence when the accepted price is known (`quotedTotal > 0`), and otherwise. */
export const PLAN_ENTRY_FROM_PRICE = "ابدأ من المبلغ المتفق عليه، وقسّمه على مراحل التنفيذ والسداد";
export const PLAN_ENTRY_LEDE = "اتفقا على المراحل والمبالغ، وتابعا التنفيذ والسداد";

/** Which party the visitor is on this project, and the price they agreed when the page can know it. */
export interface PlanSide {
  side: "customer" | "contractor";
  quotedTotal: number;
}

/**
 * The visitor's side of this project's schedule, or null for nobody's: the customer when the project is theirs (D10
 * answers 200); otherwise the contractor when their own quote on it (D12) is the approved one. The customer's page here
 * holds no accepted price, so their sentence is the app's for an unknown one; the contractor's quote carries its own.
 */
export async function planSideOf(
  requestId: string,
  owner: (o: { requestId: string }) => Promise<ApiResult<unknown>> = askIfMine,
  quote: (project: string) => Promise<ApiResult<Record<string, unknown>>> = myQuote,
): Promise<PlanSide | null> {
  if (isOwnersAnswer(await owner({ requestId }), { requestId })) return { side: "customer", quotedTotal: 0 };
  const mine = await quote(requestId);
  if (!mine.ok || mine.data?.status !== "approved") return null;
  const price = Number(mine.data.price);
  return { side: "contractor", quotedTotal: Number.isFinite(price) && price > 0 ? price : 0 };
}

const finding = new Map<string, Promise<PlanSide | null>>();

/** planSideOf, shared by the asks that overlap: this door and the contractor's «قيّم العميل» (RateCustomerCard) on a
 *  finished project ask it together, and send one D10 and one D12 between them. Forgotten the moment it answers, as
 *  askIfMine's read is, so the next view or the next sign-in asks afresh. */
export function planSideShared(requestId: string): Promise<PlanSide | null> {
  const pending = finding.get(requestId);
  if (pending) return pending;
  const read = planSideOf(requestId).finally(() => finding.delete(requestId));
  finding.set(requestId, read);
  return read;
}

/** Where each side's schedule lives: the customer's own project's, and the hired contractor's (SITE-CONTRACTOR-PLAN). */
export function planHrefFor(side: PlanSide["side"], requestId: string): string {
  const id = encodeURIComponent(requestId);
  return side === "customer" ? `/me/requests/${id}/plan` : `/me/offers/${id}/plan`;
}

/** The door itself, as the app draws it: the title, its sentence, and the way on. */
export function PlanEntryCard({ requestId, found }: { requestId: string; found: PlanSide }) {
  return (
    <Link
      href={planHrefFor(found.side, requestId)}
      className="card flex items-center gap-3 p-4 transition-colors duration-fast hover:border-accent"
    >
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-accent">
        <svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
          <path d="M9 8h6M9 12h6M9 16h3" />
        </svg>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-bold">{PLAN_ENTRY_TITLE}</span>
        <span className="text-sm text-ink-muted">{found.quotedTotal > 0 ? PLAN_ENTRY_FROM_PRICE : PLAN_ENTRY_LEDE}</span>
      </span>
      <span aria-hidden="true" className="text-xl text-accent">‹</span>
    </Link>
  );
}

/** Asked once per sign-in in this tab: mounted only while the mark is held, so a sign-out — this tab's, or a refused
 *  refresh (subscribeToMark) — takes its answer with it. */
function Asked({ requestId }: { requestId: string }) {
  const [found, setFound] = useState<PlanSide | null>(null);
  useEffect(() => {
    let live = true;
    void planSideShared(requestId).then((s) => {
      if (live) setFound(s);
    }, () => {});
    return () => {
      live = false;
    };
  }, [requestId]);
  return found ? <PlanEntryCard requestId={requestId} found={found} /> : null;
}

export function PlanEntry({ requestId }: { requestId: string }) {
  const marked = useSyncExternalStore(subscribeToMark, () => holdsSignIn(document.cookie), () => false);
  return marked ? <Asked key={requestId} requestId={requestId} /> : null;
}
