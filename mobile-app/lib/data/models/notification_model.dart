// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

import '../api/saved_remote.dart' show isApiId;
import 'json_parsing.dart';

/// The kinds of event that can land in a user's inbox.
///
/// Carried as the plain wire string (`'newRating'`, ...) rather than as an
/// index — by the API as by the Firestore documents before it — so re-ordering
/// this enum can never re-label rows that already exist.
enum NotificationType {
  newRating,
  newComment,
  serviceRequested,

  /// A newly published project that matches a contractor's trades, fanned out
  /// by `onAskedServiceCreated` to everyone in the matching trades.
  ///
  /// Its own type rather than [serviceRequested], which is what it used to be
  /// written as, and the distinction is the whole point of the
  /// `matchingProjects` switch in notification settings. That switch is first
  /// in the list and exists to make a busy trade survivable — one published
  /// project notifies every contractor (0392; it was up to 25) — but while this shared a type with
  /// stage moves, plan proposals and bid invitations there was no way for
  /// `channelFor` to route it separately, so the switch mapped to nothing and
  /// turning it off changed nothing at all.
  ///
  /// Splitting the type is what lets the two be told apart, so muting new
  /// projects can never cost somebody a stage approval. Documents written
  /// before this existed carry `serviceRequested` and stay grouped with work in
  /// flight; that is the safe direction, and they age out of the inbox.
  matchingProject,

  goodInterest,

  /// A contractor's application was accepted or rejected by the customer.
  applicationUpdate,

  /// A request somebody applied to changed under them - closed, reopened,
  /// edited or withdrawn.
  requestUpdate,

  /// Somebody tapped call or WhatsApp on a profile or a good, i.e. a lead.
  contactRequest,

  /// A chat message. Delivered as push only (see the class doc below); the enum
  /// entry exists so a push payload can name its own kind and the client can
  /// route a tap on it.
  newMessage,

  /// An admin decided on a sponsored announcement — let it through, or refused
  /// it — or one was submitted and is waiting for an admin to look.
  ///
  /// Its own type rather than [system] because it is the only notification in
  /// the catalogue that deep-links to an announcement, and because a refusal is
  /// the one place a user is ever told *why* something of theirs was taken
  /// down. Folding it into `system` would leave both the routing and the reason
  /// indistinguishable from a welcome message.
  ///
  /// The administration's DECISION on an announcement is written as [moderation] now; this type keeps the owner's own moments,
  /// and every row written before the switch.
  sponsoredAdUpdate,

  /// Everything about one of your own property listings — submitted, approved,
  /// rejected — and the notice an admin gets that one is waiting for review.
  ///
  /// The administration's DECISION on it (approved, rejected) is written as [moderation] now; this type keeps the owner's own
  /// moments, and every row written before the switch.
  propertyUpdate,

  /// The same three moments for a سوق المواد والمعدات listing.
  ///
  /// Its own type rather than [goodInterest], which is a *lead* on somebody
  /// else's item and belongs to a different settings channel: a decision on
  /// something of yours is not a buyer knocking. `onListingDecided` in
  /// `backend/functions/index.js` writes this literal string — the two have to move
  /// together.
  ///
  /// The administration's DECISION on a listing is written as [moderation] now; this type keeps the owner's own moments, and
  /// every row written before the switch.
  listingUpdate,

  system,

  // THE PROPERTY DEAL (S-A, migrations 0395/0396; owner, 10 Nov 2026). The server writes all four, person to person, and they
  // are in the database's enum after the thirteen above, in this order. They are NOT in `firestore.rules`: nothing on Firestore
  // creates them, so the client-write allowlist stays as narrow as it was. An older build that does not know them draws a
  // generic notice ([notificationTypeFromWire]).

  /// The publisher says «تم الاتفاق مع فلان»: the person named is asked «هل أخذت هذا العقار؟». Opens the conversation (14 Nov
  /// 2026; the chats list before).
  dealProposed,

  /// The person named said yes: the ad is closed and the publisher may be rated. Opens the conversation (14 Nov 2026; the ad
  /// before).
  dealConfirmed,

  /// The person named said no: the ad stands. Opens the conversation (14 Nov 2026; the ad before).
  dealDeclined,

