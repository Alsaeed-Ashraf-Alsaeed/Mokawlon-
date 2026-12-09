// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEALS THAT WAIT ON THE CALLER (S-H; owner, 12 Nov 2026, to the server's lane: when one party presses «did you sell / take
// this property» in the chat, the other "gets a notification AND a BANNER ON TOP THAT IS ALWAYS THERE", outside the chat too,
// telling them to accept or refuse and, afterwards, to rate "because the other party may lose the action"). One cross-chat read:
//   GET /me/deal-tasks   ->  {toAnswer: [{dealId, kind, title, threadId, at}], toRate: [{dealId, kind, title, threadId, at}]}
// for the caller as the person named (the taker / buyer) only: `toAnswer` is the proposals still open on a live ad, `toRate` the
// confirmed deals the caller may still rate (the strip's `canRate`); newest first, at most ten of each; both keys always there, an
// empty list when nothing waits; no account id of the other party in either row. The answer and the rating themselves are the
// strip's own routes (deals_api.dart), so a row that went stale is refused the way the strip is.
import 'dart:async';

import 'package:flutter/foundation.dart';

import '../models/notification_model.dart' show NotificationType, NotificationTypeWire;
import 'api_client.dart';
import 'deals_api.dart';
import 'notices_moved.dart';
import 'secure_token_store.dart';

// A deal's kind is the deal client's (deals_api.dart: the strip reads it too); the banner's readers keep finding it here.
export 'deals_api.dart' show DealThing, dealThingFrom;

/// One deal waiting on the caller.
class DealTask {
  const DealTask({
    required this.dealId,
    required this.thing,
    required this.title,
    required this.threadId,
    required this.at,
    this.quantity,
    this.unitKey,
    this.unitRaw,
    this.rent = false,
    this.wish = false,
  });

  final String dealId;
  final DealThing thing;

  /// The advert's title; empty when the server sent none.
  final String title;

  /// The chat the deal was proposed in.
  final String threadId;
  final DateTime at;

  /// A good's task (goods PT1c-c): how much of the good the deal takes, in the unit it was proposed in ([unitKey] from the units
  /// list, or [unitRaw], the seller's own word); null for the whole good, and for a property's.
  final double? quantity;
  final String? unitKey;
  final String? unitRaw;

  /// A good's task (goods B10, RT2): the deal was a RENTAL (the server's `goodRent`, 0561), so the banner asks «هل استأجرت السلعة؟».
  /// A property's is never one, and a server from before RT2 does not say, so absent reads as a sale: today's words.
  final bool rent;

  /// The deal was a WANTED post's: a good's (goods B10, the wanted half, 0568: the server's `goodWanted`) or a «مطلوب» property's
  /// (0570: `propertyWanted`). The person asked is asked «هل لبّيت الطلب؟», and the customer asked to rate the one who met it. Absent
  /// reads as no.
  final bool wish;

  /// Null for anything that is not a row to act on: no deal id, no chat, or a kind this build cannot name.
  static DealTask? tryParse(Object? json) {
    if (json is! Map) return null;
    final Object? dealId = json['dealId'], threadId = json['threadId'], title = json['title'], at = json['at'];
    final Object? quantity = json['goodQuantity'];
    final DealThing? thing = dealThingFrom(json['kind']);
    final bool good = thing == DealThing.good;
    if (dealId is! String || dealId.isEmpty || threadId is! String || threadId.isEmpty || thing == null) return null;
    return DealTask(
      dealId: dealId,
      thing: thing,
      title: title is String ? title.trim() : '',
      threadId: threadId,
      at: (at is String ? DateTime.tryParse(at) : null) ?? DateTime.fromMillisecondsSinceEpoch(0, isUtc: true),
      quantity: good && quantity is num && quantity > 0 ? quantity.toDouble() : null,
      unitKey: good ? _word(json['goodUnitKey']) : null,
      unitRaw: good ? _word(json['goodUnitRaw']) : null,
      rent: good && json['goodRent'] == true,
      wish: good ? json['goodWanted'] == true : json['propertyWanted'] == true,
    );
  }
}

/// Both lists, as the server sent them (newest first).
class DealTasksData {
  const DealTasksData({this.toAnswer = const <DealTask>[], this.toRate = const <DealTask>[]});

  /// The most the server sends of each; a longer list is cut here too.
  static const int maxPerList = 10;

  final List<DealTask> toAnswer;
  final List<DealTask> toRate;

