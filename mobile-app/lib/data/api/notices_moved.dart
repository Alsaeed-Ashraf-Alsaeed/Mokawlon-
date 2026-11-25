// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart' show visibleForTesting;

/// The server read a notice of this person's without them touching it (the owner, 25 Nov 2026, first-hand on the walk's F59: «fix
/// it»; the question «هل أخذت هذه السلعة؟» stayed unread in the inbox after it was answered in the chat). Since 0520 a deal that
/// stops being proposed, by any writer, reads the one notice its proposal wrote, in the same transaction. A person's own answer, and
/// a deal moving that the open room hears of, are the moments this app KNOWS it happened, so the inbox is told here: its list is read
/// again and its bell counted again ([NotificationsCubit.heardOfArrival]), as when a push is heard, and a visit to the inbox does not
/// serve what it held before the answer.
///
/// A signal and nothing more, so the places that cause it (the deal's cubit, the banner's list, the open room) know nothing of the
/// inbox, and the inbox knows nothing of them.
class NoticesMoved {
  NoticesMoved._();

  static final StreamController<void> _moved = StreamController<void>.broadcast();
  static int _listening = 0;

  /// The moments, as they come; the inbox's cubit listens while it runs and counts itself until it cancels ([listening]).
  static Stream<void> get stream => Stream<void>.multi((MultiStreamController<void> out) {
        _listening++;
        final StreamSubscription<void> sub = _moved.stream.listen((void _) => out.add(null));
        out.onCancel = () {
          _listening--;
          return sub.cancel();
        };
      });

  /// How many listen now: the only way a test can see that a stopped inbox stopped listening.
  @visibleForTesting
  static int get listening => _listening;

  /// Tells whoever listens that a notice of this person's may have been read by the server.
  static void tell() => _moved.add(null);
}
