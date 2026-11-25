// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart' show visibleForTesting;

/// A push about a conversation, heard while the app is open (owner, 12 Nov 2026: «you have to use FCM to update everything,
/// because now messages are not updated when someone sends a message»).
///
/// The open room has its own live stream (J7) and the list is read when it is shown, but a stream can be quietly gone (a
/// network that changed, a proxy that let it drop) and a list read five minutes ago is served from memory. A push names the
/// conversation that moved, so it is told here, once, and whoever draws that conversation reads it again: the room
/// reconnects and is replayed what came after its last message ([ChatApi.watchRecentMessages]); the list reads its first
/// page again ([ChatCubit]). Nothing is sent anywhere: this only says WHICH conversation to read again.
class ChatNudge {
  ChatNudge._();

  static final StreamController<String> _pushes = StreamController<String>.broadcast();
  static int _listening = 0;

  /// The conversations named by pushes, as they come. Each listener is counted until it cancels ([listening]): a room that
  /// was left, or a list that was closed, would otherwise go on listening for the life of the app, doing nothing anyone sees.
  static Stream<String> get stream => Stream<String>.multi((MultiStreamController<String> out) {
        _listening++;
        final StreamSubscription<String> sub = _pushes.stream.listen(out.add);
        out.onCancel = () {
          _listening--;
          return sub.cancel();
        };
      });

  /// How many listen now: the only way a test can see that a room that was left, or a closed list, stopped listening.
  @visibleForTesting
  static int get listening => _listening;

  /// Tells whoever listens that [chatId] moved. An empty id names nothing and is not told.
  static void conversation(String chatId) {
    final String id = chatId.trim();
    if (id.isEmpty) return;
    _pushes.add(id);
  }

  static final StreamController<String> _moves = StreamController<String>.broadcast();
  static int _movers = 0;

  /// The conversations whose DEAL or card moved, as they come (the owner, 25 Nov 2026, first-hand on the walk's F45: «fix it»; the
  /// publisher's open chat did not change when the buyer answered «لا»). Two things tell it, because neither is certain alone: the
  /// server's own event on the room's live stream (`deal`, 0520: the deal or its rating moved, whatever the push did), and a push
  /// about a notice that names the conversation (`PushService`: a deal's, a chat closed or opened with its advert, a reply to a
  /// rating). The open room reads its strip and its card again, at once. Nothing here keeps a move told twice from being read twice: the
  /// room folds what it hears in one turn into one read, and asks for ONE more read when another signal comes while its read is out
  /// (`_heardTheMove`). Each listener is counted until it cancels ([listeningToMoves]).
  static Stream<String> get moves => Stream<String>.multi((MultiStreamController<String> out) {
        _movers++;
        final StreamSubscription<String> sub = _moves.stream.listen(out.add);
        out.onCancel = () {
          _movers--;
          return sub.cancel();
        };
      });

  /// How many listen to [moves] now: the only way a test can see that a room that was left stopped listening.
  @visibleForTesting
  static int get listeningToMoves => _movers;

  /// Tells whoever listens that the deal or card of [chatId] moved. An empty id names nothing and is not told.
  static void moved(String chatId) {
    final String id = chatId.trim();
    if (id.isEmpty) return;
    _moves.add(id);
  }

  static final StreamController<void> _back = StreamController<void>.broadcast();
  static int _rooms = 0;

  /// The app came back from the background (`ShownPageNudge.appIs`: hidden or paused, then resumed). A chat push that came
  /// while it was away was shown by the system and never told here, and the open room's stream may be quietly gone: the
  /// phone's network sleeps while the app is away, the server lets go of a connection it cannot reach, and the phone's end
  /// still looks open. The room would then hear nothing until its silence limit ([ChatApi.quietLimit], a minute) and say the
  /// conversation is out of reach. So every open room asks again at once, replayed after its last message, as on a push
  /// naming it ([ChatApi.watchRecentMessages]). The list is not read here: the page on screen reads itself again when the
  /// app comes back (`ReadsAgainWhenShown`). Each room is counted while it listens ([listeningForTheAppBack]).
  static Stream<void> get appBack => Stream<void>.multi((MultiStreamController<void> out) {
        _rooms++;
        final StreamSubscription<void> sub = _back.stream.listen((void _) => out.add(null));
        out.onCancel = () {
          _rooms--;
          return sub.cancel();
        };
      });

  /// How many rooms listen for the app's return now: the only way a test can see that a room that was left stopped.
  @visibleForTesting
  static int get listeningForTheAppBack => _rooms;

  /// Tells every open room that the app came back from the background ([appBack]).
  static void theAppCameBack() => _back.add(null);
}
