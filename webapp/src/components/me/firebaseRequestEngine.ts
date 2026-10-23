// منصة مقاولون — Firebase's project composer: the form's own writes, moved word for word (W-2k). The project document
// under the customer's askedServices, merged; the warning's one bounded read; and, on an edit that has applicants, the
// notice to everyone who priced the old text.
import { collection, deleteDoc, doc, getDocs, limit as fbLimit, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { requestEdited } from "@/lib/notifications/events";
import { notifyMany } from "@/lib/notifications/send";
import { uploadPublicImage } from "@/lib/uploadImage";
import {
  askedServiceFromJson,
  awaitingReview,
  isOpen as requestIsOpen,
  MAX_REQUEST_IMAGES,
  riyadhStamp,
  type AskedServiceModel,
} from "@/lib/models/askedService";
import { collapse, type RequestEngine, type RequestFields, type RequestOwner, type RequestSaveResult } from "./requestEngine";

const MAX_TRADES = 5;

/** The form's lines for a write the rules refused, and for any other failure. */
export const NOT_YOURS = "لا تملك صلاحية حفظ هذا الطلب.";
export const SAVE_FAILED = "تعذّر الحفظ، حاول مرة أخرى.";

/** The document the form wrote, from its answers, the customer's snapshot and, on an edit, the project it replaces. */
export function requestDocument(f: RequestFields, owner: RequestOwner, stamp: string, existing?: AskedServiceModel) {
  return {
    customerName: owner.name,
    customerImageUrl: owner.imageUrl,
    customerPhone: owner.phone,
    serviceDetails: f.details.trim(),
    date: stamp,
    location: f.city,
    // Written together so they cannot disagree, exactly as the Dart's
    // `toJson` writes them.
    //
    // A NEW project is born `pending` and off every board until an admin
    // passes it — `firestore.rules` refuses any other status on create.
    // An edit to a project the queue has not passed puts it back in the
    // queue, with the old rejection reason cleared: the admin approved,
    // or refused, a particular description, and this is a different one.
    // A project already ON the board stays on it, because by then it has
    // offers against it and a contractor mid-negotiation, and taking it
    // down to re-read a changed sentence costs more than it protects.
    isOpen: existing ? existing.status === "open" : false,
    status: existing
      ? (awaitingReview(existing.status) ? "pending" : existing.status)
      : "pending",
    ...(existing && !awaitingReview(existing.status)
      ? {}
      : { reviewNote: "" }),
    completedAt: existing?.completedAt ?? "",
    applicationsCount: existing?.applicationsCount ?? 0,
    views: existing?.views ?? 0,
    services: f.services.slice(0, MAX_TRADES),
    budgetMin: Number(f.budgetMin) || 0,
    budgetMax: Number(f.budgetMax) || 0,
    images: f.photos.slice(0, MAX_REQUEST_IMAGES).map((p) => p.url),
    inspirationImages: existing?.inspirationImages ?? [],
    isUrgent: f.isUrgent,
    locationUrl: f.locationUrl.trim(),
    projectType: f.typeKey,
    contractScope: f.scope,
    specs: f.specs,
  };
}

/// Tells the applicants the brief they bid on has moved.
///
/// One bounded query plus one write each, which is what `_notifyApplicants`
/// in `user_cubit.dart` spends and for the same reason: an edited request is
/// a material change to something they already committed to, not a cosmetic
/// one. Reserved for exactly that — never attached to a view or a counter.
///
/// Never throws: the edit is saved either way.
async function announceEdit(owner: RequestOwner, stamp: string) {
  try {
    const applicants = await getDocs(
      query(
        collection(db, "users", owner.phone, "askedServices", stamp, "applications"),
        fbLimit(50),
      ),
    );
    await notifyMany(
      applicants.docs.map((d) => d.id),
      requestEdited({ customerName: owner.name, customerPhone: owner.phone, serviceDate: stamp }),
    );
  } catch {
    // A notification that could not be sent is not a reason to report a
    // saved edit as failed.
  }
}

async function write(f: RequestFields, owner: RequestOwner | null, existing?: AskedServiceModel): Promise<RequestSaveResult> {
  // The page hands Firebase's composer the customer's snapshot always; without one there is no customer to write.
  if (!owner) return { ok: false, message: SAVE_FAILED };
  const requests = collection(db, "users", owner.phone, "askedServices");
  const stamp = existing?.date ?? riyadhStamp();
  try {
    await setDoc(
      doc(requests, stamp),
      requestDocument(f, owner, stamp, existing),
      // A merge, never a replace: the counters and the lifecycle are carried
      // from the loaded copy, and a full overwrite from a stale one would
      // rewind them. It also leaves any field a newer build wrote in place.
      { merge: true },
    );
    // Everyone who already priced an offer against the old text.
    //
    // Only on an EDIT — a new request is fanned out to matching contractors
    // by `onAskedServiceCreated`, server-side, and announcing it twice would
    // be two notifications for one project. And only when the request has
    // applicants: `applicationsCount` is already on the loaded copy, so the
    // common case (an edit nobody has bid on yet) costs no query at all.
    if (existing && existing.applicationsCount > 0) {
      void announceEdit(owner, stamp);
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error && err.message.includes("permission") ? NOT_YOURS : SAVE_FAILED,
    };
  }
}

export const firebaseRequestEngine: RequestEngine = {
  landing: "/me/requests",
  async upload(file) {
    const { url } = await uploadPublicImage(file);
    return { url, uploadId: null };
  },

  // A warning, never a block — a customer may legitimately want two similar
  // projects (two villas on the same plan), and the site is in no position to
  // tell that from a double submit. One bounded read, on a new request only.
  async similarOpen(details, owner) {
    if (!owner) return false;
    try {
      const recent = await getDocs(
        query(collection(db, "users", owner.phone, "askedServices"),
              orderBy("date", "desc"), fbLimit(10)),
      );
      const mine = collapse(details);
      // Through the model rather than reading `isOpen` raw: `status` is the
      // field that carries the lifecycle, and a request closed as
      // `inProgress` or `completed` is not one to warn about.
      return recent.docs.some((d) => {
        const v = d.data() as Record<string, unknown>;
        const parsed = askedServiceFromJson(v, { id: d.id });
        return requestIsOpen(parsed) && collapse(parsed.serviceDetails) === mine;
      });
    } catch {
      // A guard that could not run is not a reason to refuse the publish.
      return false;
    }
  },

  publish: (fields, owner) => write(fields, owner),
  save: (existing, fields, owner) => write(fields, owner, existing),

  // The list's two writes, moved from MyRequestActions word for word (W-2n): the client SDK against firestore.rules.
  // Close and reopen write `status` and `isOpen` together — `isOpen` is the field the board's `where` reads, and two
  // writes that could disagree are how a project closes on one screen and stays listed on every other.
  async setOpen(project, open) {
    try {
      await updateDoc(doc(db, "users", project.phone, "askedServices", project.id), { status: open ? "open" : "closed", isOpen: open });
      return { ok: true };
    } catch {
      return { ok: false, message: "تعذر تحديث حالة المشروع" };
    }
  },

  // The `askedServices` rule's `isOwner(phone) || isModerator()`.
  async withdraw(project) {
    try {
      await deleteDoc(doc(db, "users", project.phone, "askedServices", project.id));
      return { ok: true };
    } catch {
      return { ok: false, message: "تعذر حذف المشروع" };
    }
  },
};
