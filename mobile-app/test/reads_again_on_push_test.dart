// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PUSH HEARD WHILE THE APP IS OPEN READS THE PAGE ON SCREEN AGAIN (the owner, 12 Nov 2026, first-hand: «every push
// FCM notification should refresh its relevant page»; seen when an approved property's page kept its old status). The
// push goes through PushService's own foreground handler, as a real one does; the page is a probe with
// ReadsAgainWhenShown that counts its reads. A chat message's push does not: its conversation has its own nudge. A notice
// about a conversation does (14 Nov: a deal's names it, and it is a notice by its type). A page covered by another, or a
// hidden tab, reads nothing: it reads when it is shown again (reads_again_when_shown_test.dart).
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _id = '01a0c1d2-0000-7000-8000-0000000000e1';

RemoteMessage _push(String targetType, {String type = 'moderation'}) => RemoteMessage(
      data: <String, dynamic>{'type': type, 'targetType': targetType, 'targetId': _id},
      notification: const RemoteNotification(title: 'تمت الموافقة على إعلانك', body: 'إعلانك منشور الآن'),
    );

class _Counter {
  int reads = 0;
  Completer<void>? hold;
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
  Future<void> readAgain() async {
    widget.counter.reads++;
    await widget.counter.hold?.future;
  }

  // Sized by the screen, as every page is (ScreenUtil): a keyboard or a turn changes it, and the page is told again.
  @override
  Widget build(BuildContext context) =>
      Scaffold(body: Center(child: Text(widget.label, textScaler: TextScaler.linear(MediaQuery.sizeOf(context).width > 0 ? 1 : 1))));
}

Future<void> _app(WidgetTester tester, Widget home) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      navigatorKey: PushService.instance.navigatorKey,
      home: home,
    ),
  ));
  await tester.pump();
}

/// The frame the read waits for, then the in-app banner's own timer run out, so a test leaves nothing pending.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(seconds: 1));
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  testWidgets('a push reads the page on screen again, once; a chat push does not', (WidgetTester tester) async {
    final _Counter page = _Counter();
    await _app(tester, _Probe(page));
    expect(page.reads, 0, reason: 'opening is the page\'s own read, not a read again');

    PushService.instance.foregroundForTesting(_push('property'));
    await _settle(tester);
    expect(page.reads, 1);

    PushService.instance.foregroundForTesting(_push('chat', type: 'newMessage'));
    await _settle(tester);
    expect(page.reads, 1, reason: 'a chat message reads its conversation again (ChatNudge), not the page on screen');

    PushService.instance.foregroundForTesting(_push('request'));
    await _settle(tester);
    expect(page.reads, 2, reason: 'each push heard reads again, not only the first');

    PushService.instance.foregroundForTesting(_push('chat', type: 'dealDeclined'));
    await _settle(tester);
    expect(page.reads, 3, reason: 'a notice about a conversation is a notice: the page on screen (a room\'s deal strip) reads again');
  });

  testWidgets('a page covered by another reads nothing on a push; the page on top reads', (WidgetTester tester) async {
    final _Counter under = _Counter();
    final _Counter top = _Counter();
    await _app(tester, _Probe(under, label: 'تحت'));
    unawaited(PushService.instance.navigatorKey.currentState!
        .push(MaterialPageRoute<void>(builder: (_) => _Probe(top, label: 'فوق'))));
    await _settle(tester);
    expect(find.text('فوق'), findsOneWidget, reason: 'the cover is shown, or this proves nothing');

    PushService.instance.foregroundForTesting(_push('property'));
    await _settle(tester);
    expect(top.reads, 1);
    expect(under.reads, 0, reason: 'a covered page reads when it is shown again, not while covered');

    PushService.instance.navigatorKey.currentState!.pop();
    await _settle(tester);
    expect(under.reads, 1, reason: 'the pop reads it once (its return), and the push heard earlier adds nothing');
  });

  testWidgets('a hidden tab stays quiet on a push; the tab shown reads', (WidgetTester tester) async {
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

    PushService.instance.foregroundForTesting(_push('listing'));
    await _settle(tester);
    expect(shown.reads, 1);
    expect(hidden.reads, 0);
  });

  testWidgets('a read still out is not asked again by a second push', (WidgetTester tester) async {
    final _Counter page = _Counter()..hold = Completer<void>();
    await _app(tester, _Probe(page));

    PushService.instance.foregroundForTesting(_push('property'));
    await tester.pump();
    await tester.pump();
    expect(page.reads, 1);
    PushService.instance.foregroundForTesting(_push('property'));
    await tester.pump();
    await tester.pump();
    expect(page.reads, 1, reason: 'the first read is still out');

    page.hold!.complete();
    page.hold = null;
    await tester.pump();
    PushService.instance.foregroundForTesting(_push('property'));
    await _settle(tester);
    expect(page.reads, 2, reason: 'once the read is back, the next push reads again');
  });

  testWidgets('a page closed stops listening for pushes, after its screen changed size too', (WidgetTester tester) async {
    final _Counter page = _Counter();
    await _app(tester, _Probe(page));
    expect(ShownPageNudge.hasListener, isTrue, reason: 'the page listens, or this proves nothing');
    // The screen changes size (a keyboard, a turn): the page is told its surroundings changed, and listens once still.
    tester.view.physicalSize = const Size(1200, 2400);
    addTearDown(tester.view.reset);
    await tester.pump();
    PushService.instance.foregroundForTesting(_push('property'));
    await _settle(tester);
    expect(page.reads, 1);

    await tester.pumpWidget(const SizedBox());
    expect(ShownPageNudge.hasListener, isFalse);
    ShownPageNudge.pushHeard();
    await tester.pump();
    expect(page.reads, 1);
  });
}
