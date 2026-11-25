// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/widgets.dart';

/// One minute: the grain of the path's relative dates («الآن», «منذ 5 دقائق»).
const Duration kMinuteTick = Duration(minutes: 1);

/// Draws [builder] again each minute while the page is shown, so «منذ 4 دقائق» does not stay what it was when the page opened
/// (offrw B6, plan §6.2 / APP-DA-WHEN). It READS nothing: no request, no store, only the clock; the page's own reads are
/// `ReadsAgainWhenShown`'s.
///
/// [now] is the clock the page starts on (tests pass one; null is the real clock). Under a given [now] each minute shown moves it
/// on by a minute, so a test drives the clock with `pump(Duration(minutes: 1))` and no real wait. The timer is cancelled when the
/// page goes away, and a page covered by another route (its tickers muted) skips the redraw: nobody sees it, and the next tick
/// after it is shown again draws the right words.
class MinuteClock extends StatefulWidget {
  const MinuteClock({super.key, this.now, required this.builder});

  final DateTime? now;

  /// Builds the page's part that carries relative dates, against [now] (the moment the minute stands on).
  final Widget Function(BuildContext context, DateTime now) builder;

  @override
  State<MinuteClock> createState() => _MinuteClockState();
}

class _MinuteClockState extends State<MinuteClock> {
  Timer? _timer;
  int _minutes = 0;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(kMinuteTick, (Timer _) {
      if (!mounted || !TickerMode.valuesOf(context).enabled) return;
      setState(() => _minutes++);
    });
  }

  @override
  void didUpdateWidget(MinuteClock old) {
    super.didUpdateWidget(old);
    // A clock handed in anew starts the count again from it.
    if (old.now != widget.now) _minutes = 0;
  }

  @override
  void dispose() {
    _timer?.cancel();
    _timer = null;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final DateTime? given = widget.now;
    return widget.builder(context, given == null ? DateTime.now() : given.add(Duration(minutes: _minutes)));
  }
}
