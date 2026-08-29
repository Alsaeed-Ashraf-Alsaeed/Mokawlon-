import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/models/notification_model.dart';

/// One switchable class of notification, as a person would think of it.
///
/// Deliberately coarser than [NotificationType]. The wire enum has ten values
/// and several of them are implementation detail — `serviceRequested` alone
/// carries new projects, plan proposals, stage submissions and stage payments.
/// A settings screen listing ten checkboxes with overlapping meanings is a
/// screen nobody finishes reading, so this groups them into the four questions
/// somebody actually has an opinion about.
enum NotificationChannel {
  /// New projects matching a contractor's trades.
  ///
  /// First in the list because it is the loudest: publishing one project can
  /// notify up to 25 contractors, and this is the switch that exists to make
  /// that survivable for someone in a busy trade.
  matchingProjects,

  /// Offers, acceptances, rejections, withdrawals, plan and stage movement —
  /// anything about work already in flight.
  myWork,

  /// Ratings, comments and contact leads on your profile or your goods.
  reputationAndLeads,

  /// Direct messages.
  messages;

  String get label {
    switch (this) {
      case NotificationChannel.matchingProjects:
        return 'مشاريع جديدة تناسب تخصصك';
      case NotificationChannel.myWork:
        return 'تحديثات أعمالك وعروضك';
      case NotificationChannel.reputationAndLeads:
        return 'التقييمات والتعليقات والاهتمام';
      case NotificationChannel.messages:
        return 'الرسائل';
    }
  }

  String get description {
    switch (this) {
      case NotificationChannel.matchingProjects:
        return 'يصلك إشعار عند نشر مشروع في أحد تخصصاتك';
      case NotificationChannel.myWork:
        return 'قبول عروضك، ومراحل التنفيذ والدفعات';
      case NotificationChannel.reputationAndLeads:
        return 'عند تقييمك أو التعليق على ملفك أو الاهتمام بمنتجاتك';
      case NotificationChannel.messages:
        return 'رسائل المحادثات المباشرة';
    }
  }

  /// Whether this channel can be turned off at all.
  ///
  /// [messages] cannot. A direct message is a person waiting for an answer, and
  /// silently swallowing it is how a marketplace loses a deal and gets blamed
  /// for it. It is listed anyway — with the switch fixed on — so that "why am I
  /// still getting these?" has a visible, honest answer instead of looking like
  /// a bug.
  bool get canMute => this != NotificationChannel.messages;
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

    case NotificationType.newRating:
    case NotificationType.newComment:
    case NotificationType.goodInterest:
    case NotificationType.contactRequest:
      return NotificationChannel.reputationAndLeads;

    case NotificationType.applicationUpdate:
    case NotificationType.requestUpdate:
      return NotificationChannel.myWork;

    // `serviceRequested` carries both "a project you might want" and "your
    // project moved". The two cannot be told apart from the type alone, so it
    // is grouped with work in flight — the safer of the two, because muting
    // matching projects must never cost somebody a stage approval.
    case NotificationType.serviceRequested:
      return NotificationChannel.myWork;

    case NotificationType.system:
      return NotificationChannel.myWork;
  }
}

/// Which kinds of notification this device wants.
///
/// Local-only, and deliberately so. Push is fanned out by a Cloud Function that
/// reads `fcmTokens`, and honouring a server-side preference there would mean
/// another read per recipient per notification — on the single most expensive
/// path in the app. Filtering on arrival costs nothing and is the honest scope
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

  bool isMuted(NotificationChannel channel) =>
      channel.canMute && _muted.contains(channel);

  bool isEnabled(NotificationChannel channel) => !isMuted(channel);

  /// Whether a notification of [type] should be shown at all.
  bool allows(NotificationType type) => !isMuted(channelFor(type));

  int get mutedCount => _muted.length;

  /// Never throws: a device that cannot read its own preferences must still
  /// launch, and the cost is that everything stays on — which is the safe
  /// direction to fail in.
  Future<void> load() async {
    try {
      _prefs = await SharedPreferences.getInstance();
      final List<String> stored =
          _prefs?.getStringList(_prefsKey) ?? const <String>[];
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
        _prefsKey,
        _muted.map((NotificationChannel c) => c.name).toList(),
      );
    } catch (e, s) {
      debugPrint('NotificationPrefs._persist failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }
}
