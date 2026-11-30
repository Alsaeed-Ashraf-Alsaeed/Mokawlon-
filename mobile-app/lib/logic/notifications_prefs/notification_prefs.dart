// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';

import '../../data/models/notification_model.dart';

/// One switchable class of notification, as a person would think of it.
///
/// Deliberately coarser than [NotificationType]. The wire enum has many values
/// and several of them are implementation detail — `serviceRequested` alone
/// carries new projects, plan proposals, stage submissions and stage payments.
/// A settings screen listing ten checkboxes with overlapping meanings is a
/// screen nobody finishes reading, so this groups them into the questions
/// somebody actually has an opinion about — and, last, the two that nobody may
/// switch off ([messages] and [moderation]), listed anyway with the reason.
enum NotificationChannel {
  /// New projects. Publishing one tells EVERY contractor (the owner, 10 Nov
  /// 2026): the best fits that it suits their trade, everyone else that it is
  /// new, both as `matchingProject` (migration 0392).
  ///
  /// First in the list because it is the loudest — it now reaches every
  /// contractor — and this is the switch that exists to make that survivable,
  /// for someone in a busy trade or anyone who does not want every project.
  matchingProjects,

  /// Offers, acceptances, rejections, withdrawals, and the moments of your own adverts,
  /// goods, deals and account — anything about work already in flight.
  myWork,

  /// Ratings, comments and contact leads on your profile or your goods.
  reputationAndLeads,

  /// Direct messages.
  messages,

  /// The administration's decisions about you and what is yours — a report, a
  /// review, a project or an announcement, a verification, a complaint, a
  /// suspension (the owner, 11 Nov 2026: a moderator's notices "always show").
  moderation;

  String get label {
    switch (this) {
      case NotificationChannel.matchingProjects:
        return 'مشاريع جديدة';
      case NotificationChannel.myWork:
        return 'تحديثات أعمالك وعروضك';
      case NotificationChannel.reputationAndLeads:
        return 'التقييمات والتعليقات والاهتمام';
      case NotificationChannel.messages:
        return 'الرسائل';
      case NotificationChannel.moderation:
        return 'قرارات الإدارة';
    }
  }

  /// What the row says, as a CONTRACTOR (or a company) reads it. A customer's «تحديثات أعمالك وعروضك» is [descriptionFor].
  ///
  /// Every case is `case NotificationChannel.x:` and `return '...';` with nothing between: the site's test
  /// (notificationPrefsCopy.test.ts) reads this getter by that shape, so a comment inside it, or a sentence with an apostrophe,
  /// makes a row the site's page says disappear from the test.
  String get description {
    switch (this) {
      case NotificationChannel.matchingProjects:
        return 'يصلك إشعار عند نشر أي مشروع جديد على المنصة';
      case NotificationChannel.myWork:
        return 'قبول عروضك أو رفضها، ودعوات تقديم العروض، وتحديثات المشاريع التي قدّمت لها عروضًا، وتحديثات إعلاناتك';
      case NotificationChannel.reputationAndLeads:
        return 'عند تقييمك أو التعليق على ملفك أو الاهتمام بمنتجاتك';
      case NotificationChannel.messages:
        return 'رسائل المحادثات المباشرة';
      case NotificationChannel.moderation:
        return 'قرارات الإدارة في بلاغاتك وإعلاناتك ومشاريعك وتقييماتك وحسابك، وما يجري في الشكاوى التي تخصك';
    }
  }

  /// The rows «إعدادات الإشعارات» draws for a role, in the app's order.
  ///
  /// A customer is never told of a new project (only an account with a contractor profile is: `request_review`, 0392), so the
  /// switch for it is not drawn for him: four rows. A contractor, and a company (a contractor account with a business name), draws
  /// all five. An account on the moderators' list draws the list of its own role. The role is the account's (`wasCustomer`,
  /// set at sign-up and never changed); a page without the account yet draws the customer's list, which is also a guest's.
  ///
  /// Only WHAT IS DRAWN depends on the role. [channelFor] stays pure on the type. Nothing is muted now ([NotificationPrefs], the owner,
  /// 30 Nov 2026): a mute an older build stored for a row a role does not see is kept in storage and ignored, and breaks nothing.
  static List<NotificationChannel> visibleFor({required bool contractor}) => <NotificationChannel>[
        for (final NotificationChannel channel in values)
          if (contractor || channel != NotificationChannel.matchingProjects) channel,
      ];

  /// What the row says for a [contractor] or for a customer. Only [myWork] is by role: a contractor is told of offers he filed and
  /// of projects he applied to, a customer of offers made on his projects. Every other row says [description] to both.
  ///
  /// «الدفعات» is in neither (the app has no payments; the owner, 27 Nov 2026), and «ومراحل التنفيذ» went with it: a project's
  /// milestones ride [messages] ([NotificationType.projectMilestone]).
  String descriptionFor({required bool contractor}) {
    if (this == NotificationChannel.myWork && !contractor) {
      return 'العروض الجديدة على مشاريعك، وتحديثات مشاريعك وإعلاناتك';
    }
    return description;
  }

