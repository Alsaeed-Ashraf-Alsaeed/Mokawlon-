// منصة مقاولون — Firebase's customer offers: the components' own writes, moved word for word (W-2o). The client SDK
// against firestore.rules, each offer at users/{customer}/askedServices/{date}/applications/{contractorPhone}, and the
// notices the app writes from the phone written here, after the record and never before.
import { arrayUnion, doc, setDoc, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { clampRoundNote } from "@/lib/models/application";
import { riyadhStamp } from "@/lib/models/askedService";
import { applicationApproved, applicationRejected, counterOfferProposed, projectCompleted } from "@/lib/notifications/events";
import { notify, notifyMany } from "@/lib/notifications/send";
import type { OffersEngine } from "./offersEngine";

const offerDoc = (customerPhone: string, date: string, contractorPhone: string) =>
  doc(db, "users", customerPhone, "askedServices", date, "applications", contractorPhone);

export const firebaseOffersEngine: OffersEngine = {
  // Accepting is one batch, not three writes: the chosen offer approved, every other live offer rejected, and the
  // project in progress and closed to new offers — three spellings of one decision (`approveApplication` in
  // users_firestore.dart was the same batch, the app's Firebase build, removed in API-ONLY f4894927). The hire record is not written here: `onApplicationApproved` writes it.
  // The winner is told first, the rivals in one batch after, as `approveApplicationFromCubit` does.
  async approve(project, chosen, offers) {
    try {
      const batch = writeBatch(db);
      batch.set(offerDoc(project.customerPhone, project.id, chosen.contractorPhone), { status: "approved" }, { merge: true });
      for (const rival of offers) {
        if (rival.contractorPhone === chosen.contractorPhone) continue;
        if (!rival.contractorPhone) continue;
        // Only live offers are rejected. Re-writing a withdrawn or already rejected offer is a billed write that changes
        // nothing.
        if (rival.status !== "pending") continue;
        batch.set(offerDoc(project.customerPhone, project.id, rival.contractorPhone), { status: "rejected" }, { merge: true });
      }
      batch.set(
        doc(db, "users", project.customerPhone, "askedServices", project.id),
        { status: "inProgress", isOpen: false },
        { merge: true },
      );
      await batch.commit();
    } catch {
      return { ok: false, message: "تعذر قبول العرض. حدّث الصفحة وحاول مرة أخرى." };
    }
    // After the batch, never before: the decision is the record and the notifications are best-effort follow-ons that
    // cannot throw.
    const at = { customerName: project.customerName, customerPhone: project.customerPhone, serviceDate: project.id };
    void notify(chosen.contractorPhone, applicationApproved(at));
    const losers = offers
      .filter((o) => o.contractorPhone && o.contractorPhone !== chosen.contractorPhone && o.status === "pending")
      .map((o) => o.contractorPhone);
    if (losers.length > 0) {
      void notifyMany(losers, applicationRejected(at), { exclude: project.customerPhone });
    }
    return { ok: true };
  },

  async reject(project, offer) {
    try {
      const batch = writeBatch(db);
      batch.set(offerDoc(project.customerPhone, project.id, offer.contractorPhone), { status: "rejected" }, { merge: true });
      await batch.commit();
    } catch {
      return { ok: false, message: "تعذر رفض العرض" };
    }
    void notify(
      offer.contractorPhone,
      applicationRejected({ customerName: project.customerName, customerPhone: project.customerPhone, serviceDate: project.id }),
    );
    return { ok: true };
  },

  // A round never changes `status`, and the price is not written: the stored offer is the contractor's, and a counter is
  // a proposal against it. `arrayUnion` appends without a billed read and cannot lose a round filed in the same second.
  async counter(project, offer, round) {
    try {
      await setDoc(
        offerDoc(project.customerPhone, project.id, offer.contractorPhone),
        {
          rounds: arrayUnion({
            by: "customer",
            kind: "counter",
            price: round.price,
            durationDays: round.durationDays,
            note: clampRoundNote(round.note),
            at: riyadhStamp(),
          }),
          negotiation: "countered",
        },
        { merge: true },
      );
    } catch {
      return { ok: false, message: "تعذر إرسال السعر، حاول مرة أخرى." };
    }
    // The side that now owes a reply is the contractor: the same event and copy as `fileQuoteRound` in user_cubit.dart.
    void notify(
      offer.contractorPhone,
      counterOfferProposed({ byName: offer.customerName, byPhone: project.customerPhone, customerPhone: project.customerPhone, serviceDate: project.id, price: round.price }),
    );
    return { ok: true };
  },

  async setVisit(project, offer, status, visitAt, myPhone) {
    try {
      await setDoc(
        offerDoc(project.customerPhone, project.id, offer.contractorPhone),
        status === "proposed" ? { visitAt: visitAt ?? "", visitStatus: "proposed", visitProposedBy: myPhone } : { visitStatus: status },
        { merge: true },
      );
      return { ok: true };
    } catch {
      return { ok: false, message: "تعذر حفظ الموعد، برجاء المحاولة مرة أخرى" };
    }
  },

  // Ported from `completeAskedServiceFromCubit`, in its order: the status write is the record and goes first and alone;
  // the job credit and the notice are best-effort follow-ons.
  async complete(project, details, contractorPhone) {
    const completedAt = riyadhStamp();
    try {
      await setDoc(
        doc(db, "users", project.customerPhone, "askedServices", project.id),
        { status: "completed", isOpen: false, completedAt },
        { merge: true },
      );
    } catch {
      return { ok: false, message: "تعذر تأكيد الإنجاز، برجاء المحاولة مرة أخرى" };
    }
    if (contractorPhone) {
      // The same stable id the app writes — `{customerPhone}|{serviceDate}` — so a project finished through the app and
      // the site counts once; field for field what `recordCompletedJob` writes.
      try {
        await setDoc(
          doc(db, "users", contractorPhone),
          { jobsDone: arrayUnion({ id: `${project.customerPhone}|${project.id}`, title: details.slice(0, 60), completedAt }) },
          { merge: true },
        );
      } catch {
        // A count that lagged is repaired by the next completion; a thrown error here would strand a finished project.
      }
      void notify(contractorPhone, projectCompleted({ customerName: project.customerName, customerPhone: project.customerPhone, serviceDate: project.id }));
    }
    return { ok: true };
  },
};
