// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/widgets.dart';

import 'quote_terms.dart' show quoteNow;

/// One minute: the grain of the path's relative dates («الآن», «منذ 5 دقائق»).
const Duration kMinuteTick = Duration(minutes: 1);

/// Holds ONE minute timer for everything below it that reads the clock, and draws those parts again each minute while the page is shown,
/// so «منذ 4 دقائق» does not stay what it was when the page opened (offrw B6, plan §6.2 / APP-DA-WHEN). A page that lists many offers puts
/// one of these above the list, and every card's [MinuteClock] reads from it: N offers are one timer and one redraw, not N of each
/// (review A, F6). It READS nothing: no request, no store, only the clock; the page's own reads are `ReadsAgainWhenShown`'s.
///
/// [now] is the clock a test starts on; null is the app's clock, `quoteNow` (the real clock in production, one a test may pin), read afresh
/// each time a part below is built, so a page and the day it counts from stand on the same moment. Under a given [now] each
/// minute that passes moves it on by a minute, covered or not, so a test clock agrees with the wall clock. The timer is cancelled when the
/// page goes away. A page covered by another route (its tickers muted) skips the redraw, since nobody sees it, and draws the right words
/// as soon as it is shown again.
class MinuteClockScope extends StatefulWidget {
  const MinuteClockScope({super.key, this.now, required this.child});

  final DateTime? now;
  final Widget child;

  /// The moment the nearest scope above [context] stands on (or the app's clock, `quoteNow`, where there is none), and a reason to build
  /// again when a minute has gone by.
  static DateTime nowOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<_MinuteNow>()?.read() ?? quoteNow();

  @override
  State<MinuteClockScope> createState() => _MinuteClockScopeState();
}

class _MinuteClockScopeState extends State<MinuteClockScope> {
  Timer? _timer;
  int _minutes = 0;

  /// Whether this page is shown, as the last build saw it: a covered page's tickers are muted, and the dependency [build] takes on
  /// TickerMode builds it again the moment it is shown.
  bool _shown = true;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(kMinuteTick, (Timer _) {
      if (!mounted) return;
      _minutes++;
      if (_shown) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _timer = null;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _shown = TickerMode.valuesOf(context).enabled;
    return _MinuteNow(minutes: _minutes, given: widget.now, child: widget.child);
  }
}

class _MinuteNow extends InheritedWidget {
  const _MinuteNow({required this.minutes, required this.given, required super.child});

  final int minutes;
  final DateTime? given;

  DateTime read() => given == null ? quoteNow() : given!.add(Duration(minutes: minutes));

  @override
  bool updateShouldNotify(_MinuteNow old) => minutes != old.minutes || given != old.given;
}

/// Draws [builder] against the moment the page's clock stands on, and again each minute while the page is shown.
///
/// Under a [MinuteClockScope] it takes its moment from it and holds no timer of its own, so a list of cards shares one clock. With none
/// above it (the contractor's own page, one offer), or with its own [now] (a test's clock), it makes a scope of its own.
class MinuteClock extends StatelessWidget {
  const MinuteClock({super.key, this.now, required this.builder});

  final DateTime? now;

  /// Builds the page's part that carries relative dates, against the moment the minute stands on.
  final Widget Function(BuildContext context, DateTime now) builder;

  @override
  Widget build(BuildContext context) {
    final _MinuteNow? shared = now == null ? context.dependOnInheritedWidgetOfExactType<_MinuteNow>() : null;
    if (shared != null) return builder(context, shared.read());
    return MinuteClockScope(
      now: now,
      child: Builder(builder: (BuildContext inner) => builder(inner, MinuteClockScope.nowOf(inner))),
    );
  }
}
