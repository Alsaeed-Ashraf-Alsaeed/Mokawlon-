// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async' show Timer;

import 'package:flutter/widgets.dart';

/// How long a page holds back what makes no sense on one's own item while the server says whose it is: about the time a good
/// connection takes to answer, and no more. After it the page draws as for a stranger's, and a late «it is yours» hides those
/// controls again ([OwnHold.releaseOwnHold] is for the answer, the timer is for the silence).
const Duration kOwnHoldFor = Duration(seconds: 3);

/// A page that opens somebody's advert from a list whose row names no owner (the board) asks the server once whether it is the
/// viewer's. Until it answers the page does not know, and what is wrong on one's own item — the heart, the moderator's
/// «إخفاء المحتوى», the report menu — would show for the moment before. [ownHeld] is that moment, and it ends by the
/// answer or by [kOwnHoldFor], whichever comes first: on a dead or hanging network the client's own timeout is 20 seconds (40
/// with a token refresh), which is far too long to leave a stranger's advert without its heart (the review of 23 Nov 2026).
///
/// «مراسلة» is NOT held (the owner, via the coordinator, 23 Nov 2026): it is a buyer's main action, and holding it would make
/// every signed-in buyer wait a round trip, or the whole hold offline. It is drawn at once and hidden when the server says «yours».
///
/// Nobody signed in has nothing of his own: such a page never starts the hold. The owner by the row never does either.
mixin OwnHold<T extends StatefulWidget> on State<T> {
  Timer? _ownHoldTimer;
  bool _ownHeld = false;

  /// Whether the page is still waiting to learn whose the item is.
  bool get ownHeld => _ownHeld;

  /// Starts the hold: call it where the question is asked (`initState`), when the viewer is signed in and the row cannot say.
  void startOwnHold() {
    _ownHeld = true;
    _ownHoldTimer = Timer(kOwnHoldFor, () {
      if (mounted && _ownHeld) setState(() => _ownHeld = false);
    });
  }

  /// Ends the hold: call it when the answer is in, inside the `setState` that records it.
  void releaseOwnHold() {
    _ownHoldTimer?.cancel();
    _ownHeld = false;
  }

  @override
  void dispose() {
    _ownHoldTimer?.cancel();
    super.dispose();
  }
}
