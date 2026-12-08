// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "add a badge that is on top of all the screens that says verified, like the site now".
// It is a band under the navigator (SealFrame), because a badge laid over the bottom of a screen covers the tab
// bar and the call and chat bars. What is held here: nothing is ever under it, the screens are told the room they
// really have, the keyboard has the bottom to itself, showing and hiding it never rebuilds a screen, and the
// launch's handoff frame is untouched.
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show MethodCall, MethodChannel;
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/sbc_seal.dart';
import 'package:real_state/main.dart' show restartApp;
import 'package:real_state/ui/pages/splash_page.dart';
import 'package:real_state/ui/pages/welcome_screen.dart';
import 'package:real_state/ui/widgets/sbc_seal_strip.dart';

/// 1080×2400 at 2.625 is 411×914 logical, with a 34 dp gesture bar under it.
const double _width = 411, _height = 914, _gesture = 34;

/// A screen with a tab bar at its bottom and a counter of how often it was built from nothing.
class _Screen extends StatefulWidget {
  const _Screen({required this.onInit, required this.onMedia});
  final VoidCallback onInit;
  final void Function(MediaQueryData) onMedia;
  @override
  State<_Screen> createState() => _ScreenState();
}

class _ScreenState extends State<_Screen> {
  @override
  void initState() {
    super.initState();
    widget.onInit();
  }

  @override
  Widget build(BuildContext context) {
    widget.onMedia(MediaQuery.of(context));
    return Scaffold(
      body: const SizedBox.expand(),
      bottomNavigationBar: SafeArea(child: Container(key: const Key('bar'), height: 60, color: Colors.teal)),
    );
  }
}

class _Probe {
  int built = 0;
  late MediaQueryData media;
}

Future<_Probe> _pump(WidgetTester tester, {bool held = false, Future<void> Function()? onOpen}) async {
  tester.view.physicalSize = const Size(_width * 2.625, _height * 2.625);
  tester.view.devicePixelRatio = 2.625;
  tester.view.padding = const FakeViewPadding(bottom: _gesture * 2.625);
  tester.view.viewPadding = const FakeViewPadding(bottom: _gesture * 2.625);
  addTearDown(tester.view.reset);
  SealFrame.held.value = held;
  addTearDown(() => SealFrame.held.value = true);
  final _Probe probe = _Probe();
  await tester.pumpWidget(ScreenUtilInit(
    key: UniqueKey(),
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext context, Widget? navigator) => SealFrame(onOpen: onOpen, child: navigator!),
      home: _Screen(onInit: () => probe.built++, onMedia: (MediaQueryData m) => probe.media = m),
    ),
  ));
  await tester.pumpAndSettle();
  return probe;
}

