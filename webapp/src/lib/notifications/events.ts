// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Every notification **the website** can send, in one place.
 *
 * The port of `mobile-app/lib/data/notifications/notification_events.dart`, and
 * that file is still the canonical catalogue: it holds the answer to "what does
 * مقاولون notify people about?" for the whole product, including the events
 * only the phone can raise today. This one holds the subset the browser reaches,
 * with **byte-identical Arabic copy** — the same event must not be phrased two
 * ways depending on which front end the actor happened to use.
 *
 * ## KEEP IN SYNC WITH THE DART
 *
 * Copy that drifts is the failure this file exists to prevent. If a title or
 * body changes on one side, change it on the other in the same commit. The
 * helpers below (`name`, `excerpt`, `riyals`) are ported line for line for the
 * same reason — a different truncation length is a different notification.
 *
 * ## What is deliberately NOT here
 *
 * Events written by the Admin SDK, which fire for both front ends already and
 * whose copy would become a *third* copy to keep in step:
 *
 *   `matchingRequest`   → `onAskedServiceCreated`  (a published project fans out)
 *   `newRating`         → `onReviewWritten`
 *   `propertyApproved`  → `onPropertyDecided`
 *   `propertyRejected`  → `onPropertyDecided`
 *   `listingApproved`   → `onListingDecided`
 *   `listingRejected`   → `onListingDecided`
 *   a chat message      → `onChatMessageCreated` (pushes without an inbox row)
 *
 * Nothing on this side should ever compose those.
 *
 * ## How one of these becomes a notification
 *
 * `notify` / `notifyMany` in `./send` write one document into
 * `users/{phone}/notifications`, and the `onNotificationCreated` Cloud Function
 * fans the same title and body out to that account's registered devices —
 * Android and iOS alike. A caller never touches a device token or FCM.
 *
 * The type is inert data on purpose: constructing an event costs nothing, so a
 * call site cannot accidentally spend a write by building one.
 */

/** The wire values `firestore.rules` admits, and the enum in
 *  `lib/data/models/notification_model.dart` — KEEP ALL THREE IN SYNC. */
export type NotificationWireType =
  | "newRating"
  | "newComment"
  | "serviceRequested"
  | "matchingProject"
  | "goodInterest"
  | "applicationUpdate"
  | "requestUpdate"
  | "contactRequest"
  | "newMessage"
  | "sponsoredAdUpdate"
  | "propertyUpdate"
  | "listingUpdate"
  | "system";

/** Which collection a tap resolves through. `chat` is push-only and never
 *  stored, so it is absent here. */
export type NotificationTargetType =
  | "worker"
  | "good"
  | "request"
  | "sponsoredAd"
  | "property"
  | "listing";

/** One notification, fully composed and ready to write. */
export interface NotificationEvent {
  type: NotificationWireType;
  title: string;
  body: string;
  targetId?: string | null;
  targetType?: NotificationTargetType | null;
  /** Whose action this announces. `null` only for a decision nobody is the
   *  actor of — a moderator's verdict. This is what lets a block suppress both
   *  the push and the inbox row, and what `firestore.rules` pins to the
   *  session. */
  actorPhone?: string | null;
}

/** The `'{ownerPhone}/{date}'` id used by `good` and `request` targets.
 *  Mirrors `NotificationTarget.compose`. */
export const composeTarget = (ownerPhone: string, date: string): string =>
  `${ownerPhone}/${date}`;

/** Shown in place of a name for a user the acting screen could not identify. */
const SOMEONE = "أحد المستخدمين";

const name = (raw: string | null | undefined): string => {
  const trimmed = (raw ?? "").trim();
  return trimmed === "" ? SOMEONE : trimmed;
};

/** Keeps a body readable on a lock screen, where anything past roughly this
 *  length is truncated by the OS anyway. */
