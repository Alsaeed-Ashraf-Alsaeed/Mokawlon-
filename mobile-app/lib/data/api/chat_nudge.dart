// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
}
