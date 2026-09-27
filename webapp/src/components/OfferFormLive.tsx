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
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  doc,
  getDoc,
  increment,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { NegotiationThread } from "@/components/offers/NegotiationThread";
import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import { ContractorRoundActions } from "@/components/offers/ContractorRoundActions";
import { useSession } from "@/lib/auth/useSession";
import { keepDigits } from "@/lib/digits";
import { nextStageId, withStageIds } from "@/lib/stageIds";
import { readBidDefaults, saveBidDefaults } from "@/lib/prefs";
import { applicationFiled, offerWithdrawn } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";
import {
  MAX_PROPOSED_STAGES,
  VAT_LABEL,
  clampRoundNote,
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
  applicationFromJson,
  canWithdraw,
  type Application,
  type QuoteMaterials,
} from "@/lib/models/application";

/** The stamp shape every date in this database uses — `DateTime.now()
 *  .toString()` in Dart, which is ISO with a space and no zone. Written the
 *  same way here so the two sort against each other. */
const stamp = (): string =>
  new Date().toISOString().replace("T", " ").replace("Z", "");

export function OfferFormLive({
  customerPhone,
  serviceDate,
  customerName,
  projectSummary,
  projectLocation,
}: {
  customerPhone: string;
  serviceDate: string;
  customerName: string;
  projectSummary: string;
  projectLocation: string;
}) {
  const router = useRouter();
  const { phone, loading } = useSession();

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

  const ref =
    phone &&
    doc(
      db,
      "users",
      customerPhone,
      "askedServices",
      serviceDate,
      "applications",
      phone,
    );

  // Load the offer already on file, else pre-fill from the device's bid
  // defaults. One document read, and only for a signed-in contractor.
  useEffect(() => {
    if (!phone) return;
    let live = true;
    (async () => {
      try {
        const snap = await getDoc(
          doc(
            db,
            "users",
            customerPhone,
            "askedServices",
            serviceDate,
            "applications",
            phone,
          ),
        );
        if (!live) return;
        if (snap.exists()) {
          const a = applicationFromJson(
            snap.data() as Record<string, unknown>,
            phone,
          );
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
      } finally {
        if (live) setReady(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [phone, customerPhone, serviceDate]);

  if (loading) return null;

  // A customer does not bid on their own project.
  if (phone && phone === customerPhone) return null;

  // Once the customer has accepted, the contractor may not move the status
  // back — `firestore.rules` refuses it, because an offer that could be edited
  // after acceptance is a price the customer agreed to being changed under
  // them. Walking away is a conversation in the chat the acceptance opened.
  const locked = existing?.status === "approved";

  const trimmed = message.trim();
  const priceNum = Number(price || 0);
  /** One breakdown line as a number the rules will accept. */
  const line = (raw: string) => {
    const n = Number(raw || 0);
    return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_QUOTE_PRICE) : 0;
  };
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
            : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!phone || !ref || problem || locked) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      // The contractor's own name and photo are denormalised onto the offer so
      // the customer's list renders ten offers without ten user reads. Read
      // once, here, rather than stored in the session.
      let contractorName = "";
      let contractorImageUrl = "";
      try {
        const me = await getDoc(doc(db, "users", phone));
        contractorName = String(me.get("name") ?? me.get("userName") ?? "");
        contractorImageUrl = String(me.get("imageUrl") ?? "");
      } catch {
        // A profile that will not load still leaves a filable offer; the
        // customer's card falls back to "مقاول".
      }

      // A merging `set` carrying `status: 'pending'`, exactly as
      // `applyToAskedService` does — which is why the update rule tolerates a
      // contractor moving their own offer back to pending after a rejection.
      // Hoisted so the local state below can be rebuilt from exactly what was
      // written, rather than synthesised from a partial object.
      const payload = {
          contractorPhone: phone,
          contractorName,
          contractorImageUrl,
          message: trimmed.slice(0, MAX_OFFER_MESSAGE),
          date: existing?.date || stamp(),
          status: "pending",
          price: priceNum > 0 ? priceNum : 0,
          durationDays: durationNum > 0 ? Math.trunc(durationNum) : 0,
          materials,
          validDays: validNum > 0 ? Math.trunc(validNum) : 0,
          // Four named numbers, not a list: `firestore.rules` cannot iterate a
          // list, so a list of lines would be unvalidatable at the boundary.
          // `price` above stays the authoritative total; these explain it.
          costLabour: line(costLabour),
          costMaterials: line(costMaterials),
          costEquipment: line(costEquipment),
          costOther: line(costOther),
          vat,
          vatRate: 0,
          // Ids made unique here, not counted from position (see `withStageIds`).
          proposedStages: withStageIds(stages).map((st) => ({
            id: st.id,
            title: st.title.trim(),
            amount: st.amount,
            durationDays: st.durationDays,
            note: clampRoundNote(st.note),
          })),
          projectSummary,
          projectLocation,
          customerName,
          // Present so the create rule's `isString`/`isOneOf` checks hold on a
          // first file; a visit is arranged from the app.
          visitAt: existing?.visitAt ?? "",
          visitStatus: existing?.visitStatus ?? "none",
          visitProposedBy: existing?.visitProposedBy ?? "",
      };

      // Offer and counter in ONE batch, exactly as `applyToAskedService` does
      // in Dart — and for the same reason, which is that they are not two
      // decisions but two spellings of one.
      //
      // The counter was never written from here at all. The comment that used
      // to stand here said a trigger bumped it; no such trigger exists in
      // `backend/functions/index.js`, and the app has always incremented it
      // client-side. So every offer filed from the site left
      // `applicationsCount` where it was, and the number both stacks render on
      // the project card — «العروض المقدمة» — silently undercounted by exactly
      // the web's share of them.
      //
      // Only on a genuinely NEW offer. Re-filing edits the same document (its
      // id is the contractor's phone), so counting a re-quote would drift the
      // number upward for ever with no offer behind it.
      const batch = writeBatch(db);
      batch.set(ref, payload, { merge: true });
      if (!existing) {
        batch.set(
          doc(db, "users", customerPhone, "askedServices", serviceDate),
          { applicationsCount: increment(1) },
          { merge: true },
        );
      }
      await batch.commit();

      // `applicationsCount` is bumped by the trigger, not from here — a client
      // increment on somebody else's project document is a write the rules do
      // not allow, and the count would drift on every re-quote anyway.

      // Only a genuinely NEW offer is announced, matching `applyToAskedService`
      // in `user_cubit.dart`: re-filing edits the same document (its id is the
      // contractor's phone), and pushing "عرض جديد" every time a contractor
      // fixes a typo would train the customer to ignore the one that matters.
      //
      // After the write and never awaited into the result: the offer is on file
      // either way, and `notify` cannot throw.
      if (!existing) {
        void notify(
          customerPhone,
          applicationFiled({
            contractorName,
            contractorPhone: phone,
            customerPhone,
            serviceDate,
            price: priceNum > 0 ? priceNum : 0,
          }),
        );
      }

      setDone(existing ? "تم تحديث عرضك" : "تم إرسال عرضك");
      // Rebuilt through the same parser the loader uses, from the fields that
      // were just written. Casting a partial object to `Application` instead
      // left `rounds` undefined on a FIRST offer, and the very next render
      // calls `hasNegotiation(existing)` — `undefined.length` — so the write
      // succeeded and the page died in the error boundary, telling the
      // contractor their offer had failed. `rounds` and `negotiation` are
      // carried over because the merging set above does not write them.
      setExisting(
        applicationFromJson(
          {
            ...payload,
            rounds: existing?.rounds ?? [],
            negotiation: existing?.negotiation ?? "none",
          },
          phone,
        ),
      );
      router.refresh();
    } catch {
      setError("تعذر إرسال العرض. تأكد من تسجيل دخولك وحاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    // `phone` is checked as well as `ref` — the notification below needs the
    // contractor's own number, and narrowing it from `ref` alone is something
    // the compiler cannot do.
    if (!ref || !existing || !phone) return;
    if (!window.confirm("سيتم سحب عرضك من هذا المشروع. متابعة؟")) return;
    setBusy(true);
    setError(null);
    try {
      await setDoc(ref, { status: "withdrawn" }, { merge: true });

      // The customer may have been about to accept this price; finding out by
      // refreshing a list is how a marketplace loses their trust. The name is
      // whatever the offer was filed under — it is already on the document, so
      // this costs no read.
      void notify(
        customerPhone,
        offerWithdrawn({
          contractorName: existing.contractorName,
          contractorPhone: phone,
          customerPhone,
          serviceDate,
        }),
      );

      setExisting({ ...existing, status: "withdrawn" });
      setDone("تم سحب عرضك");
      router.refresh();
    } catch {
      setError("تعذر سحب العرض");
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
          Only once an offer is on file: there is nothing to attach a visit to
          before that. */}
      {existing && phone && (
        <SiteVisitCard
          offer={existing}
          myPhone={phone}
          customerPhone={customerPhone}
          serviceDate={serviceDate}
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
            <p
              className={`mt-2 text-sm ${
                priceNum > 0 && Math.abs(linesTotal - priceNum) > 1
                  ? "text-red-700"
                  : "text-ink-faint"
              }`}
            >
              {priceNum > 0 && Math.abs(linesTotal - priceNum) > 1
                ? `مجموع البنود ${linesTotal.toLocaleString("en")} ريال، والمبلغ المعلن ${priceNum.toLocaleString("en")} ريال`
                : `مجموع البنود ${linesTotal.toLocaleString("en")} ريال`}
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

      {problem && trimmed.length > 0 && (
        <p className="text-xs text-white/60">{problem}</p>
      )}
    </form>
  );
}