  /// The person named rated the publisher (S-B: `property_review_write` writes it when the rating is made). Opens the ratings page
  /// (0410) on that rating, with the box to answer it (0458; [NotificationTarget.namesARating]).
  propertyRated,

  // THE ADMINISTRATION (owner, 11 Nov 2026: a moderator's notices "always show"). Appended LAST: the database enum and this one are
  // held equal, values and order, by backend/db/test/0015_enums.test.mjs, which reads this file and stops at the first closing
  // brace, so no brace may appear in a comment inside this enum.

  /// An administration decision about the person it is told to: a report taken down or put back (to the owner and to the
  /// reporter), a review removed or restored (to its writer and to the account it is about), a project or an announcement
  /// approved or turned down, a verification, a complaint's decision and steps, a suspension that ended. Its own type because the
  /// mute is per TYPE: a person who switched «تحديثات أعمالك وعروضك» off must still learn that a moderator took something of theirs
  /// down. Fixed ON like the messages ([NotificationChannel.moderation], canMute false), so K2's `muted=` never names it and the
  /// badge always counts it. The writers now write it, and a row written before keeps the type it was written
  /// with. The moderators' own doorbells are NOT this type: they stay [system].
  moderation,

  /// A project's milestones, agreed in its chat (0481; the owner, 17–18 Nov 2026): the other side proposed a milestone, asked
  /// to change, remove or confirm one, or to close the project, or answered or withdrew what you asked. The tap opens the chat
  /// (target `chat`), where each step is a card. On the messages' channel: a request is a person waiting on your answer.
  projectMilestone,
}

/// Wire encoding for [NotificationType].
extension NotificationTypeWire on NotificationType {
  String get wire {
    switch (this) {
      case NotificationType.newRating:
        return 'newRating';
      case NotificationType.newComment:
        return 'newComment';
      case NotificationType.serviceRequested:
        return 'serviceRequested';
      case NotificationType.matchingProject:
        return 'matchingProject';
      case NotificationType.goodInterest:
        return 'goodInterest';
      case NotificationType.applicationUpdate:
        return 'applicationUpdate';
      case NotificationType.requestUpdate:
        return 'requestUpdate';
      case NotificationType.contactRequest:
        return 'contactRequest';
      case NotificationType.newMessage:
        return 'newMessage';
      case NotificationType.sponsoredAdUpdate:
        return 'sponsoredAdUpdate';
      case NotificationType.propertyUpdate:
        return 'propertyUpdate';
      case NotificationType.listingUpdate:
        return 'listingUpdate';
      case NotificationType.system:
        return 'system';
      case NotificationType.dealProposed:
        return 'dealProposed';
      case NotificationType.dealConfirmed:
        return 'dealConfirmed';
      case NotificationType.dealDeclined:
        return 'dealDeclined';
      case NotificationType.propertyRated:
        return 'propertyRated';
      case NotificationType.moderation:
        return 'moderation';
      case NotificationType.projectMilestone:
        return 'projectMilestone';
    }
  }
}

/// Parses a stored `type`, falling back to [NotificationType.system].
///
/// A document written by a newer build (or a hand-edited one in the console)
/// must never take the inbox down: an unknown type simply renders as a generic
/// system notice.
NotificationType notificationTypeFromWire(dynamic value) {
  final String wire = asString(value);
  for (final NotificationType type in NotificationType.values) {
    if (type.wire == wire) return type;
  }
  return NotificationType.system;
}

/// The `targetType` values understood by the inbox's tap handler.
///
/// [targetId] conventions, one per target type:
///
/// * [worker]  - the contractor's phone, e.g. `+9665...`.
/// * [good]    - `'{ownerPhone}/{goodDate}'`; `goodDate` is the good document's
///   id (goods are stored at `users/{phone}/goods/{date}`).
/// * [request] - `'{customerPhone}/{askedServiceDate}'`, same shape as [good].
///
/// The composite form keeps deep-linking to exactly **one** document read: the
/// full path is already known, so no collection-group lookup is needed.
class NotificationTarget {
  const NotificationTarget._();

  static const String worker = 'worker';
  static const String good = 'good';
  static const String request = 'request';

