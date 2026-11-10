// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * A contractor's offer on a published project — the write the site was missing.
 *
 * The site could list a contractor's own offers at `/me/offers` and could carry
 * a whole "عرضي الافتراضي" panel in `/me/settings`, but had nowhere to actually
 * file one: the public project page said "قدّم عرض سعرك من داخل تطبيق مقاولون"
 * and left it there. So `/me/offers` was a list of things you could not make,
 * and the bid defaults were a setting nothing on the site could read.
 *
 * ## One offer per contractor, by construction
 *
 * The contractor's phone IS the document id, so re-quoting edits the existing
 * offer instead of queueing a second one. That is also why this loads any
 * existing offer first and opens as an edit — a contractor who has already bid
 * should see what they said, not an empty form that will silently overwrite it.
 *
 * ## The quote is optional, deliberately
 *
 * A general contractor cannot price a villa from a paragraph. Leaving the price
 * empty files the offer with `price: 0`, which the customer's list renders as
 * "بعد المعاينة" — never as "0 ريال", and never as the cheapest bid. The one
 * required field is the message, at ten characters, matching the app's form.
 *
 * ## The build's engine
 *
 * The writes are the build's (quoteChoice.ts, W-2s): Firebase's offer document,
 * or the new backend's D12–D15 — by import() alone, so a build for the new
 * backend downloads no Firestore with the form. On the new backend the project is
 * addressed by its id (`serviceDate` carries it, as the plan's page does) and
 * the API knows the contractor from the session; no phone is in hand there.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { NegotiationThread } from "@/components/offers/NegotiationThread";
import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import { ContractorRoundActions } from "@/components/offers/ContractorRoundActions";
import { keepDigits } from "@/lib/digits";
import { nextStageId } from "@/lib/stageIds";
import { readBidDefaults, saveBidDefaults } from "@/lib/prefs";
import type { QuoteDraft } from "@/lib/api/quotes";
import { loadQuoteEngine } from "@/components/offers/quoteChoice";
import { WITHDRAW_COPY } from "@/lib/models/withdrawOffer";
import {
  BREAKDOWN_EDIT,
  BREAKDOWN_MISMATCH_TITLE,
  BREAKDOWN_SEND_ANYWAY,
  breakdownDisagrees,
  breakdownMismatchText,
  riyals,
} from "@/lib/models/offerBreakdown";
import type { QuoteProject } from "@/components/offers/quoteEngine";
import {
  MAX_PROPOSED_STAGES,
  VAT_LABEL,
  type ProposedStage,
  awaitingRoundFrom,
  canCounter,
  hasNegotiation,
  type QuoteVat,
  MATERIALS_LABEL,
  MAX_OFFER_MESSAGE,
  MAX_QUOTE_DURATION_DAYS,
  MAX_QUOTE_PRICE,
  MIN_OFFER_MESSAGE,
  canWithdraw,
  isActionableAt,
  stageProblem,
  type Application,
  type QuoteMaterials,
} from "@/lib/models/application";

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
  const project: QuoteProject = { customerPhone, id: serviceDate, customerName, projectSummary, projectLocation };

  const [existing, setExisting] = useState<Application | null>(null);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [price, setPrice] = useState("");
  const [durationDays, setDurationDays] = useState("");
  const [validDays, setValidDays] = useState("");
  const [materials, setMaterials] = useState<QuoteMaterials>("unspecified");
  const [vat, setVat] = useState<QuoteVat>("unspecified");
  const [costLabour, setCostLabour] = useState("");
  const [costMaterials, setCostMaterials] = useState("");
  const [costEquipment, setCostEquipment] = useState("");
  const [costOther, setCostOther] = useState("");
  // Lump sum, or milestones. Two genuinely different bids: a lump sum answers
  // «كم؟», a staged bid answers «كم، ومتى، وعلى ماذا» — and it is the schedule
  // the payment plan opens on if this offer wins, so writing it here means not
  // writing it twice.
  const [stages, setStages] = useState<ProposedStage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The lines and the price «إرسال العرض» asked about (phone's batch B6), or none. The question stands while the form
  // still holds those two numbers; a change to either puts it away, and the next press asks about the new ones.
  const [asking, setAsking] = useState<{ parts: number; price: number } | null>(null);

  // Load the offer already on file, else pre-fill from the device's bid
  // defaults. One read, and only for a signed-in visitor.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const opened = await (await loadQuoteEngine()).open({
          customerPhone, id: serviceDate, customerName: "", projectSummary: "", projectLocation: "",
        });
        if (!live) return;
        setMe(opened ? opened.me : null);
        const a = opened?.existing ?? null;
        if (a) {
          setExisting(a);
          setMessage(a.message);
          setPrice(a.price > 0 ? String(a.price) : "");
          setDurationDays(a.durationDays > 0 ? String(a.durationDays) : "");
          setValidDays(a.validDays > 0 ? String(a.validDays) : "");
          setMaterials(a.materials);
          setVat(a.vat);
          const money = (n: number) => (n > 0 ? String(n) : "");
          setCostLabour(money(a.costLabour));
          setCostMaterials(money(a.costMaterials));
          setCostEquipment(money(a.costEquipment));
          setCostOther(money(a.costOther));
          setStages(a.proposedStages);
        } else {
          const d = readBidDefaults();
          setMessage(d.message);
          setValidDays(d.validDays > 0 ? String(d.validDays) : "");
          setMaterials(d.materials);
        }
      } catch {
        // A refused or failed read leaves an empty form, which still works.
        if (live) setMe((m) => (m === undefined ? null : m));
      } finally {
        if (live) setReady(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [customerPhone, serviceDate]);

  // The visit card's write is answered on the quote this form holds in its own state, which router.refresh() leaves as
  // it was: the quote is read again (D12, or Firebase's document) and only it is replaced, never the fields being typed.
  async function reread() {
    try {
      const opened = await (await loadQuoteEngine()).open({
        customerPhone, id: serviceDate, customerName: "", projectSummary: "", projectLocation: "",
      });
      if (opened?.existing) setExisting(opened.existing);
    } catch {
      // A read that failed leaves the card as it was drawn; the next visit asks again.
    }
  }

  // Nobody signed in, once the engine has looked: the gate in front (OfferForm) drew the sign-in link for them.
  if (me === null) return null;

  // A customer does not bid on their own project. Firebase's number says so; on the new backend no number is in hand —
  // as in the app's API build, whose owner test compares the same absent number — and D13 refuses it by name
  // («لا يمكنك تقديم عرض على مشروعك»).
  if (me && me === customerPhone) return null;

  // Once the customer has accepted, the contractor may not move the status
  // back — `firestore.rules` refuses it, because an offer that could be edited
  // after acceptance is a price the customer agreed to being changed under
  // them. Walking away is a conversation in the chat the acceptance opened.
  const locked = existing?.status === "approved";

  const trimmed = message.trim();
  const priceNum = Number(price || 0);
  /** One breakdown line as a number the rules will accept; one that is not (above the cap) is refused below, as the
   *  app's sheet refuses it («اكتب بنود التكلفة بالأرقام»), never cut to the cap and sent. */
  const line = (raw: string) => {
    const n = Number(raw || 0);
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_QUOTE_PRICE) : 0;
  };
  const lineRefused = [costLabour, costMaterials, costEquipment, costOther].some((raw) => {
    if (!raw.trim()) return false;
    const n = Number(raw);
    return !Number.isFinite(n) || n < 0 || n > MAX_QUOTE_PRICE;
  });
  const stagedSum = stages.reduce((n, st) => n + st.amount, 0);
  const stagedDays = stages.reduce((n, st) => n + st.durationDays, 0);
  const linesTotal =
    line(costLabour) + line(costMaterials) + line(costEquipment) + line(costOther);
  const durationNum = Number(durationDays || 0);
  const validNum = Number(validDays || 0);

  const problem =
    trimmed.length < MIN_OFFER_MESSAGE
      ? `اكتب ${MIN_OFFER_MESSAGE} أحرف على الأقل`
      : priceNum > MAX_QUOTE_PRICE
        ? "السعر أكبر من المسموح"
        : durationNum > MAX_QUOTE_DURATION_DAYS
          ? "المدة أطول من المسموح"
          : validNum > MAX_QUOTE_DURATION_DAYS
            ? "مدة سريان السعر أطول من المسموح"
            : lineRefused
              ? "اكتب بنود التكلفة بالأرقام"
              : stageProblem(stages);

  /** Lines that do not add up to the price, as the red line under them says. */
  const disagrees = breakdownDisagrees(linesTotal, priceNum);
  /** The question is up: asked about the numbers the form holds now. */
  const question = asking !== null && disagrees && asking.parts === linesTotal && asking.price === priceNum;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (typeof me !== "string" || problem || locked || busy) return;
    // Lines that do not add up to the price are asked about once, not refused, as the app's sheet asks
    // (applications_section.dart): the red line alone went unread on the phone's walk, 9 Nov.
    if (disagrees) {
      setAsking({ parts: linesTotal, price: priceNum });
      return;
    }
    await send();
  }

  /** «تعديل»: back to the form, nothing sent, the price in hand to change. */
  function edit() {
    setAsking(null);
    document.getElementById("offer-price")?.focus();
  }

  async function send() {
    if (typeof me !== "string" || problem || locked) return;
    setAsking(null);
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      // The terms as the form holds them, each clamped where the rules and the
      // API hold it; the engine adds what its store needs.
      const draft: QuoteDraft = {
        message: trimmed.slice(0, MAX_OFFER_MESSAGE),
        price: priceNum > 0 ? priceNum : 0,
        durationDays: durationNum > 0 ? Math.trunc(durationNum) : 0,
        validDays: validNum > 0 ? Math.trunc(validNum) : 0,
        materials,
        vat,
        costLabour: line(costLabour),
        costMaterials: line(costMaterials),
        costEquipment: line(costEquipment),
        costOther: line(costOther),
        proposedStages: stages,
      };
      const filed = await (await loadQuoteEngine()).file(project, me, draft, existing);
      if (!filed.ok) {
        setError(filed.message);
        return;
      }
      setDone(filed.isNew ? "تم إرسال عرضك" : "تم تحديث عرضك");
      setExisting(filed.quote);
      router.refresh();
    } catch {
      setError("تعذر إرسال العرض. تأكد من تسجيل دخولك وحاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    if (!existing || typeof me !== "string") return;
    if (!window.confirm(WITHDRAW_COPY.body)) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadQuoteEngine()).withdraw(project, me, existing);
      if (!done.ok) {
        setError(done.message);
        return;
      }
      setExisting({ ...existing, status: "withdrawn" });
      setDone(WITHDRAW_COPY.done);
      router.refresh();
    } catch {
      setError(WITHDRAW_COPY.failed);
    } finally {
      setBusy(false);
    }
  }

  const field =
    "w-full rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent";
  const label = "block text-sm font-medium text-ink-muted";

  if (!ready) {
    return <p className="text-sm text-white/60">جارٍ التحميل…</p>;
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {existing && existing.status !== "pending" && (
        <p className="rounded-xl bg-white/10 px-4 py-3 text-sm text-white/80">
          {existing.status === "approved"
            ? "تم قبول عرضك على هذا المشروع. للتعديل أو الاعتذار، راسل صاحب المشروع."
            : existing.status === "rejected"
              ? "لم يُقبل عرضك السابق. يمكنك تقديم عرض جديد."
              : "عرضك مسحوب. يمكنك تقديمه من جديد."}
        </p>
      )}

      {/* المعاينة, the contractor's half. The three visit fields were written
          back untouched by this form to satisfy the create rule, under a note
          saying a visit is arranged from the app — so a contractor working in
          a browser could neither propose one nor see that the customer had.
          Only once an offer is on file, and only while it is live and in
          date — the app's rule for its card (`isActionableAt`; this form is
          drawn on an open project, where no visit is past arranging). */}
      {existing && typeof me === "string" && isActionableAt(existing) && (
        <SiteVisitCard
          offer={existing}
          myPhone={me}
          customerPhone={customerPhone}
          serviceDate={serviceDate}
          onWritten={reread}
        />
      )}

      {existing && hasNegotiation(existing) && (
        <div className="rounded-xl bg-white/10 p-1">
          <NegotiationThread offer={existing} viewerIsCustomer={false} />
          {awaitingRoundFrom(existing) === "contractor" &&
            canCounter(existing) && (
              <ContractorRoundActions
                customerPhone={customerPhone}
                serviceDate={serviceDate}
                offer={existing}
                onDone={() => router.refresh()}
              />
            )}
        </div>
      )}

      <div>
        <label className={label} htmlFor="offer-message">
          رسالتك لصاحب المشروع
        </label>
        <textarea
          id="offer-message"
          required
          rows={4}
          maxLength={MAX_OFFER_MESSAGE}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="اشرح كيف ستنفذ العمل، وخبرتك في مثله، وما تحتاجه من صاحب المشروع."
          className={`${field} mt-1.5 resize-y`}
        />
        <p className="mt-1 text-xs text-white/50">
          {trimmed.length} / {MAX_OFFER_MESSAGE}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="offer-price">
            السعر (ريال) — اتركه فارغاً إن كنت تريد المعاينة أولاً
          </label>
          <input
            id="offer-price"
            inputMode="numeric"
            value={price}
            onChange={(e) => setPrice(keepDigits(e.target.value))}
            placeholder="مثال: 12000"
            className={`${field} mt-1.5 tabular-nums`}
          />
        </div>
        <div>
          <label className={label} htmlFor="offer-duration">
            المدة (أيام)
          </label>
          <input
            id="offer-duration"
            inputMode="numeric"
            value={durationDays}
            onChange={(e) => setDurationDays(keepDigits(e.target.value))}
            placeholder="مثال: 14"
            className={`${field} mt-1.5 tabular-nums`}
          />
        </div>
        <div>
          <label className={label} htmlFor="offer-materials">
            المواد
          </label>
          <select
            id="offer-materials"
            value={materials}
            onChange={(e) => setMaterials(e.target.value as QuoteMaterials)}
            className={`${field} mt-1.5`}
          >
            {(Object.keys(MATERIALS_LABEL) as QuoteMaterials[]).map((m) => (
              <option key={m} value={m}>
                {MATERIALS_LABEL[m]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="offer-vat">
            الضريبة
          </label>
          <select
            id="offer-vat"
            value={vat}
            onChange={(e) => setVat(e.target.value as QuoteVat)}
            className={`${field} mt-1.5`}
          >
            {(Object.keys(VAT_LABEL) as QuoteVat[]).map((v) => (
              <option key={v} value={v}>
                {v === "unspecified" ? "لم يحدد" : VAT_LABEL[v]}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className={label}>تفصيل التكلفة (اختياري)</legend>
          <p className="mb-2 mt-1 text-sm text-ink-faint">
            العميل يقارن رقمك برقم غيرك. التفصيل يشرح الفرق بدل أن يخمّنه.
          </p>
          <div className="grid grid-cols-2 gap-3">
            {([
              ["المصنعية", costLabour, setCostLabour],
              ["المواد", costMaterials, setCostMaterials],
              ["المعدات", costEquipment, setCostEquipment],
              ["أخرى", costOther, setCostOther],
            ] as [string, string, (v: string) => void][]).map(([lbl, v, set]) => (
              <label key={lbl} className="block">
                <span className="mb-1 block text-sm text-ink-muted">{lbl}</span>
                <input
                  inputMode="numeric"
                  dir="ltr"
                  value={v}
                  onChange={(e) => set(e.target.value.replace(/[^\d]/g, ""))}
                  className={field}
                />
              </label>
            ))}
          </div>
          {linesTotal > 0 && (
            // Said, not enforced. A contractor may quote a round number that is
            // not the sum of their own estimate, and refusing the write over a
            // rounding difference would be a form nobody can submit.
            // One rule for this line and the question «إرسال العرض» asks (breakdownDisagrees).
            <p className={`mt-2 text-sm ${disagrees ? "text-red-700" : "text-ink-faint"}`}>
              {disagrees
                ? `مجموع البنود ${riyals(linesTotal)} ريال، والمبلغ المعلن ${riyals(priceNum)} ريال`
                : `مجموع البنود ${riyals(linesTotal)} ريال`}
            </p>
          )}
        </fieldset>
        <fieldset className="sm:col-span-2">
          <legend className={label}>طريقة العرض</legend>
          <div className="mt-2 flex gap-2">
            {([["عرض إجمالي", false], ["عرض على مراحل", true]] as [string, boolean][]).map(
              ([lbl, on]) => (
                <button
                  key={lbl}
                  type="button"
                  aria-pressed={(stages.length > 0) === on}
                  onClick={() =>
                    setStages(on ? [{ id: "p1", title: "", amount: 0, durationDays: 0, note: "" }] : [])
                  }
                  className={`rounded-pill px-4 py-2 text-sm font-medium ${
                    (stages.length > 0) === on
                      ? "bg-white text-accent"
                      : "border border-white/30 text-white/80"
                  }`}
                >
                  {lbl}
                </button>
              ),
            )}
          </div>

          {stages.map((st, i) => (
            <div key={i} className="mt-3 rounded-xl border border-white/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">المرحلة {i + 1}</span>
                {stages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setStages(stages.filter((_, j) => j !== i))}
                    className="text-sm text-white/70 underline"
                  >
                    حذف
                  </button>
                )}
              </div>
              <input
                className={`${field} mt-2`}
                value={st.title}
                maxLength={120}
                placeholder="اسم المرحلة"
                onChange={(e) =>
                  setStages(stages.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))
                }
              />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input
                  className={field}
                  dir="ltr"
                  inputMode="numeric"
                  value={st.amount > 0 ? String(st.amount) : ""}
                  placeholder="السعر"
                  onChange={(e) =>
                    setStages(stages.map((x, j) =>
                      j === i ? { ...x, amount: Number(e.target.value.replace(/[^\d]/g, "") || 0) } : x))
                  }
                />
                <input
                  className={field}
                  dir="ltr"
                  inputMode="numeric"
                  value={st.durationDays > 0 ? String(st.durationDays) : ""}
                  placeholder="المدة بالأيام"
                  onChange={(e) =>
                    setStages(stages.map((x, j) =>
                      j === i ? { ...x, durationDays: Number(e.target.value.replace(/[^\d]/g, "") || 0) } : x))
                  }
                />
              </div>
              <input
                className={`${field} mt-2`}
                value={st.note}
                maxLength={280}
                placeholder="ماذا تشمل هذه المرحلة؟"
                onChange={(e) =>
                  setStages(stages.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))
                }
              />
            </div>
          ))}

          {stages.length > 0 && (
            <div className="mt-3 flex items-center justify-between text-sm text-white/80">
              {stages.length < MAX_PROPOSED_STAGES ? (
                <button
                  type="button"
                  onClick={() =>
                    setStages([...stages, {
                      id: nextStageId(stages), title: "", amount: 0, durationDays: 0, note: "",
                    }])
                  }
                  className="underline"
                >
                  أضف مرحلة
                </button>
              ) : <span />}
              {stagedSum > 0 && (
                <span>
                  المجموع {stagedSum.toLocaleString("en-US")} ريال
                  {stagedDays > 0 ? ` · ${stagedDays} يوم` : ""}
                </span>
              )}
            </div>
          )}
        </fieldset>
        <div>
          <label className={label} htmlFor="offer-valid">
            السعر محفوظ لمدة (أيام) — 0 مفتوح
          </label>
          <input
            id="offer-valid"
            inputMode="numeric"
            value={validDays}
            onChange={(e) => setValidDays(keepDigits(e.target.value))}
            placeholder="مثال: 7"
            className={`${field} mt-1.5 tabular-nums`}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-red-200">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm font-medium text-white">
          {done}
        </p>
      )}

      {asking && question ? (
        // Asked in place of the send row: the form stays in view behind its own question, and the offer goes only
        // from «إرسال كما هو».
        <div
          role="alertdialog"
          aria-labelledby="offer-breakdown-title"
          aria-describedby="offer-breakdown-body"
          onKeyDown={(e) => { if (e.key === "Escape") edit(); }}
          className="rounded-2xl bg-white p-5 text-ink shadow-xl"
        >
          <p id="offer-breakdown-title" className="font-bold">{BREAKDOWN_MISMATCH_TITLE}</p>
          <p id="offer-breakdown-body" className="mt-2 text-sm leading-7 text-ink-muted">
            {breakdownMismatchText(asking.parts, asking.price)}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={send} className="btn btn-primary px-6 disabled:opacity-50">
              {BREAKDOWN_SEND_ANYWAY}
            </button>
            {/* Focused on arrival: the answer that sends nothing. */}
            <button type="button" autoFocus disabled={busy} onClick={edit} className="btn btn-outline px-6 disabled:opacity-50">
              {BREAKDOWN_EDIT}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={busy || locked || Boolean(problem)}
            className="btn bg-white px-6 text-accent-strong hover:bg-tint disabled:opacity-50"
          >
            {busy ? "…" : existing?.status === "pending" ? "تحديث العرض" : "إرسال العرض"}
          </button>

          {existing && canWithdraw(existing) && (
            <button
              type="button"
              disabled={busy}
              onClick={withdraw}
              className="rounded-full border border-white/30 px-4 py-2 text-sm text-white/80 hover:border-white/60 disabled:opacity-50"
            >
              سحب العرض
            </button>
          )}

          {/* Saving the answers back as defaults is what makes the settings panel
              mean something — it was writing to localStorage nothing read. */}
          <button
            type="button"
            disabled={busy || trimmed.length < MIN_OFFER_MESSAGE}
            onClick={() => {
              saveBidDefaults({
                message: trimmed,
                validDays: validNum > 0 ? Math.trunc(validNum) : 0,
                materials,
              });
              setDone("حُفظ كعرض افتراضي على هذا الجهاز");
            }}
            className="text-sm text-white/60 underline underline-offset-4 hover:text-white disabled:opacity-40"
          >
            احفظه كعرضي الافتراضي
          </button>
        </div>
      )}

      {problem && trimmed.length > 0 && (
        <p className="text-xs text-white/60">{problem}</p>
      )}
    </form>
  );
}
