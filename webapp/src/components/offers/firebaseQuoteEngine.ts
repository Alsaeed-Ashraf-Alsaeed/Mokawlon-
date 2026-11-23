// منصة مقاولون — a contractor's own quote on Firebase (W-2s): the offer form's and the round actions' writes, moved here
// word for word from OfferFormLive.tsx and ContractorRoundActions.tsx, each failure in its own line.
import { onAuthStateChanged, type User } from "firebase/auth";
import { arrayUnion, doc, getDoc, increment, setDoc, writeBatch } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { MAX_OFFER_MESSAGE, applicationFromJson, clampRoundNote } from "@/lib/models/application";
import { riyadhStamp } from "@/lib/models/askedService";
import { applicationFiled, counterOfferProposed, counterOfferSettled, offerWithdrawn } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";
import { withStageIds } from "@/lib/stageIds";
import { WITHDRAW_COPY } from "@/lib/models/withdrawOffer";
import type { QuoteEngine } from "./quoteEngine";

/** The stamp shape every date in this database uses — `DateTime.now()
 *  .toString()` in Dart, which is ISO with a space and no zone. Written the
 *  same way here so the two sort against each other. */
const stamp = (): string =>
  new Date().toISOString().replace("T", " ").replace("Z", "");

/** The contractor's phone IS the document id, so re-quoting edits the existing offer instead of queueing a second one. */
const offerDoc = (customerPhone: string, date: string, contractorPhone: string) =>
  doc(db, "users", customerPhone, "askedServices", date, "applications", contractorPhone);

/** The signed-in account once Firebase has restored it, as the form's session hook read it. */
const signedIn = (): Promise<User | null> =>
  new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user) => {
      off();
      resolve(user);
    });
  });

export const firebaseQuoteEngine: QuoteEngine = {
  // Load the offer already on file. One document read, and only for a signed-in contractor.
  async open(project) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone) return null;
    try {
      const snap = await getDoc(offerDoc(project.customerPhone, project.id, phone));
      return { me: phone, existing: snap.exists() ? applicationFromJson(snap.data() as Record<string, unknown>, phone) : null };
    } catch {
      // A refused or failed read leaves an empty form, which still works.
      return { me: phone, existing: null };
    }
  },

  async file(project, phone, draft, existing) {
    const { customerPhone, id: serviceDate } = project;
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
      // Hoisted so the offer handed back can be rebuilt from exactly what was
      // written, rather than synthesised from a partial object.
      const payload = {
        contractorPhone: phone,
        contractorName,
        contractorImageUrl,
        message: draft.message.slice(0, MAX_OFFER_MESSAGE),
        date: existing?.date || stamp(),
        status: "pending",
        price: draft.price,
        durationDays: draft.durationDays,
        // The sheet asks neither any more (0501): what the offer held, else the defaults.
        materials: existing?.materials ?? "unspecified",
        validDays: 0,
        // Four named numbers, not a list: `firestore.rules` cannot iterate a
        // list, so a list of lines would be unvalidatable at the boundary.
        // `price` above stays the authoritative total; these explain it.
        costLabour: existing?.costLabour ?? 0,
        costMaterials: existing?.costMaterials ?? 0,
        costEquipment: existing?.costEquipment ?? 0,
        costOther: existing?.costOther ?? 0,
        vat: existing?.vat ?? "unspecified",
        vatRate: 0,
        // Ids made unique here, not counted from position (see `withStageIds`).
        proposedStages: withStageIds(draft.proposedStages).map((st) => ({
          id: st.id,
          title: st.title.trim(),
          amount: st.amount,
          durationDays: st.durationDays,
          note: clampRoundNote(st.note),
        })),
        projectSummary: project.projectSummary,
        projectLocation: project.projectLocation,
        customerName: project.customerName,
        // Present so the create rule's `isString`/`isOneOf` checks hold on a
        // first file; a visit is arranged from the visit card.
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
      batch.set(offerDoc(customerPhone, serviceDate, phone), payload, { merge: true });
      if (!existing) {
        batch.set(
          doc(db, "users", customerPhone, "askedServices", serviceDate),
          { applicationsCount: increment(1) },
          { merge: true },
        );
      }
      await batch.commit();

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
            price: draft.price,
          }),
        );
      }

      // Rebuilt through the same parser the loader uses, from the fields that
      // were just written. Casting a partial object to `Application` instead
      // left `rounds` undefined on a FIRST offer, and the very next render
      // calls `hasNegotiation(existing)` — `undefined.length` — so the write
      // succeeded and the page died in the error boundary, telling the
      // contractor their offer had failed. `rounds` and `negotiation` are
      // carried over because the merging set above does not write them.
      const quote = applicationFromJson(
        {
          ...payload,
          rounds: existing?.rounds ?? [],
          negotiation: existing?.negotiation ?? "none",
        },
        phone,
      );
      return { ok: true, isNew: !existing, quote };
    } catch {
      return { ok: false, message: "تعذر إرسال العرض. تأكد من تسجيل دخولك وحاول مرة أخرى." };
    }
  },

  async withdraw(project, phone, existing) {
    try {
      await setDoc(offerDoc(project.customerPhone, project.id, phone), { status: "withdrawn" }, { merge: true });

      // The customer may have been about to accept this price; finding out by
      // refreshing a list is how a marketplace loses their trust. The name is
      // whatever the offer was filed under — it is already on the document, so
      // this costs no read.
      void notify(
        project.customerPhone,
        offerWithdrawn({
          contractorName: existing.contractorName,
          contractorPhone: phone,
          customerPhone: project.customerPhone,
          serviceDate: project.id,
        }),
      );
      return { ok: true };
    } catch {
      return { ok: false, message: WITHDRAW_COPY.failed };
    }
  },

  async respond(project, offer, round) {
    const { customerPhone, id: serviceDate } = project;
    const { kind, price: amount } = round;
    try {
      await setDoc(
        offerDoc(customerPhone, serviceDate, offer.contractorPhone),
        {
          rounds: arrayUnion({
            by: "contractor",
            kind,
            price: amount,
            durationDays: round.durationDays,
            note: clampRoundNote(round.note),
            at: riyadhStamp(),
          }),
          negotiation:
            kind === "accepted"
              ? "agreed"
              : kind === "declined"
                ? "declined"
                : "countered",
          // Only on a move that names a number, and only from this side — the
          // stored offer is the contractor's own.
          ...(amount > 0 ? { price: amount } : {}),
        },
        { merge: true },
      );
      // The customer is the side that now owes a reply — or the side whose
      // number was just taken or refused. The three kinds map onto two events
      // exactly as `fileQuoteRound` in `user_cubit.dart` maps them.
      void notify(
        customerPhone,
        kind === "counter"
          ? counterOfferProposed({
              byName: offer.contractorName,
              byPhone: offer.contractorPhone,
              customerPhone,
              serviceDate,
              price: amount,
            })
          : counterOfferSettled({
              accepted: kind === "accepted",
              byName: offer.contractorName,
              byPhone: offer.contractorPhone,
              customerPhone,
              serviceDate,
            }),
      );
      return { ok: true };
    } catch {
      return { ok: false, message: "تعذر إرسال ردك، حاول مرة أخرى." };
    }
  },
};