  /// A conversation; [targetId] is its id, the API's.
  ///
  /// Carried by a chat MESSAGE's push, which writes no inbox row (see
  /// [NotificationModel]), and — since the owner's 14 Nov 2026 answer, «every
  /// notifcation should redirect to the exact location» — by the inbox rows
  /// and pushes of the notices about a conversation: a deal proposed,
  /// confirmed or declined, a proposal withdrawn or voided, a chat closed or
  /// opened again with its advert, a reply to a rating. A row's tap and a
  /// push's open that conversation. A push is a message or a notice by its
  /// type, never by this target alone (`isChatMessagePush`, push_service.dart).
  static const String chat = 'chat';

  /// A sponsored announcement; [targetId] is the `sponsoredAds/{id}` document
  /// id on its own.
  ///
  /// Not [compose]d, unlike [good] and [request]. Those two live under their
  /// owner's account and cannot be reached without knowing whose subtree to
  /// look in; announcements are a top-level collection, so the id alone is the
  /// full path and there is no second half to carry.
  static const String sponsoredAd = 'sponsoredAd';

  /// A property listing; [targetId] is the `properties/{id}` document id —
  /// bare, not composed, because the collection is top-level exactly like
  /// [sponsoredAd].
  static const String property = 'property';

  /// A marketplace listing; [targetId] is the `listings/{id}` document id,
  /// bare like [property].
  ///
  /// Distinct from [good], whose id is a [compose]d `'{ownerPhone}/{date}'`
  /// because the old goods lived under their owner's account. Notifications
  /// written before the migration still carry that shape, and the tap handler
  /// resolves them through `legacySlug` rather than rewriting the inbox.
  static const String listing = 'listing';

  // TAP GAP (the owner, 7 Nov 2026: "pressing any notification on the bell inside the app should
  // redirect the user to the linked page"): a notice about a place rather than one item names it
  // with no id. A moderator's digest or «بلاغ جديد» opens that queue; the welcome opens the reader's
  // own account. The server's names (main2's notification_target values).
  static const String propertyQueue = 'propertyQueue';
  static const String listingQueue = 'listingQueue';
  static const String adQueue = 'adQueue';
  static const String reportQueue = 'reportQueue';
  static const String projectQueue = 'projectQueue';
  static const String verificationQueue = 'verificationQueue';
  static const String complaintQueue = 'complaintQueue';
  static const String account = 'account';

  /// One complaint, by its case id: its page shows a party the case's number, status and dates
  /// (TAP GAP part 2). An item target: it opens nothing without its id.
  static const String complaint = 'complaint';

  /// The moderator's queues among the targets: each opens only for a listed moderator.
  static const Set<String> queues = <String>{
    propertyQueue,
    listingQueue,
    adQueue,
    reportQueue,
    projectQueue,
    verificationQueue,
    complaintQueue,
  };

  // NOTIFY-ALL C (main2's 0377): a takedown hides the row, and a hidden row's own page answers
  // nothing, so its notice opens the owner's own list instead. Unlike the queues these open for
  // anyone signed in: each is the reader's own.
  static const String myProperties = 'myProperties';
  static const String myListings = 'myListings';
  static const String myAds = 'myAds';
  static const String myRequests = 'myRequests';
  static const String myPortfolio = 'myPortfolio';
  static const String myChats = 'myChats';

  /// «مغلقة» on the chats page (0446): the notice that a chat closed with its listing, «تم إغلاق الإعلان» / «تم إغلاق المشروع»
  /// (0447; the owner, 13 Nov 2026: «closed means the lisiting is closed»). Its tap opens the chats page on «مغلقة» (B6).
  static const String myClosedChats = 'myClosedChats';

  /// The page of every rating the reader was given, of all three kinds (S-R; owner, 12 Nov 2026): a notice of a rating opens it, as
  /// the rating card on the profile does. The reader's own, so it needs no id and opens for anyone signed in. A notice written since
  /// 0458 carries the rating's id as well ([namesARating]): the page opens on that rating, with the box to answer it.
  static const String ratings = 'ratings';

