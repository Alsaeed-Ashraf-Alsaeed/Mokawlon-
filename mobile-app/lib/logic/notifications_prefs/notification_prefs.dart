// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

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
  /// Only WHAT IS DRAWN depends on the role. [channelFor], [NotificationPrefs.isMuted] and [NotificationPrefs.allows] stay pure on
  /// the type: a mute stored for a row a role does not see is kept and honoured, and breaks nothing.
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

  /// Whether this channel can be turned off at all: exactly when it has no
  /// [whyFixed]. A fixed channel without a reason would be a dead control that
  /// looks like a bug, so the two cannot disagree.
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

/// Which kinds of notification this device wants.
///
/// Local-only. The API's worker pushes every notice to the recipient's devices
/// (`push_job`) and is never told this preference; it leaves the device only
/// to have the badge counted without the muted types (K2's `muted=`).
/// Filtering on arrival costs nothing and is the honest scope
/// of what this can promise: **the inbox row is suppressed and the banner is
/// suppressed, but the message was still delivered to the device.**
///
/// That limit is stated in the UI rather than hidden, because a "notifications
/// off" switch that a push still slips past reads as broken software.
class NotificationPrefs extends ChangeNotifier {
  NotificationPrefs._();

  static final NotificationPrefs instance = NotificationPrefs._();

  static const String _prefsKey = 'mutedNotificationChannels';

  final Set<NotificationChannel> _muted = <NotificationChannel>{};
  SharedPreferences? _prefs;

  /// Whose mutes are in memory. Keyed per account, as [BlockedUsers] is: a
  /// channel one person switched off must not stay off for the next person
  /// to sign in on the same handset.
  String _owner = '';
  String get _key => _owner.isEmpty ? _prefsKey : '$_prefsKey|$_owner';

  bool isMuted(NotificationChannel channel) =>
      channel.canMute && _muted.contains(channel);

  bool isEnabled(NotificationChannel channel) => !isMuted(channel);

  /// Whether a notification of [type] that opens [opens] should be shown at all.
  ///
  /// THE DOORBELL RULE: a notice that opens a moderator queue is never muted, whatever any switch says ([opensAModeratorQueue]).
  /// A doorbell is typed `system`, which «تحديثات أعمالك وعروضك» silences, so the type alone cannot tell it from a welcome note:
  /// every ask passes the place the notice opens (the row's `targetType`, a push's), and a test holds that none asks without it.
  bool allows(NotificationType type, {String? opens}) => opensAModeratorQueue(opens) || !isMuted(channelFor(type));

  /// The types the bell's count is told to leave out (K2's `muted=`): those a switch silences.
  ///
  /// The server counts by TYPE, so it cannot keep a doorbell and drop a welcome note: [kDoorbellType] is the one type that
  /// carries both. For an account on the moderators' list (the only one a doorbell is written to) that type is NOT told as muted, so
  /// a doorbell the list shows is counted on the bell. The cost, said plainly: EVERY `system` notice of that account that the switch
  /// hides (a welcome, an identity result, a licence or FAL reminder, a deal withdrawn, a rating reminder, a block, about twenty
  /// server writers) is counted until it is read. The exact count wants the server to keep the doorbells when it leaves a
  /// type out: a change on the server's side, which is not here.
  Set<NotificationType> typesToLeaveOutOfTheBell({required bool listedModerator}) => <NotificationType>{
        for (final NotificationType type in NotificationType.values)
          if (isMuted(channelFor(type)) && !(listedModerator && type == kDoorbellType)) type,
      };

  int get mutedCount => _muted.length;

  /// Never throws: a device that cannot read its own preferences must still
  /// launch, and the cost is that everything stays on — which is the safe
  /// direction to fail in.
  Future<void> load({String owner = ''}) async {
    try {
      _owner = owner;
      _prefs = await SharedPreferences.getInstance();
      final List<String> stored = _prefs?.getStringList(_key) ??
          (_owner.isEmpty ? null : _prefs?.getStringList(_prefsKey)) ??
          const <String>[];
      _muted
        ..clear()
        ..addAll(
          stored
              .map(_channelFromName)
              .whereType<NotificationChannel>()
              // A channel that stopped being mutable must not stay muted from
              // an old install.
              .where((NotificationChannel c) => c.canMute),
        );
      notifyListeners();
    } catch (e, s) {
      debugPrint('NotificationPrefs.load failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  Future<void> setMuted(NotificationChannel channel, bool muted) async {
    if (!channel.canMute) return;
    final bool changed = muted ? _muted.add(channel) : _muted.remove(channel);
    if (!changed) return;

    await _persist();
    notifyListeners();
  }

  static NotificationChannel? _channelFromName(String raw) {
    for (final NotificationChannel channel in NotificationChannel.values) {
      if (channel.name == raw) return channel;
    }
    return null;
  }

  Future<void> _persist() async {
    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setStringList(
        _key,
        _muted.map((NotificationChannel c) => c.name).toList(),
      );
    } catch (e, s) {
      debugPrint('NotificationPrefs._persist failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }
}
