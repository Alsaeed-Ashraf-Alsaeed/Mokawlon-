// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';

import '../../data/api/api_client.dart' show sendMayBeTriedAgain;
import '../../data/api/deal_tasks.dart';
import '../../data/api/deals_api.dart';
import '../../data/api/notices_moved.dart';

/// What the chat room's deal strip draws (S-A; owner, 10 Nov 2026).
class DealStripState {
  const DealStripState({this.data, this.busy = false, this.error, this.errors = 0});

  /// The thread's deal and the ads that can be proposed; null until the first read answers, and after a first read that
  /// failed: a strip is a help beside the conversation, so what it cannot read it does not draw.
  final ThreadDeal? data;

  /// One call is on its way: a second tap on a button waits for it.
  final bool busy;

  /// The sentence the last failed call came to, said once by whoever listens to [errors].
  final String? error;

  /// How many calls have failed. The same sentence twice in a row is still two failures to say.
  final int errors;

  DealStripState copyWith({ThreadDeal? data, bool? busy, String? error, int? errors}) => DealStripState(
        data: data ?? this.data,
        busy: busy ?? this.busy,
        error: error ?? this.error,
        errors: errors ?? this.errors,
      );
}

/// One room's view of the property deal: what is read for its thread, and the five things a person does with it (S-A, S-B).
///
/// Reads are numbered: an answer that comes back after a newer read or a call began is dropped, so a slow first read can
/// never put an old proposal back over the deal that call has just made.
class DealCubit extends Cubit<DealStripState> {
  DealCubit(this._store, this.chatId, {DateTime Function()? clock})
      : _clock = clock ?? DateTime.now,
        super(const DealStripState());

  final DealStore _store;
  final String chatId;
  final DateTime Function() _clock;

  int _reads = 0;
  DateTime? _answeredAt;

  /// Reads the thread's deal. A failed read keeps what was drawn and says nothing: the room is for the conversation.
  Future<void> load() async {
    final int mine = ++_reads;
    try {
      final ThreadDeal data = await _store.threadDeal(chatId);
      if (isClosed || mine != _reads) return;
      _answeredAt = _clock();
      emit(state.copyWith(data: data));
    } catch (_) {
      // Nothing is drawn for a read that failed, and nothing is said.
    }
  }

  /// A read, unless one was answered less than [age] ago: for the moment the room only SUSPECTS the deal moved (the other
  /// party wrote), so a chatty pair does not read it on every message. The app coming back reads at once ([load]): a deal
  /// push heard while the app was away reached no room (E6).
  Future<void> refresh({Duration age = const Duration(seconds: 20)}) async {
    final DateTime? at = _answeredAt;
    if (at != null && _clock().difference(at) < age) return;
    await load();
  }

  /// The publisher proposes [pick] (a property ad or a goods listing) to the other party of this thread, with how much of a good taken
  /// in parts was taken ([quantity], goods PT2a; null for the whole). True when the server took it.
  Future<bool> propose(DealCandidate pick, {num? quantity}) => _call(
        pick.thing,
        () => _store.propose(pick: pick, chatId: chatId, quantity: quantity),
        (ThreadDeal before, Deal made) => ThreadDeal(
          deal: made,
          // The ad just proposed leaves the list; an ad of the OTHER kind with the same id is another ad and stays.
          candidates: <DealCandidate>[
            for (final DealCandidate c in before.candidates)
              if (c.thing != made.thing || c.advertId != made.advertId) c,
          ],
        ),
      );

  /// The person named answers the open proposal addressed to them. True when the server took it.
  ///
  /// [dealId]: the proposal the question was ASKED about (the room's dialog, E6). A read can bring another proposal while a
  /// dialog is open (the publisher withdrew and asked about another ad): an answer is never sent to a proposal the person was
  /// not looking at. It is SAID (kDealNotFound) and the strip read again, as a rating that cannot go is.
  Future<bool> answer(bool accept, {String? dealId}) {
    final Deal? open = state.data?.deal;
    if (open == null || open.phase != DealPhase.proposed || open.mine != DealSide.taker || (dealId != null && open.id != dealId)) {
      return dealId == null ? Future<bool>.value(false) : _notOffered();
    }
    // The server reads the question's notice in the answer's own transaction (0520), a refusal included when the proposal had ended
    // meanwhile: the inbox and its bell are told (NoticesMoved), so they do not show it asking after it was answered (F59).
    return _call(open.thing, () => _store.answer(open.id, accept: accept), _keepCandidates, tellsInbox: true);
  }