  bool get isEmpty => toAnswer.isEmpty && toRate.isEmpty;
  int get total => toAnswer.length + toRate.length;

  /// What the banner is about: the first question if there is one (it is the one the other party is waiting on), else the first
  /// rating.
  DealTask? get first => toAnswer.isNotEmpty ? toAnswer.first : (toRate.isNotEmpty ? toRate.first : null);

  /// Whether [first] is a question to answer (else a rating to give).
  bool get firstIsQuestion => toAnswer.isNotEmpty;

  /// Tolerant, as the other readers here are: a row that is not one is dropped, never the whole answer; a missing or malformed
  /// list is an empty one.
  factory DealTasksData.fromJson(Map<String, dynamic> json) => DealTasksData(toAnswer: _rows(json['toAnswer']), toRate: _rows(json['toRate']));

  static List<DealTask> _rows(Object? list) {
    final List<DealTask> out = <DealTask>[];
    if (list is! List) return out;
    final Set<String> seen = <String>{};
    for (final Object? row in list) {
      final DealTask? task = DealTask.tryParse(row);
      if (task == null || !seen.add(task.dealId)) continue;
      out.add(task);
      if (out.length == maxPerList) break;
    }
    return out;
  }

  /// Without the deal [dealId], from whichever list holds it.
  DealTasksData without(String dealId) => DealTasksData(
        toAnswer: <DealTask>[for (final DealTask t in toAnswer) if (t.dealId != dealId) t],
        toRate: <DealTask>[for (final DealTask t in toRate) if (t.dealId != dealId) t],
      );
}

/// The banner has nothing to do with a row the server no longer holds for the caller: said in these words, and the lists read again.
const String kDealTaskGone = 'هذا الطلب لم يعد بانتظارك';

/// The pushes that change what waits on the caller: a proposal made to them, the answer to theirs, a rating of theirs, and
/// `system`, which is how a proposal made to them is taken back: withdrawn by its publisher (0396/0413) or voided (0434, 0435). The
/// server keeps the four deal types as one set, so those come as `system`, and a `system` push is read for all it may mean: one
/// bounded read of the list. The banner is read again when one arrives while the app is open (the chat unread count does the same
/// for a chat push), so a proposal taken back leaves the banner at once, not at the next opening of the shell.
const Set<NotificationType> _dealTaskPushes = <NotificationType>{
  NotificationType.dealProposed,
  NotificationType.dealConfirmed,
  NotificationType.dealDeclined,
  NotificationType.propertyRated,
  NotificationType.system,
};

/// Whether a push's `type`, AS SENT, is one of [_dealTaskPushes]. Matched on the wire, not on [notificationTypeFromWire], which
/// draws a push with no type, or with a type this build does not know, as `system`: neither is a proposal taken back.
bool pushChangesDealTasks(Object? wireType) => _dealTaskPushes.any((NotificationType t) => t.wire == wireType);

/// The deals waiting on the caller, kept by the app (the home shell's banner draws them; the strip's calls and a deal push read them
/// again), over [_read] for the lists and the deal's own routes ([_store]) for the answer and the rating.
///
/// Reads are numbered: a read that comes back after a newer one, or after a sign-out, is dropped. The read that follows a call is
/// always the newest, so a slow read sent before the call can never put a row back over the answer the person has just given. A
/// failed read keeps what was drawn and says nothing.
class DealTasks extends ChangeNotifier {
  DealTasks(this._read, this._store);