  /// «عروضي», every offer the contractor filed (0451; the owner, 14 Nov 2026: «every notifcation should redirect to the exact
  /// location»): where a notice to a contractor opens when it is about the offers rather than one project's page, which may be
  /// gone — a project they quoted on hidden, closed or deleted, «عادت الطلبات» (several projects back at once), the other
  /// party away or back. Its tap opens «عروضي» as «حسابي» opens it. The reader's own, so it needs no id and opens for anyone
  /// signed in.
  static const String myOffers = 'myOffers';

  /// A rating the reader GAVE, by its id, the API's (0459/0460; the owner, 15 Nov 2026: «… and when reply push a notifcation to the
  /// one who got replied»): the notice that the person they rated replied, «رد على تقييمك». Its tap opens that person's ratings page,
  /// read only, on the rating, with the reply under it (the profile door `rated`, which answers the rating's rater alone). An item
  /// target: it opens nothing without its id.
  static const String ratingGiven = 'ratingGiven';

  /// The reader's own lists among the targets.
  static const Set<String> mine = <String>{
    myProperties, myListings, myAds, myRequests, myPortfolio, myChats, myClosedChats, ratings, myOffers,
  };

  /// The targets that need no id: the page is the place itself.
  static const Set<String> withoutId = <String>{...queues, account, ...mine};

  /// The content kinds a notice can be about — as against a place, which needs no id. The site's
  /// CONTENT_KINDS (notification.ts).
  static const Set<String> content = <String>{worker, good, request, sponsoredAd, property, listing};

  /// G9 (owner, 6 Nov: the old app's gaps closed): a Firebase-era notice whose item never reached
  /// the new backend — K1/K3 send its kind with no id (core's notifications.ts). A tap says
  /// «لم يعد هذا العنصر متاحًا», as the site does.
  static bool gone(String? targetType, String? targetId) =>
      targetType != null && content.contains(targetType) && (targetId == null || targetId.isEmpty);

  /// Whether [targetType] with [targetId] is a notice of ONE rating the reader was given (0458; the owner, 15 Nov 2026: «when a user
  /// get a rating show them a notifcation and a banner with reply to this notifcation»): the ratings place with the rating's id, the
  /// API's. Its row and its banner offer «رد», and every tap on it opens the rating with the box to answer it. A ratings notice with
  /// no id (one written before 0458) opens the page alone.
  static bool namesARating(String? targetType, String? targetId) =>
      targetType == ratings && targetId != null && isApiId(targetId);

  /// Whether [targetType] with [targetId] names something a tap can open.
  static bool opens(String? targetType, String? targetId) =>
      targetType != null &&
      targetType.isNotEmpty &&
      (withoutId.contains(targetType) || (targetId != null && targetId.isNotEmpty));

  /// Builds the `'{ownerPhone}/{date}'` id used by [good] and [request].
  static String compose(String ownerPhone, String date) => '$ownerPhone/$date';

  /// Splits a [compose]d id back into its two halves, or `null` when the stored
  /// value does not have that shape.
  static NotificationTargetPath? split(String? targetId) {
    if (targetId == null) return null;
    final int separator = targetId.lastIndexOf('/');
    if (separator <= 0 || separator == targetId.length - 1) return null;
    return NotificationTargetPath(
      ownerPhone: targetId.substring(0, separator),
      date: targetId.substring(separator + 1),
    );
  }
}

/// The two halves of a [NotificationTarget.compose]d id.
class NotificationTargetPath {
  final String ownerPhone;
  final String date;

  const NotificationTargetPath({required this.ownerPhone, required this.date});
}

/// One entry of the signed-in user's inbox (K1).
///
/// A row here is both the in-app inbox entry **and** the trigger for push
/// delivery: the API's worker turns every `notification.created` event into a
/// push to the recipient's registered devices over FCM v1 (`push_job`,
/// backend/api's worker.ts).
///
/// That is the whole contract, and it is what makes "every event notifies"
/// cheap to hold true: the server writes the row in the act it announces, and
/// the app never touches a device token, an API key, or the network to notify.
/// Nothing on the client may post to FCM directly - the old build shipped a
/// hard-coded server key inside the APK and posted to
/// `https://fcm.googleapis.com/fcm/send`, an endpoint decommissioned in June
/// 2024 and a key that was never safe to ship.
///
/// The one deliberate exception is chat: messages push straight from
/// `onChatMessageCreated` without writing here, because a thread already has
/// its own unread counter and one inbox document per message would double the
/// write cost of sending a message and bury every other notification. A notice
/// ABOUT a conversation — a deal's, a chat closed with its advert — is a row
/// like any other, and names the conversation ([NotificationTarget.chat]).
class NotificationModel {
  /// The notice's id. Empty only for a model that has not been written yet.
  final String id;
  final NotificationType type;
  final String title;
  final String body;
  final bool read;
  final DateTime createdAt;