void main() {
  testWidgets('NOTHING IS UNDER THE BAND: the tab bar ends where it begins, and the band ends at the screen\'s edge',
      (WidgetTester tester) async {
    await _pump(tester);
    final Rect band = tester.getRect(find.byType(InkWell));
    final Rect bar = tester.getRect(find.byKey(const Key('bar')));
    expect(find.text(sbcSealTitle), findsOneWidget);
    expect(find.text(sbcSealLine), findsOneWidget);
    expect(find.text(sbcSealTapHint), findsOneWidget, reason: 'the band says it can be pressed («اضغط للتحقق»)');
    expect(bar.bottom, lessThanOrEqualTo(band.top + 0.01), reason: 'the band covers the tab bar');
    expect(band.bottom, closeTo(_height, 0.01));
    expect(band.height, closeTo(SealFrame.stripHeight + _gesture, 0.01), reason: 'it covers the gesture bar\'s inset too');
    expect(band.width, closeTo(_width, 0.01));
  });

  testWidgets('THE SCREEN IS TOLD THE ROOM IT HAS: shorter by the band, and its bottom inset is not counted twice',
      (WidgetTester tester) async {
    final _Probe p = await _pump(tester);
    expect(p.media.size.height, closeTo(_height - SealFrame.stripHeight - _gesture, 0.01));
    expect(p.media.padding.bottom, 0);
    expect(p.media.viewPadding.bottom, 0);

    SealFrame.held.value = true;
    await tester.pumpAndSettle();
    expect(find.text(sbcSealTitle), findsNothing);
    expect(p.media.size.height, closeTo(_height, 0.01));
    expect(p.media.padding.bottom, closeTo(_gesture, 0.01), reason: 'with no band the screen has its own inset again');
  });

  testWidgets('HELD, it is not there at all: the launch\'s first frame has the whole screen, as it always had',
      (WidgetTester tester) async {
    final _Probe p = await _pump(tester, held: true);
    expect(find.text(sbcSealTitle), findsNothing);
    expect(tester.getRect(find.byKey(const Key('bar'))).bottom, closeTo(_height - _gesture, 0.01));
    expect(p.media.size.height, closeTo(_height, 0.01));
  });

  testWidgets('THE KEYBOARD HAS THE BOTTOM: the band is gone the moment it is up and back when it is down',
      (WidgetTester tester) async {
    final _Probe p = await _pump(tester);
    expect(find.text(sbcSealTitle), findsOneWidget);

    // the keyboard takes 300 dp, and Android then reports the gesture bar's padding as spent
    tester.view.viewInsets = const FakeViewPadding(bottom: 300 * 2.625);
    tester.view.padding = FakeViewPadding.zero;
    await tester.pump();
    expect(find.text(sbcSealTitle), findsNothing, reason: 'on the very frame the keyboard is up, not a slide later');
    expect(p.media.size.height, closeTo(_height, 0.01), reason: 'the keyboard\'s own resize is the only one');
    expect(p.media.viewInsets.bottom, closeTo(300, 0.01));

    tester.view.viewInsets = FakeViewPadding.zero;
    tester.view.padding = const FakeViewPadding(bottom: _gesture * 2.625);
    await tester.pumpAndSettle();
    expect(find.text(sbcSealTitle), findsOneWidget);
  });

  testWidgets('SHOWING AND HIDING IT LEAVES THE SCREEN ALONE: the one built at launch is the one still there',
      (WidgetTester tester) async {
    final _Probe p = await _pump(tester, held: true);
    expect(p.built, 1);
    SealFrame.held.value = false;
    await tester.pumpAndSettle();
    tester.view.viewInsets = const FakeViewPadding(bottom: 300 * 2.625);
    await tester.pump();
    tester.view.viewInsets = FakeViewPadding.zero;
    await tester.pumpAndSettle();
    SealFrame.held.value = true;
    await tester.pumpAndSettle();
    expect(p.built, 1, reason: 'a state lost here is a form emptied under somebody typing into it');
  });

  testWidgets('A TAP ON THE BAND OPENS THE CENTRE\'S PAGE (the test\'s own hook, not a browser)',
      (WidgetTester tester) async {
    int opened = 0;
    await _pump(tester, onOpen: () async => opened++);
    await tester.tap(find.text(sbcSealTitle));
    expect(opened, 1);
    await tester.tap(find.text(sbcSealTapHint));
    expect(opened, 2, reason: 'the hint is part of the button');
    opened = 1;
    await tester.tapAt(const Offset(_width / 2, _height - 4)); // in the gesture bar's inset: the band is tappable all the way down
    expect(opened, 2);
  });

  /// The band's own tap (no hook of the test's), over a centre that answers with [seal] (or fails), and a browser that writes every launch down.
  Future<List<String>> tapBandOver(WidgetTester tester, Future<http.Response> Function(http.Request) centre) async {
    final List<String> launched = <String>[];
    const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
      if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}');
      return true;
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
    await _pump(tester);
    await http.runWithClient(() async {
      await tester.tap(find.text(sbcSealTapHint));
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
    }, () => MockClient(centre));
    return launched;
  }

  testWidgets('A TAP ON THE BAND OPENS THE VERIFICATION PAGE DIRECTLY (owner, 12 Nov 2026), the seal page being read for its link',
      (WidgetTester tester) async {
    const String certificate = 'https://eauthenticate.saudibusiness.gov.sa/certificate-details/0000334048?vt=1.WGT.1794511788.abc.def';
    final List<Uri> asked = <Uri>[];
    final List<String> launched = await tapBandOver(tester, (http.Request r) async {
      asked.add(r.url);
      return http.Response('<a class="sbc-link" href="$certificate" target="_blank">عرض التحقق</a>', 200,
          headers: const <String, String>{'content-type': 'text/html; charset=utf-8'});
    });
    expect(launched, <String>[certificate], reason: 'the page that checks the store, not a page to press on');
    expect(asked, <Uri>[sbcSealPageUri()], reason: 'one read, of the seal page, and only because somebody tapped');
  });

  testWidgets('A TAP ON THE BAND, WHEN THE CENTRE CANNOT BE READ, OPENS THE SEAL PAGE AS IT ALWAYS DID', (WidgetTester tester) async {
    final List<String> launched = await tapBandOver(tester, (http.Request r) async => throw http.ClientException('no network'));
    expect(launched, <String>[sbcSealPageUri().toString()]);
  });

  testWidgets('NOTHING IS ASKED OF THE CENTRE UNTIL SOMEBODY TAPS', (WidgetTester tester) async {
    final List<Uri> asked = <Uri>[];
    await http.runWithClient(() async {
      await _pump(tester);
      await tester.pump(const Duration(seconds: 1));
    }, () => MockClient((http.Request r) async {
      asked.add(r.url);
      return http.Response('', 200);
    }));
    expect(find.text(sbcSealTapHint), findsOneWidget);
    expect(asked, isEmpty);
  });

  testWidgets('IT IS READ OUT AS A BUTTON, by the same words the eye reads', (WidgetTester tester) async {
    final SemanticsHandle handle = tester.ensureSemantics();
    await _pump(tester);
    expect(
      tester.getSemantics(find.bySemanticsLabel('$sbcSealTitle، $sbcSealLine')),
      matchesSemantics(label: '$sbcSealTitle، $sbcSealLine', hint: 'يفتح صفحة التوثيق', isButton: true, hasTapAction: true),
    );
    handle.dispose();
  });

  testWidgets('THE LAUNCH: no band on the splash\'s first frame, none while it routes, in once the destination has landed',
      (WidgetTester tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    try {
      tester.view.physicalSize = const Size(_width * 2.625, _height * 2.625);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      SealFrame.held.value = true; // the state at process start
      // MainActivity has removed the OS launch screen when the splash asks, so the splash goes on at once.
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(launchScreenChannel, (MethodCall call) async => call.method == 'awaitGone' ? true : null);
      addTearDown(() =>
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(launchScreenChannel, null));
      await tester.pumpWidget(ScreenUtilInit(
        key: UniqueKey(),
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          builder: (BuildContext context, Widget? navigator) => SealFrame(child: navigator!),
          home: const SplashPage(),
        ),
      ));
      expect(find.byType(SplashPage), findsOneWidget);
      expect(find.text(sbcSealTitle), findsNothing, reason: 'the handoff frame is the OS launch screen\'s, to the pixel');

      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300)); // mid cross-fade
      expect(find.text(sbcSealTitle), findsNothing);

      await tester.pump(const Duration(milliseconds: 100)); // past AppMotion.slow: the destination has landed
      await tester.pumpAndSettle();
      expect(find.byType(WelcomePage), findsOneWidget);
      expect(find.text(sbcSealTitle), findsOneWidget);
    } finally {
      debugDefaultTargetPlatformOverride = null;
      SealFrame.held.value = true;
    }
  });

  testWidgets('A RESTART HOLDS IT AGAIN: a rebirth lands on the splash, whose first frame must not carry the band',
      (WidgetTester tester) async {
    SealFrame.held.value = false;
    addTearDown(() => SealFrame.held.value = true);
    await tester.pumpWidget(Phoenix(
      child: MaterialApp(
        home: Builder(
          builder: (BuildContext context) => TextButton(onPressed: () => restartApp(context), child: const Text('restart')),
        ),
      ),
    ));
    await tester.tap(find.text('restart'));
    await tester.pump();
    expect(SealFrame.held.value, isTrue);
  });

  test('WIRED: the app wraps every route in it, the splash lets it go, the copy is the profile row\'s', () {
    // Code only: a line commented out must not satisfy a check that it is there.
    String code(String path) => File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
    // The band wraps the navigator directly; the app's one minute clock (F-sweep F38) may sit above it, and is pinned in
    // minute_clock_sites_test.dart.
    expect(
      RegExp(r'builder: \(BuildContext context, Widget\? navigator\) =>\s*(MinuteClockScope\(child: )?SealFrame\(child: navigator \?\? const SizedBox\.shrink\(\)\)')
          .hasMatch(code('lib/main.dart')),
      isTrue,
    );
    expect(code('lib/ui/pages/splash_page.dart'), contains('SealFrame.held.value = false;'));

    final String profile = File('lib/ui/pages/profile_page.dart').readAsStringSync();
    expect(profile, contains("title: '$sbcSealTitle'"));
    expect(profile, contains("value: '$sbcSealLine'"));
    expect(File('lib/ui/widgets/sbc_seal_strip.dart').readAsStringSync(), contains('openSbcVerification(toastContext)'),
        reason: 'the band opens the page the row opens: the verification page');
    expect(profile, contains('await openSbcVerification(context);'));
  });
}