  factory DealTasks.fromEnvironment() => DealTasks.api(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// Over [client]: `GET /me/deal-tasks`, signed; the answer and the rating through the strip's routes.
  factory DealTasks.api(ApiClient client) => DealTasks(
        () async => DealTasksData.fromJson(await client.getJson('/me/deal-tasks', auth: true)),
        DealApi(client),
      );

  final Future<DealTasksData> Function() _read;
  final DealStore _store;

  static DealTasks? _shared;

  /// The app's one list; a test replaces it.
  static DealTasks get shared => _shared ??= DealTasks.fromEnvironment();
  @visibleForTesting
  static set shared(DealTasks? value) => _shared = value;

  /// [refresh] on the shared list, for the places that must never fail: a missing API address, no secure storage (a test), anything.
  /// The banner simply stays as it was.
  static void refreshShared() {
    try {
      unawaited(shared.refresh());
    } catch (_) {}
  }

  /// [clear] on the shared list, as safe as [refreshShared]: a shell opening for a guest, or for another account on the same
  /// device, must not draw the last account's deals while its own read is out.
  static void clearShared() {
    try {
      shared.clear();
    } catch (_) {}
  }

  DealTasksData _data = const DealTasksData();
  String? _busy;
  int _reads = 0;

  DealTasksData get data => _data;

  /// Closed by the banner's ×, until the list is read again (the owner, 14 Nov 2026, first-hand: «when we display a banner on
  /// the top to rate or to confirm a listing is taken you have to add a dismiss button that removes it and once the page reload
  /// you have to show it again»). Held here and nowhere else, so every read shows it again, landed or not: the shell opening, the
  /// app back to the front, a deal push, an answer in a chat, the home page pulled to refresh. Never the home page's minute poll,
  /// which does not read this list.
  bool get dismissed => _dismissed;
  bool _dismissed = false;

  /// The banner's ×: nothing is answered or sent, and the rows stay as they were.
  void dismiss() {
    if (_dismissed) return;
    _dismissed = true;
    notifyListeners();
  }

  /// The deal an answer or a rating is on its way for; the buttons wait while it is set.
  String? get busy => _busy;

  Future<void> refresh() async {
    final int read = ++_reads;
    try {
      final DealTasksData now = await _read();
      if (read != _reads) return;
      _data = now;
      _dismissed = false;
      notifyListeners();
    } catch (_) {
      // Keeps what it had, and shows it again if it was closed: the page was read again all the same.
      if (read == _reads && _dismissed) {
        _dismissed = false;
        notifyListeners();
      }
    }
  }

  /// Signed out, or another account's shell: the next account must not inherit this one's deals.
  void clear() {
    _reads++;
    _busy = null;
    _data = const DealTasksData();
    notifyListeners();
  }

  /// The person named answers the open proposal [dealId]. Answers the sentence to say, or null when there is nothing to say: the
  /// server took it, or another call is already on its way (the buttons are off meanwhile).
  Future<String?> answer(String dealId, {required bool accept}) {
    if (_busy != null) return Future<String?>.value(null);
    final DealTask? task = _find(_data.toAnswer, dealId);
    if (task == null) return _gone();
    // The answer reads the question's notice on the server (0520): the inbox and its bell are told, as the chat's own answer tells them.
    return _call(task, () => _store.answer(dealId, accept: accept), tellsInbox: true);
  }

  /// The person who took the property rates its publisher, for [dealId]: the deal the rating sheet was opened for, and only while
  /// the server still lists it (a rating is never sent to a deal the person was not looking at). Answers the sentence to say, or
  /// null, as [answer] does.
  Future<String?> rate(String dealId, double rate, String body) {
    if (_busy != null) return Future<String?>.value(null);
    final DealTask? task = _find(_data.toRate, dealId);
    if (task == null) return _gone();
    return _call(task, () => _store.review(dealId, rate: rate, body: body));
  }

  /// What the last call that failed failed of, so a box can tell a try worth repeating from a refusal (sendMayBeTriedAgain).
  Object? get lastFailure => _lastFailure;
  Object? _lastFailure;

  static DealTask? _find(List<DealTask> rows, String dealId) {
    for (final DealTask t in rows) {
      if (t.dealId == dealId) return t;
    }
    return null;
  }

  /// A row the banner no longer holds: nothing is sent, the person is told, and the lists are read again.
  Future<String?> _gone() {
    unawaited(refresh());
    return Future<String?>.value(kDealTaskGone);
  }

  /// One call: the row leaves the banner at once, then the lists are read again, because the server knows the rest (the deal an
  /// acceptance has just made rateable). A refusal is read again too: it usually means the world moved.
  Future<String?> _call(DealTask task, Future<Deal> Function() call, {bool tellsInbox = false}) async {
    final String dealId = task.dealId;
    _lastFailure = null;
    _busy = dealId;
    notifyListeners();
    try {
      await call();
      _busy = null;
      _data = _data.without(dealId);
      notifyListeners();
      unawaited(refresh());
      if (tellsInbox) NoticesMoved.tell();
      return null;
    } catch (e) {
      if (tellsInbox) NoticesMoved.tell();
      _busy = null;
      _lastFailure = e;
      notifyListeners();
      unawaited(refresh());
      return dealFailureText(e, thing: task.thing);
    }
  }
}

/// A unit's key or the seller's word for it: trimmed text, or null when there is none.
String? _word(Object? v) {
  if (v is! String) return null;
  final String t = v.trim();
  return t.isEmpty ? null : t;
}