  /// The publisher takes their open proposal back. True when the server took it.
  Future<bool> withdraw() {
    final Deal? open = state.data?.deal;
    if (open == null || open.phase != DealPhase.proposed || open.mine != DealSide.owner) return Future<bool>.value(false);
    return _call(open.thing, () => _store.withdraw(open.id), _keepCandidates);
  }

  /// The deal's RATER rates the other side (S-B, S-G2): the person who took a property or a good its publisher, once per property or good, and on a
  /// wanted post its customer the supplier who met it (0568, [Deal.rater]: the strip offers «قيّم» to the same side, `dealNoteOf`). For [dealId], the
  /// deal the rating sheet was opened for, and only while the server says they may (`canRate`). The strip can move while the sheet is open (the publisher
  /// confirms another ad, a read brings a newer deal): a rating is never sent to a deal the person was not looking at, and one
  /// that cannot go is SAID (kDealNotFound) and the strip read again, so a closed sheet never ends in silence. True when the
  /// server took it.
  Future<bool> rate(String dealId, double rate, String body) {
    final Deal? open = state.data?.deal;
    if (open == null) return Future<bool>.value(false);
    if (open.id != dealId || !open.canRate || open.mine != open.rater) return _notOffered();
    return _call(open.thing, () => _store.review(open.id, rate: rate, body: body), _keepCandidates);
  }

  /// [rate] sent from the box it was written in (the ratings audit, 16 Nov 2026: a failed send emptied the box). `done`: the
  /// server took it. `retry` null: the box closes, taken or refused by name, which the strip says as it says every refusal. Else
  /// the sentence the box shows while it stays open with the stars and the words, for another try; the strip does not say it too.
  Future<({bool done, String? retry})> rateFromBox(String dealId, double rate, String body) async {
    final Deal? open = state.data?.deal;
    if (open == null) return (done: false, retry: null);
    if (open.id != dealId || !open.canRate || open.mine != open.rater) {
      await _notOffered();
      return (done: false, retry: null);
    }
    Object? failure;
    final bool done = await _call(open.thing, () => _store.review(open.id, rate: rate, body: body), _keepCandidates,
        quietWhen: sendMayBeTriedAgain, failed: (Object e) => failure = e);
    final Object? f = failure;
    return (done: done, retry: f != null && sendMayBeTriedAgain(f) ? dealFailureText(f, thing: open.thing) : null);
  }

  /// An answer or a rating the strip no longer offers for the deal it was meant for: nothing is sent, the person is told to
  /// reopen the chat, and the strip is read again.
  Future<bool> _notOffered() {
    if (isClosed) return Future<bool>.value(false);
    emit(state.copyWith(error: kDealNotFound, errors: state.errors + 1));
    unawaited(load());
    return Future<bool>.value(false);
  }

  static ThreadDeal _keepCandidates(ThreadDeal before, Deal now) => ThreadDeal(deal: now, candidates: before.candidates);

  /// One call: drawn at once from the deal it answers, then read again, because the server knows the rest (the ad a
  /// withdrawal frees, a proposal that voided meanwhile). A refusal is read again too: it usually means the world moved. A
  /// refusal is said in [thing]'s words.
  ///
  /// [quietWhen]: a failure it holds is not said here (its box says it); [failed] hears every failure.
  Future<bool> _call(DealThing thing, Future<Deal> Function() call, ThreadDeal Function(ThreadDeal before, Deal now) draw,
      {bool Function(Object error)? quietWhen, void Function(Object error)? failed, bool tellsInbox = false}) async {
    if (isClosed || state.busy) return false;
    final ThreadDeal before = state.data ?? const ThreadDeal();
    emit(state.copyWith(busy: true));
    _reads++;
    try {
      final Deal now = await call();
      // What waits on this account moved (an answer given, a rating sent): the shell's banner reads it again, whether or not
      // this room is still open.
      DealTasks.refreshShared();
      if (tellsInbox) NoticesMoved.tell();
      if (isClosed) return true;
      emit(DealStripState(data: draw(before, now), busy: false, error: state.error, errors: state.errors));
      unawaited(load());
      return true;
    } catch (e) {
      DealTasks.refreshShared();
      if (tellsInbox) NoticesMoved.tell();
      failed?.call(e);
      if (isClosed) return false;
      if (quietWhen?.call(e) ?? false) {
        emit(state.copyWith(busy: false));
        unawaited(load());
        return false;
      }
      emit(state.copyWith(busy: false, error: dealFailureText(e, thing: thing), errors: state.errors + 1));
      unawaited(load());
      return false;
    }
  }
}
