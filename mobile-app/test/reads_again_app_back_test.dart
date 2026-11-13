// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE APP COMING BACK FROM THE BACKGROUND READS THE PAGE ON SCREEN AGAIN (E8, 13 Nov 2026; the owner, 12 Nov: «every push
// FCM notification should refresh its relevant page»). A push that arrives while the app is in the background is shown by
// the system and never heard by the app, so the page left on screen kept what it showed until something else read it. Back
// in the foreground it reads once, as on a push heard; a glance at the notification shade (inactive, then resumed) reads
// nothing, because the app never left the foreground and a push then is heard as usual. A page covered by another, or a
// hidden tab, reads when it is shown again. Driven through the binding, as Flutter tells a real app.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

class _Counter {
  int reads = 0;
}

class _Probe extends StatefulWidget {
  const _Probe(this.counter, {this.label = 'الصفحة'});
  final _Counter counter;
  final String label;

  @override
  State<_Probe> createState() => _ProbeState();
}

class _ProbeState extends State<_Probe> with ReadsAgainWhenShown<_Probe> {
  @override
  Future<void> readAgain() async => widget.counter.reads++;

  @override
  Widget build(BuildContext context) => Scaffold(body: Center(child: Text(widget.label)));
}

Future<GlobalKey<NavigatorState>> _app(WidgetTester tester, Widget home) async {
  final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(navigatorKey: nav, home: home),
  ));
  await tester.pump();
  return nav;
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// What Flutter tells the app as it goes [through], one state at a time.
Future<void> _go(WidgetTester tester, List<AppLifecycleState> through) async {
  for (final AppLifecycleState state in through) {
    tester.binding.handleAppLifecycleStateChanged(state);
    await tester.pump();
  }
  await _frames(tester);
}

const List<AppLifecycleState> _toTheBackground = <AppLifecycleState>[
  AppLifecycleState.inactive,
  AppLifecycleState.hidden,
  AppLifecycleState.paused,
];
const List<AppLifecycleState> _backToTheForeground = <AppLifecycleState>[
  AppLifecycleState.hidden,
  AppLifecycleState.inactive,
  AppLifecycleState.resumed,
];

void main() {
  testWidgets('BACK FROM THE BACKGROUND, the page on screen reads once; going away reads nothing; each return reads again',
      (WidgetTester tester) async {
    final _Counter page = _Counter();
    await _app(tester, _Probe(page));
    expect(page.reads, 0, reason: 'opening is the page\'s own read');

    await _go(tester, _toTheBackground);
    expect(page.reads, 0, reason: 'going away reads nothing');
    await _go(tester, _backToTheForeground);
    expect(page.reads, 1);

    await _go(tester, _toTheBackground);
    await _go(tester, _backToTheForeground);
    expect(page.reads, 2, reason: 'each return, not only the first');
  });

  testWidgets('A GLANCE at the notification shade or a system dialog (inactive, then resumed) reads nothing', (WidgetTester tester) async {
    final _Counter page = _Counter();
    await _app(tester, _Probe(page));
    await _go(tester, <AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.resumed]);
    expect(page.reads, 0, reason: 'the app never left the foreground: a push then is heard as usual');

    await _go(tester, <AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.inactive,
        AppLifecycleState.resumed]);
    expect(page.reads, 1, reason: 'hidden is away, even without paused');

    await _go(tester, <AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.resumed]);
    expect(page.reads, 1, reason: 'the return was counted once: a glance after it is still only a glance');
  });

  testWidgets('a page COVERED by another reads nothing on the way back; it reads when shown again, once', (WidgetTester tester) async {
    final _Counter under = _Counter();
    final _Counter top = _Counter();
    final GlobalKey<NavigatorState> nav = await _app(tester, _Probe(under, label: 'تحت'));
    unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => _Probe(top, label: 'فوق'))));
    await _frames(tester);
    expect(find.text('فوق'), findsOneWidget, reason: 'the cover is shown, or this proves nothing');

    await _go(tester, _toTheBackground);
    await _go(tester, _backToTheForeground);
    expect(top.reads, 1);
    expect(under.reads, 0);

    nav.currentState!.pop();
    await _frames(tester);
    expect(under.reads, 1, reason: 'its return reads it, and the app coming back earlier adds nothing');
  });

  testWidgets('a HIDDEN TAB stays quiet on the way back; the tab shown reads', (WidgetTester tester) async {
    final _Counter shown = _Counter();
    final _Counter hidden = _Counter();
    await _app(
      tester,
      IndexedStack(
        index: 0,
        children: <Widget>[
          TickerMode(enabled: true, child: _Probe(shown, label: 'الأول')),
          TickerMode(enabled: false, child: _Probe(hidden, label: 'الثاني')),
        ],
      ),
    );
    await _go(tester, _toTheBackground);
    await _go(tester, _backToTheForeground);
    expect(shown.reads, 1);
    expect(hidden.reads, 0);
  });

  testWidgets('a page CLOSED while the app was away reads nothing when it comes back', (WidgetTester tester) async {
    final _Counter page = _Counter();
    await _app(tester, _Probe(page));
    await _go(tester, _toTheBackground);
    await tester.pumpWidget(const SizedBox());
    await _go(tester, _backToTheForeground);
    expect(page.reads, 0);
  });
}