const excerpt = (raw: string, max = 60): string => {
  const trimmed = (raw ?? "").trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max)}...`;
};

/** An amount as it reads in a notification body: '420,000 ريال'. */
const riyals = (amount: number): string => {
  const digits = Math.abs(Math.round(amount)).toString();
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ",";
    out += digits[i];
  }
  return `${out} ريال`;
};

// ===========================================================================
// Contractor profile
// ===========================================================================

/** A contractor answered a review somebody left them. → the reviewer. */
export const reviewReplied = (a: {
  contractorName: string;
  contractorPhone: string;
  reply: string;
}): NotificationEvent => ({
  type: "newComment",
  title: "رد على تقييمك",
  body: `${name(a.contractorName)}: ${excerpt(a.reply)}`,
  targetId: a.contractorPhone,
  targetType: "worker",
  actorPhone: a.contractorPhone,
});

/** Somebody opened call or WhatsApp on a contractor's profile. → the
 *  contractor.
 *
 *  The site cannot know whether the call was actually placed — only that the
 *  dialler was opened — so the copy claims no more than that. */
export const contractorContacted = (a: {
  customerName: string;
  customerPhone: string;
  workerPhone: string;
}): NotificationEvent => ({
  type: "contactRequest",
  title: "تواصل جديد",
  body: `${name(a.customerName)} فتح تواصلًا معك من خلال ملفك في مقاولون`,
  targetId: a.workerPhone,
  targetType: "worker",
  actorPhone: a.customerPhone,
});

// ===========================================================================
// Goods marketplace
// ===========================================================================

/** Somebody opened call or WhatsApp on a good. → the good's owner. */
export const goodInterest = (a: {
  interestedName: string;
  interestedPhone: string;
  goodName: string;
  ownerPhone: string;
  goodDate: string;
}): NotificationEvent => ({
  type: "goodInterest",
  title: "مهتم بمنتجك",
  body:
    `${name(a.interestedName)} مهتم بـ "${excerpt(a.goodName, 40)}" ` +
    "وتواصل معك بشأنه",
  targetId: composeTarget(a.ownerPhone, a.goodDate),
  targetType: "good",
  actorPhone: a.interestedPhone,
});

// ===========================================================================
// Service requests and applications
// ===========================================================================

/** A contractor applied to a request. → the customer who posted it.
 *
 *  `price` is the quoted total, or `0` when the job was priced after a site
 *  visit. A figure on the lock screen is the difference between a notification
 *  the customer opens now and one they open later. */
export const applicationFiled = (a: {
  contractorName: string;
  contractorPhone: string;
  customerPhone: string;
  serviceDate: string;
  price?: number;
}): NotificationEvent => ({
  type: "serviceRequested",
  title: "عرض جديد على طلبك",
  body:
    (a.price ?? 0) > 0
      ? `${name(a.contractorName)} قدّم عرضًا بـ ${riyals(a.price!)} على طلبك`
      : `${name(a.contractorName)} قدّم عرضًا على طلبك، اطّلع عليه الآن`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.contractorPhone,
});

/** The customer accepted an application. → the contractor who filed it. */
export const applicationApproved = (a: {
  customerName: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "applicationUpdate",
  title: "تم قبول عرضك",
  body: `${name(a.customerName)} قبل عرضك، يمكنك الآن التواصل معه مباشرة`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.customerPhone,
});

/** The customer rejected an application. → the contractor who filed it. */
export const applicationRejected = (a: {
  customerName: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "applicationUpdate",
  title: "لم يتم قبول عرضك",
  body: `اعتذر ${name(a.customerName)} عن عرضك على هذا الطلب`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.customerPhone,
});

/** A contractor took their offer back. → the customer considering it.
 *
 *  Worth a push: the customer may have been about to accept this price, and
 *  finding out by refreshing a list is how a marketplace loses their trust. */
export const offerWithdrawn = (a: {
  contractorName: string;
  contractorPhone: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "applicationUpdate",
  title: "تم سحب أحد العروض",
  body: `سحب ${name(a.contractorName)} عرضه على طلبك`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.contractorPhone,
});

/** One side put a number back to the other. → the side that now owes a reply. */
export const counterOfferProposed = (a: {
  byName: string;
  byPhone: string;
  customerPhone: string;
  serviceDate: string;
  price: number;
}): NotificationEvent => ({
  type: "applicationUpdate",
  title: "عرض مقابل جديد",
  body:
    a.price > 0
      ? `${name(a.byName)} يقترح ${Math.round(a.price)} ريال`
      : `${name(a.byName)} ردّ على العرض`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.byPhone,
});

/** The exchange ended. → the other side. */
export const counterOfferSettled = (a: {
  accepted: boolean;
  byName: string;
  byPhone: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "applicationUpdate",
  title: a.accepted ? "تم قبول العرض المقابل" : "تم رفض العرض المقابل",
  body: a.accepted
    ? `${name(a.byName)} وافق على السعر المقترح`
    : `${name(a.byName)} لم يوافق على السعر المقترح`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.byPhone,
});

/** The customer edited a request's details. → everyone who applied to it.
 *
 *  Applicants priced their offer against the old text, so this is a material
 *  change to something they already committed to, not a cosmetic edit. */
export const requestEdited = (a: {
  customerName: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "requestUpdate",
  title: "تم تعديل تفاصيل الطلب",
  body:
    `عدّل ${name(a.customerName)} تفاصيل الطلب الذي قدّمت عليه، ` +
    "راجع العرض الذي أرسلته",
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.customerPhone,
});

/**
 * The customer confirmed the project is finished. → the contractor.
 *
 * Ported from `NotificationEvents.projectCompleted` in
 * `notification_events.dart`, wording included: the app has sent this since
 * completion existed, and the site had no way to complete anything at all.
 */
export const projectCompleted = (a: {
  customerName: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "requestUpdate",
  title: "تم إنجاز المشروع",
  body:
    `أكد ${name(a.customerName)} إنجاز المشروع الذي عملت عليه، ` +
    "وأضيف إلى أعمالك المنجزة",
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.customerPhone,
});

// ===========================================================================
// Staged payment plan
// ===========================================================================

/** The customer drafted or re-drafted the plan. → the contractor. */
export const planProposed = (a: {
  isFirstDraft: boolean;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "serviceRequested",
  title: "خطة دفعات جديدة",
  body: a.isFirstDraft
    ? "أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك"
    : "تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى",
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.customerPhone,
});

/** The contractor accepted the plan. → the customer. */
export const planAccepted = (a: {
  contractorName: string;
  contractorPhone: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "serviceRequested",
  title: "تمت الموافقة على الخطة",
  body: `${name(a.contractorName)} وافق على خطة المراحل والدفعات`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.contractorPhone,
});

/** The contractor finished a stage. → the customer, who has to sign it off. */
export const stageSubmitted = (a: {
  stageTitle: string;
  contractorPhone: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "serviceRequested",
  title: "مرحلة بانتظار الاعتماد",
  body:
    `أنهى المقاول مرحلة "${excerpt(a.stageTitle, 40)}" ` + "وبانتظار اعتمادك",
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.contractorPhone,
});

/** The customer signed a stage off. → the contractor. */
export const stageApproved = (a: {
  stageTitle: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "serviceRequested",
  title: "تم اعتماد المرحلة",
  body: `اعتمد العميل مرحلة "${excerpt(a.stageTitle, 40)}"`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.customerPhone,
});

/** The customer confirmed a stage payment. → the contractor. */
export const stagePaid = (a: {
  stageTitle: string;
  customerPhone: string;
  serviceDate: string;
}): NotificationEvent => ({
  type: "serviceRequested",
  title: "تم تأكيد السداد",
  body: `أكد العميل سداد دفعة مرحلة "${excerpt(a.stageTitle, 40)}"`,
  targetId: composeTarget(a.customerPhone, a.serviceDate),
  targetType: "request",
  actorPhone: a.customerPhone,
});

// ===========================================================================
// Sponsored announcements
// ===========================================================================

/** Somebody published an announcement and it is waiting for a decision.
 *  → every admin in `MODERATOR_PHONES`.
 *
 *  The queue is the whole reason the review step is survivable: without this an
 *  admin has to *remember* to open the panel, and an announcement published on
 *  a Friday sits unseen until they do — which, from the author's side, is
 *  indistinguishable from a refusal. */
export const sponsoredAdSubmitted = (a: {
  adId: string;
  title: string;
  publisherName: string;
  publisherPhone: string;
}): NotificationEvent => ({
  type: "sponsoredAdUpdate",
  title: "إعلان جديد بانتظار المراجعة",
  body: `${name(a.publisherName)}: "${excerpt(a.title, 40)}"`,
  targetId: a.adId,
  targetType: "sponsoredAd",
  actorPhone: a.publisherPhone,
});

/** An admin let an announcement through. → its author. */
export const sponsoredAdApproved = (a: {
  adId: string;
  title: string;
}): NotificationEvent => ({
  type: "sponsoredAdUpdate",
  title: "تم نشر إعلانك",
  body: `إعلانك "${excerpt(a.title, 40)}" ظاهر الآن في أعلى الصفحة الرئيسية`,
  targetId: a.adId,
  targetType: "sponsoredAd",
});

/** An admin refused an announcement. → its author, with the reason.
 *
 *  The reason is in the body rather than only on the ad's own screen: a refusal
 *  the author has to go looking for reads as the app having eaten their post,
 *  and the note is the only thing that tells them what to change. */
export const sponsoredAdRejected = (a: {
  adId: string;
  title: string;
  reason?: string;
}): NotificationEvent => {
  const note = (a.reason ?? "").trim();
  return {
    type: "sponsoredAdUpdate",
    title: "لم يتم نشر إعلانك",
    body:
      note === ""
        ? `إعلانك "${excerpt(a.title, 40)}" لم يُقبل. يمكنك تعديله وإعادة إرساله`
        : `إعلانك "${excerpt(a.title, 30)}": ${excerpt(note, 80)}`,
    targetId: a.adId,
    targetType: "sponsoredAd",
  };
};

// ===========================================================================
// Property listings
// ===========================================================================

/** Somebody submitted a property listing and it is waiting for a decision.
 *  → every admin. Same doorbell, same reason, as `sponsoredAdSubmitted`.
 *
 *  The *decision* on it is sent by `onPropertyDecided`, server-side, so only
 *  this half of the property flow lives here. */
export const propertySubmitted = (a: {
  propertyId: string;
  title: string;
  ownerName: string;
  ownerPhone: string;
}): NotificationEvent => ({
  type: "propertyUpdate",
  title: "عقار جديد بانتظار المراجعة",
  body: `${name(a.ownerName)}: "${excerpt(a.title, 40)}"`,
  targetId: a.propertyId,
  targetType: "property",
  actorPhone: a.ownerPhone,
});

// ===========================================================================
// Marketplace listings
// ===========================================================================

/** Somebody submitted a listing to سوق المواد والمعدات and it is waiting for a
 *  decision. → every admin. The decision is `onListingDecided`'s. */
export const listingSubmitted = (a: {
  listingId: string;
  title: string;
  ownerName: string;
  ownerPhone: string;
}): NotificationEvent => ({
  type: "listingUpdate",
  title: "عرض جديد بانتظار المراجعة",
  body: `${name(a.ownerName)}: "${excerpt(a.title, 40)}"`,
  targetId: a.listingId,
  targetType: "listing",
  actorPhone: a.ownerPhone,
});

// ===========================================================================
// Account
// ===========================================================================

/** First entry after an account is created. → the new user, once.
 *
 *  The only event a user receives about their own action, and it earns that: it
 *  is what proves to them that notifications work at all. */
export const welcome = (a: {
  name: string;
  isCustomer: boolean;
}): NotificationEvent => ({
  type: "system",
  title: `أهلًا بك في مقاولون، ${name(a.name)}`,
  body: a.isCustomer
    ? "انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم"
    : "أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك",
});
