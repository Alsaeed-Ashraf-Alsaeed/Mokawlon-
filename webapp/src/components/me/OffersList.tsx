// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The offers on one of my projects, and the decision that ends the auction.
 *
 * ## Accepting is one decision, not three writes
 *
 * The build's engine's (`offers/offersChoice.ts`, W-2o): on Firebase the batch
 * below, on the new backend the API's D16, which decides the rivals and moves
 * the project in its own transaction and tells everyone (0259).
 *
 * The chosen offer goes `approved`, every other live offer goes `rejected`, and
 * the project moves to `inProgress` and stops taking offers. These are not three
 * decisions, they are three spellings of the same one — and the app shipped
 * every combination of them landing without the others before it was a batch: a
 * hired contractor on a project still advertised as open, rivals waiting forever
 * on offers that had already lost. `approveApplication` in
 * `users_firestore.dart` was the same batch (the app's Firebase build, removed in API-ONLY f4894927); nothing is left to move with it.
 *
 * The hire record that entitles the customer to review this contractor is NOT
 * written here. `users/{customer}/hires` is `allow write: if false` to every
 * client; `onApplicationApproved` writes it from the approval, which is a fact
 * the customer cannot author.
 *
 * ## Telling people is part of the decision
 *
 * A hire nobody is told about is not a hire. Both branches announce themselves
 * exactly as `approveApplicationFromCubit` does — the winner first, the rivals
 * in one batch after — so a contractor learns they won on their phone whether
 * the customer decided here or in the app.
 *
 * ## The conversation, on the new backend (W-14c)
 *
 * As the app's API build (applications_section.dart): each offer opens a conversation with its contractor by their
 * account, about this project (J2 with `requestId`) — «مراسلة» before a hire, «فتح المحادثة» on the hired offer — and
 * accepting an offer goes on to that conversation. One conversation per pair, so a question asked first and a hire
 * later land in one. The Firebase build offers none, as before.
 */
import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { loadOffersEngine } from "@/components/offers/offersChoice";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { openChat } from "@/lib/api/chat";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { offerChatWith, openedTo } from "@/lib/models/chatOpen";
import { NegotiationThread } from "@/components/offers/NegotiationThread";
import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import { CounterOfferForm } from "@/components/offers/CounterOfferForm";
import { safeImageUrl } from "@/lib/safe";
import { agoLabel } from "@/lib/models/time";
import { OFFER_REJECT_COPY, confirmReject } from "@/lib/models/offerReject";
import { parseStamp } from "@/lib/models/askedService";
import {
  MATERIALS_LABEL,
  VAT_LABEL,
  breakdownMatchesPrice,
  breakdownTotal,
  canCounterAs,
  hasBreakdown,
  isStaged,
  stagedMatchesPrice,
  stagedTotal,
  payablePrice,
  vatMixed,
  STATUS_LABEL,
  commission,
  hasPrice,
  hasQuote,
  isActionableAt,
  isExpiredAt,
  lowestPrice,
  offerKey,
  validUntil,
  visitsOver,
  type Application,
} from "@/lib/models/application";

const STATUS_TONE: Record<string, string> = {
  pending: "bg-tint text-accent",
  approved: "bg-accent text-white",
  rejected: "bg-black/5 text-ink-faint",
  withdrawn: "bg-black/5 text-ink-faint",
};

export function OffersList({
  offers,
  customerPhone,
  serviceDate,
  requestIsOpen,
  projectStatus,
  projectSummary = "",
  wholeList = true,
}: {
  offers: Application[];
  customerPhone: string;
  /** The project's own id: Firebase's document (its date), or the new backend's. */
  serviceDate: string;
  requestIsOpen: boolean;
  /** Where the project stands: no visit is offered once its work has ended (`visitsOver`). */
  projectStatus: string;
  /** The project's line in a conversation about it (`projectLabelOf`), on the new backend. */
  projectSummary?: string;
  /** Whether `offers` is every quote on the project, or one page of more (D11-PAGE): no cursor came in, none goes out. */
  wholeList?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What landed, said as the app's toast says it («تم رفض العرض»): a status, not an alert.
  const [notice, setNotice] = useState<string | null>(null);

  // One instant for the whole list, taken once on mount. Judging each card
  // against its own `Date.now()` lets two offers that expire in the same second
  // disagree with each other; reading the clock during render is impure and
  // makes the badge flicker on any re-render that happens to cross a boundary.
  const [now] = useState(() => Date.now());
  // The badge and the note judge the list they are handed. When that list is one
  // page of a longer one (D11-PAGE), its cheapest is the page's and not the
  // project's, and its mixture the page's: neither is said on a paged project,
  // where two pages each marked their own cheapest (rev11's D11P-a, FR16).
  const floor = wholeList ? lowestPrice(offers, now) : null;
  // The prices on the cards are raw figures; the badge is a payable one. When
  // the offers disagree about VAT, the cards are not saying the same kind of
  // thing, and the reader should not have to work that out.
  const mixedVat = wholeList && vatMixed(offers, now);
  const anyApproved = offers.some((o) => o.status === "approved");

  // The customer's own name, for the notifications below. Read off an offer
  // rather than fetched: every offer carries it, denormalised by the form that
  // filed it, so this costs nothing. Blank falls back to «أحد المستخدمين» in
  // the catalogue, which is the same thing the app does.
  const customerName = offers.find((o) => o.customerName)?.customerName ?? "";
  const project = { customerPhone, id: serviceDate, customerName };

  async function accept(chosen: Application) {
    if (
      !window.confirm(
        `سيتم قبول عرض ${chosen.contractorName} ورفض بقية العروض، وإغلاق المشروع أمام العروض الجديدة. متابعة؟`,
      )
    ) {
      return;
    }
    setBusy(offerKey(chosen));
    setError(null);
    setNotice(null);
    try {
      const done = await (await loadOffersEngine()).approve(project, chosen, offers);
      if (!done.ok) {
        setError(done.message);
        // What it refused has changed — a hire already made, the quote withdrawn: read again, as the app does after a
        // refused hire (the W-2o review's N2). The sentence stays: it is drawn above the list.
        router.refresh();
        return;
      }
      // On to the conversation with the contractor hired, as the app's API build goes on to it after a hire. The hire
      // has landed whatever this answers, so a failure says both.
      const chat = chatWith(chosen);
      if (chat) {
        const out = openedTo(await openChat(chat, projectSummary), chat);
        if ("go" in out) {
          router.push(out.go);
          return;
        }
        setError("تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات");
      }
      router.refresh();
    } catch {
      // The engine itself did not arrive: nothing was written.
      setError("تعذر قبول العرض. حدّث الصفحة وحاول مرة أخرى.");
    } finally {
      setBusy(null);
    }
  }

  // «رفض»: this offer alone, after the customer agrees, in the app's words (applications_section.dart's `_reject`).
  async function reject(offer: Application) {
    if (!window.confirm(`${OFFER_REJECT_COPY.title}\n\n${confirmReject(offer.contractorName)}`)) return;
    setBusy(offerKey(offer));
    setError(null);
    setNotice(null);
    try {
      const done = await (await loadOffersEngine()).reject(project, offer);
      if (!done.ok) {
        setError(done.message);
        // The API's refusal by name (the offer withdrawn meanwhile, someone hired, the project closed), and the list
        // read again, since what it refused has changed.
        router.refresh();
        return;
      }
      setNotice(OFFER_REJECT_COPY.done);
      router.refresh();
    } catch {
      setError(OFFER_REJECT_COPY.failed);
    } finally {
      setBusy(null);
    }
  }

  // Whom an offer's conversation is with, on the new backend: its contractor's account, about this project.
  const chatWith = (o: Application) => offerChatWith(o.contractorId, serviceDate, builtSignIn);

  if (offers.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-ink-faint">
        {/* The second half only for an open project: one awaiting review or turned down is shown to nobody (the W-2o
            review's N1), and a closed one no longer is. */}
        لم يصلك أي عرض بعد.{requestIsOpen ? " المشروع يظهر للمقاولين في تخصصه ومدينته." : ""}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && !error && (
        <p role="status" className="rounded-xl bg-tint px-4 py-3 text-sm text-accent">
          {notice}
        </p>
      )}

      {mixedVat && (
        <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-muted">
          بعض العروض شاملة الضريبة وبعضها غير شاملة. شارة «الأقل سعراً» محسوبة
          على المبلغ المدفوع فعلياً، لا على الرقم المعلن.
        </p>
      )}

      <ul className="flex flex-col gap-4">
        {offers.map((o) => {
          const actionable = isActionableAt(o, now);
          const expired = isExpiredAt(o, now);
          const until = validUntil(o);
          const cheapest =
            // `payablePrice`, because `floor` is one: a VAT-exclusive 100,000
            // and a VAT-inclusive 110,000 are the same money, and comparing raw
            // figures puts this badge on the dearer offer.
            floor !== null &&
            hasPrice(o) &&
            payablePrice(o) === floor &&
            actionable;
          const working = busy === offerKey(o);

          return (
            <li key={offerKey(o)} className="card p-6">
              <div className="flex items-start gap-3">
                <Image
                  src={safeImageUrl(o.contractorImageUrl)}
                  alt=""
                  width={44}
                  height={44}
                  className="size-11 shrink-0 rounded-full bg-tint object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-bold">{o.contractorName}</p>
                    {cheapest && (
                      <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">
                        الأقل سعراً
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-faint">
                    {agoLabel(parseStamp(o.date))}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                    STATUS_TONE[o.status] ?? STATUS_TONE.pending
                  }`}
                >
                  {STATUS_LABEL[o.status]}
                </span>
              </div>

              {o.message && (
                <p className="mt-4 whitespace-pre-line leading-relaxed text-ink-muted">
                  {o.message}
                </p>
              )}

              {hasQuote(o) && (
                <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-muted">
                  <div className="flex gap-1.5">
                    <dt>السعر</dt>
                    <dd className="font-semibold tabular-nums text-accent">
                      {/* `price: 0` is not a price — it is "after a site visit". */}
                      {hasPrice(o)
                        ? `${o.price.toLocaleString("en-US")} ريال`
                        : "بعد المعاينة"}
                    </dd>
                  </div>
                  {o.durationDays > 0 && (
                    <div className="flex gap-1.5">
                      <dt>المدة</dt>
                      <dd className="tabular-nums">{o.durationDays} يوم</dd>
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    <dt className="sr-only">المواد</dt>
                    <dd>{MATERIALS_LABEL[o.materials]}</dd>
                  </div>
                  {o.vat !== "unspecified" && (
                    <div className="flex gap-1.5">
                      <dt className="sr-only">الضريبة</dt>
                      <dd>{VAT_LABEL[o.vat]}</dd>
                    </div>
                  )}
                  {hasPrice(o) && payablePrice(o) !== o.price && (
                    <div className="flex gap-1.5">
                      <dt>شامل الضريبة</dt>
                      <dd className="font-semibold tabular-nums text-accent">
                        {payablePrice(o).toLocaleString("en-US")} ريال
                      </dd>
                    </div>
                  )}
                  {hasPrice(o) && (
                    <div className="flex gap-1.5">
                      <dt>عمولة مقاولون (١٪)</dt>
                      <dd className="tabular-nums">
                        {Math.round(commission(o)).toLocaleString("en-US")} ريال
                      </dd>
                    </div>
                  )}
                </dl>
              )}

              <NegotiationThread offer={o} viewerIsCustomer />

              {/* المعاينة. The fields have always been in the model and the
                  rules, and the app has always driven them — the site wrote
                  them back untouched and showed nothing, so a visit the
                  contractor proposed from their phone was invisible to the
                  customer in the browser, and no answer could be given. */}
              {actionable && !visitsOver(o, projectStatus) && (
                <SiteVisitCard
                  offer={o}
                  myPhone={customerPhone}
                  customerPhone={customerPhone}
                  serviceDate={serviceDate}
                />
              )}

              {canCounterAs(o, "customer") && actionable && (
                <CounterOfferForm
                  customerPhone={customerPhone}
                  serviceDate={serviceDate}
                  offer={o}
                  onDone={() => router.refresh()}
                />
              )}

              {isStaged(o) && (
                // The schedule the payment plan opens on if this offer wins, so
                // the customer is comparing the thing they will actually pay
                // against rather than a summary of it.
                <div className="mt-3 rounded-xl bg-tint px-4 py-3">
                  <p className="text-sm font-bold text-accent">
                    عرض على {o.proposedStages.length} مراحل
                  </p>
                  <ol className="mt-2 space-y-2">
                    {o.proposedStages.map((st, i) => (
                      <li key={`${st.id}-${i}`}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                          <span className="font-semibold text-ink">{st.title}</span>
                          <span className="flex items-baseline gap-3">
                            {st.durationDays > 0 && (
                              <span className="text-ink-faint">{st.durationDays} يوم</span>
                            )}
                            {st.amount > 0 && (
                              <span className="font-bold tabular-nums text-accent">
                                {st.amount.toLocaleString("en-US")} ريال
                              </span>
                            )}
                          </span>
                        </div>
                        {st.note && (
                          <p className="text-sm text-ink-muted">{st.note}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                  {!stagedMatchesPrice(o) && (
                    <p className="mt-2 text-sm text-red-700">
                      مجموع المراحل {stagedTotal(o).toLocaleString("en-US")} ريال
                      ويختلف عن المبلغ المعلن
                    </p>
                  )}
                </div>
              )}

              {hasBreakdown(o) && (
                // The whole point of asking: two totals that differ by 30% stop
                // being a mystery once one says «مواد ٨٠٬٠٠٠» and the other
                // «مواد ٥٥٬٠٠٠». A zero line is omitted — it means "not broken
                // out", not "free".
                <dl className="mt-3 rounded-xl bg-surface px-4 py-3 text-sm">
                  {(
                    [
                      ["المصنعية", o.costLabour],
                      ["المواد", o.costMaterials],
                      ["المعدات", o.costEquipment],
                      ["أخرى", o.costOther],
                    ] as [string, number][]
                  )
                    .filter(([, v]) => v > 0)
                    .map(([lbl, v]) => (
                      <div key={lbl} className="flex justify-between py-0.5">
                        <dt className="text-ink-faint">{lbl}</dt>
                        <dd className="font-medium tabular-nums">
                          {v.toLocaleString("en-US")} ريال
                        </dd>
                      </div>
                    ))}
                  {!breakdownMatchesPrice(o) && (
                    <p className="mt-2 text-sm text-red-700">
                      مجموع البنود {breakdownTotal(o).toLocaleString("en-US")} ريال
                      ويختلف عن المبلغ المعلن
                    </p>
                  )}
                </dl>
              )}

              {until && (
                <p
                  className={`mt-2 text-xs ${
                    expired ? "font-semibold text-red-700" : "text-ink-faint"
                  }`}
                >
                  {expired
                    ? "انتهت صلاحية السعر المعروض"
                    : `السعر محفوظ حتى ${until.toISOString().slice(0, 10)}`}
                </p>
              )}

              {chatWith(o) && (
                <div className="mt-4 flex flex-wrap gap-3">
                  <StartChatApi
                    to={chatWith(o)!}
                    projectSummary={projectSummary}
                    back={`/me/requests/${encodeURIComponent(serviceDate)}`}
                    className={o.status === "approved" ? "btn btn-primary px-5 py-2 text-sm" : "btn btn-quiet px-4 py-2 text-sm"}
                  >
                    {o.status === "approved" ? "فتح المحادثة" : "مراسلة"}
                  </StartChatApi>
                </div>
              )}

              {/* Accept and reject show only while there is something to decide:
                  the project is open, nothing is approved yet, and this offer has
                  not lapsed. An expired offer is still shown — the customer
                  should see that a bid was made — but is not acted on. */}
              {requestIsOpen && !anyApproved && o.status === "pending" && (
                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line/60 pt-4">
                  <button
                    type="button"
                    disabled={working || expired}
                    onClick={() => accept(o)}
                    className="btn btn-primary px-5 py-2 text-sm disabled:opacity-50"
                  >
                    {working ? "..." : "قبول هذا العرض"}
                  </button>
                  <button
                    type="button"
                    disabled={working}
                    onClick={() => reject(o)}
                    className="rounded-full border border-line px-4 py-2 text-sm text-ink-muted transition-colors duration-fast hover:border-red-300 hover:text-red-700 disabled:opacity-50"
                  >
                    {OFFER_REJECT_COPY.action}
                  </button>
                  {expired && (
                    <span className="text-xs text-ink-faint">
                      اطلب من المقاول تحديث سعره قبل القبول
                    </span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