  /// Why this channel's switch will not move, or null when it can.
  ///
  /// [messages] cannot. A direct message is a person waiting for an answer, and
  /// silently swallowing it is how a marketplace loses a deal and gets blamed
  /// for it. [moderation] cannot either: a person who switched work updates off
  /// must still learn that a moderator took something of theirs down, or put it
  /// back, or decided their complaint. Each is listed anyway — with the switch
  /// fixed on and its own reason on the screen — so that "why am I still
  /// getting these?" has a visible, honest answer instead of looking like a
  /// bug. One reason per channel: the messages' one speaks of a person waiting
  /// for an answer, which is untrue of a decision.
  String? get whyFixed {
    switch (this) {
      case NotificationChannel.messages:
        return 'لا يمكن إيقافها، فقد ينتظر الطرف الآخر ردك';
      case NotificationChannel.moderation:
        return 'لا يمكن إيقافها، فهي تخص حسابك ومحتواك';
      case NotificationChannel.matchingProjects:
      case NotificationChannel.myWork:
      case NotificationChannel.reputationAndLeads:
        return null;
    }
  }

  /// Whether this channel could be turned off at all: exactly when it has no
  /// [whyFixed]. A fixed channel without a reason would be a dead control that
  /// looks like a bug, so the two cannot disagree.
  ///
  /// Since the owner's word of 30 Nov 2026 NO switch moves, whatever this says: every row's switch is ON and disabled
  /// ([NotificationPrefs]). It stays as the question the words under a row ([whyFixed]) answer.
  bool get canMute => whyFixed == null;
}

/// Which [NotificationChannel] a wire type belongs to.
///
/// A total function: every [NotificationType] maps somewhere, so a type added
/// later cannot silently become unmutable *or* unroutable — the switch will
/// fail to compile until it is placed.
NotificationChannel channelFor(NotificationType type) {
  switch (type) {
    case NotificationType.newMessage:
      return NotificationChannel.messages;

    // The property deal (S-A). ONLY the question can never be muted: «هل أخذت هذا العقار؟» is a person waiting on the recipient's
    // answer, the standing a direct message has. The results are not: nobody waits on the owner's reply to «تأكيد أخذ عقارك», so
    // they ride the switch that already says "something of mine moved" (beside propertyUpdate), and a rating of the owner rides
    // the ratings switch (beside newRating). A table test (prefs_and_profile_test.dart) holds all four exactly.
    case NotificationType.dealProposed:
      return NotificationChannel.messages;

    // THE ADMINISTRATION. What a moderator decides about you (a report taken down or put back, a review, a project or an
    // announcement approved or turned down, a verification, a complaint, a suspension that ended) is a fact about your account and
    // your content, not a message from a counterparty: the switch that silences "work updates" must never hide it. Its own fixed
    // channel, like the messages. A table test (prefs_and_profile_test.dart) holds the set of types that no switch can silence.
    case NotificationType.moderation:
      return NotificationChannel.moderation;

    // A project's milestones (0481): every request in the project's chat waits on the other side's answer, the standing of a
    // direct message, and its answers are cards in the same chat. The messages' channel, never muted.
    case NotificationType.projectMilestone:
      return NotificationChannel.messages;

    case NotificationType.newRating:
    case NotificationType.propertyRated:
    case NotificationType.newComment:
    case NotificationType.goodInterest:
    case NotificationType.contactRequest:
      return NotificationChannel.reputationAndLeads;

    case NotificationType.applicationUpdate:
    case NotificationType.requestUpdate:
      return NotificationChannel.myWork;

    // The fan-out this switch exists for: a project was published and it
    // matches your trades. Nothing else routes here, which is the point —
    // muting it must never cost somebody a stage approval.
    case NotificationType.matchingProject:
      return NotificationChannel.matchingProjects;

    // `serviceRequested` is everything about work already in flight that
    // happens to be shaped like a project: a bid invitation, a plan proposed
    // or accepted, a stage submitted, approved or paid. It used to carry
    // matching projects too, and while it did, [matchingProjects] above was
    // reachable from no type at all — the first switch on the settings screen
    // was wired to nothing and turning it off changed nothing. See
    // [NotificationType.matchingProject].
    case NotificationType.serviceRequested:
      return NotificationChannel.myWork;

    // What happens to your own announcement besides the administration's decision: its run ended, and every row written before
    // that decision became [NotificationType.moderation]. All of it is "something of mine moved", which is what [myWork] means.
    case NotificationType.sponsoredAdUpdate:
      return NotificationChannel.myWork;

    // Same grouping and same reasoning as the sponsored ads: what happens to your own listing besides the administration's
    // decision is "something of mine moved", and so are the two answers to a deal.
    case NotificationType.propertyUpdate:
    case NotificationType.dealConfirmed:
    case NotificationType.dealDeclined:
      return NotificationChannel.myWork;

    // And the marketplace's listings, on the same terms.
    case NotificationType.listingUpdate:
      return NotificationChannel.myWork;

    // Welcome notes, identity results and the like, and the MODERATORS' own doorbells (a report, a submission, a complaint waiting
    // for review): all "something of mine moved". The switch silences the welcome notes, never the doorbells: a notice that OPENS
    // a moderator queue is not this switch's to silence (the owner's rule of 11 Nov 2026, moderation work always shows; pathwalk
    // r5), and that is decided by where the notice opens, in [NotificationPrefs.allows], not here: this function maps a TYPE, and
    // the doorbells share theirs with the welcome. What a moderator DECIDES about a person is not this type: it is
    // [NotificationType.moderation].
    case NotificationType.system:
      return NotificationChannel.myWork;
  }
}