  /// Identifies what tapping this notification should open. See
  /// [NotificationTarget] for the encoding.
  final String? targetId;
  final String? targetType;

  /// The OFFER a notice about an offer is about (B1's `applicationId` on every round notice, B4's on «حدد السعر» and «تحديث
  /// التفاصيل»; `targetId` stays the project), or null for every other notice and every row an older server wrote. The offers
  /// list a tap opens scrolls to it and marks it (offrw B2, plan §13.1 item 15, case CU30).
  final String? applicationId;

  /// Phone of the user whose action caused this, or `null` for a system notice
  /// that nobody triggered (the welcome entry).
  ///
  /// Carried so a block can be honoured. Without it neither side can tell who a
  /// notification came from: `onNotificationCreated` could not decide whether to
  /// suppress the push, and the inbox could not decide whether to draw the row.
  /// A user who blocks somebody and then keeps getting pushes from them has not
  /// been given "a mechanism to block abusive users" in any sense Apple's
  /// Guideline 1.2 review would accept.
  ///
  /// Nullable, and old documents have no field at all — those stay visible,
  /// which is the right default: a notification whose origin is unknown is not
  /// evidence that it came from someone blocked.
  final String? actorPhone;

  const NotificationModel({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.read,
    required this.createdAt,
    this.targetId,
    this.targetType,
    this.applicationId,
    this.actorPhone,
  });

  /// Whether tapping this entry can open anything.
  bool get hasTarget => NotificationTarget.opens(targetType, targetId);

  /// G9: about an item that no longer exists ([NotificationTarget.gone]).
  bool get isGone => NotificationTarget.gone(targetType, targetId);

  /// [id] is passed apart from the body, so it cannot drift from the row the
  /// writes target.
  factory NotificationModel.fromJson(Map e, {required String id}) {
    return NotificationModel(
      id: id,
      type: notificationTypeFromWire(e['type']),
      title: asString(e['title']),
      body: asString(e['body']),
      read: asBool(e['read']),
      createdAt: parseNotificationDate(e['createdAt']),
      targetId: _asNullableString(e['targetId']),
      targetType: _asNullableString(e['targetType']),
      applicationId: _asNullableString(e['applicationId']),
      actorPhone: _asNullableString(e['actorPhone']),
    );
  }

  NotificationModel copyWith({
    String? id,
    bool? read,
  }) {
    return NotificationModel(
      id: id ?? this.id,
      type: type,
      title: title,
      body: body,
      read: read ?? this.read,
      createdAt: createdAt,
      targetId: targetId,
      targetType: targetType,
      applicationId: applicationId,
      actorPhone: actorPhone,
    );
  }
}

/// `null` for absent/blank values, so the UI can tell "no deep link" from "".
String? _asNullableString(dynamic value) {
  if (value == null) return null;
  final String result = asString(value);
  return result.isEmpty ? null : result;
}

/// Reads a stored `createdAt` in every shape production may hold.
///
/// The API sends an ISO string; epoch numbers are read too. Falling back to
/// "now" keeps an unreadable entry at the top of the newest-first list instead
/// of dropping it into 1970.
DateTime parseNotificationDate(dynamic value, {DateTime? fallback}) {
  if (value is DateTime) return value;
  if (value is num && value.isFinite) {
    final int raw = value.toInt();
    // 1e11 milliseconds is March 1973: anything smaller is far too old to be a
    // millisecond epoch written by this app, so read it as seconds instead.
    return DateTime.fromMillisecondsSinceEpoch(
      raw.abs() < 100000000000 ? raw * 1000 : raw,
    );
  }
  if (value is String) {
    final DateTime? parsed = DateTime.tryParse(value.trim());
    if (parsed != null) return parsed;
  }
  return fallback ?? DateTime.now();
}