/// The type the moderators' doorbells are written as (0407's doctrine: every notice that opens a moderator queue stays `system`).
///
/// The server counts the bell by TYPE (K2's `muted=`) and knows nothing of where a notice opens, so this is the one type the app
/// must not tell it is muted for an account that is given doorbells ([NotificationPrefs.typesToLeaveOutOfTheBell]).
const NotificationType kDoorbellType = NotificationType.system;

/// Whether a notice that opens [targetType] is a moderators' doorbell: it opens one of the queues ([NotificationTarget.queues]).
///
/// By the list, exactly: a name that merely ends in «Queue», or differs in case, is not one. The list is held equal to the
/// router's screens and to the places core names by `notification_doorbell_rule_test.dart`, so a queue the server adds and the
/// app does not know fails there. `targetType` is the row's, and a push's: the server sends the place it opens in both.
///
/// A notice written to moderators that opens NO place is not a doorbell and the switch still hides it: today that is «هوية نفاذ
/// مكررة» (`nafath_bind`, 0452), typed `system` with no place. When Nafath goes live it should get a place, or the type
/// `moderation`, so it follows the rule (pwR5-C1c review L-3).
bool opensAModeratorQueue(String? targetType) => targetType != null && NotificationTarget.queues.contains(targetType);

/// Nothing is muted. Every notification always arrives, on every device, whatever an older build stored.
///
/// The owner, 30 Nov 2026, first-hand: «disable the buttons from the flutter side only so all the notifications can work without
/// switched off, only this only disable them the flutter side». So every question this class used to answer from a per-device
/// preference now has one answer, and the preference is not read:
///   * [allows] is true for every type, a moderators' doorbell included;
///   * [isEnabled] is true and [isMuted] false for every channel;
///   * [typesToLeaveOutOfTheBell] is empty, so the badge request carries no `muted=`;
///   * [setMuted] stores nothing, and the settings page has no switch that could call it (every one is shown ON and disabled).
///
/// What an older build left in SharedPreferences (`mutedNotificationChannels`, and the key per account) stays where it is and is
/// ignored: nothing reads it and nothing erases it. A device that muted something before this build gets everything at once.
///
/// The public names stay (the push service, the inbox cubit, the settings page and `main.dart` call them), so the rule lives in
/// this one class and a later decision to bring the switches back is a change to this file, not a hunt through the callers.
///
/// Local-only, as it always was: the API's worker pushes every notice to the recipient's devices (`push_job`) and was never told a
/// preference; the app alone hid the inbox row and the banner. Now it hides nothing.
class NotificationPrefs extends ChangeNotifier {
  NotificationPrefs._();

  static final NotificationPrefs instance = NotificationPrefs._();

  /// Always false: no channel is muted (the owner, 30 Nov 2026).
  bool isMuted(NotificationChannel channel) => false;

  /// Always true: every channel is on (the owner, 30 Nov 2026), and the settings page shows its switch ON and disabled.
  bool isEnabled(NotificationChannel channel) => true;

  /// Always true: a notification of [type] that opens [opens] is shown, whatever any older build stored (the owner, 30 Nov 2026).
  ///
  /// Both the type and the place stay in the signature for the callers: the push service passes the place a push opens and the inbox
  /// the row's `targetType`, as when a moderators' doorbell had to be told from a welcome note ([opensAModeratorQueue]).
  bool allows(NotificationType type, {String? opens}) => true;

  /// The types the bell's count is told to leave out (K2's `muted=`): none, so the badge request carries no `muted=` at all.
  ///
  /// [listedModerator] stays in the signature for the cubit; it decided whether [kDoorbellType] was told as muted, and nothing is.
  Set<NotificationType> typesToLeaveOutOfTheBell({required bool listedModerator}) => const <NotificationType>{};

  /// Always 0: nothing is muted.
  int get mutedCount => 0;

  /// Reads nothing and never throws. `main.dart` still calls it at start, for the account that signed in; the stored keys of an older
  /// build are left alone and ignored (the owner, 30 Nov 2026), so there is nothing to load.
  Future<void> load({String owner = ''}) async {}

  /// Stores nothing and changes nothing: no switch can be moved any more (the owner, 30 Nov 2026), and a call from anywhere else does
  /// not bring a mute back.
  Future<void> setMuted(NotificationChannel channel, bool muted) async {}
}
