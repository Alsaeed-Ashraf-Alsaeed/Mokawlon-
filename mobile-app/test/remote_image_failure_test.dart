// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's small batch, A-IMG (R-1): a LADDERED photograph (a `t2_` object, with its small and medium rungs) whose loads all fail left a skeleton
// shimmering for ever and never drew the stock picture: when the rung asked first was missing, `_fullSizeWithPreview` put the medium rung under the
// full size, and the medium rung's own `onError` said `_loading()`. A pre-ladder photograph always drew the stock picture (its one layer says
// `_fallback()`); the laddered one is now the same. By layer, after the fix:
//   * the preview still LOADING draws its skeleton (its own frame placeholder), the preview FAILED draws the stock picture;
//   * the full size on top stays transparent until it lands (no placeholder while a preview is under it) and says nothing if it fails, so a
//     failed full size never paints the stock picture over a preview that loaded;
//   * both fail: the stock picture and no skeleton. Preview failed, full size loads: the stock picture for a moment, then the photograph fades in
//     over it (the review's accepted trade: it needs a `t2_` photograph whose medium rung is missing while its full size exists, a broken ladder).
// No seam in the widget: the failure is walked by hand ([walkFailures]), each load's own `errorBuilder` in turn.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/home/animations.dart' show SkeletonBox;
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/quotes/person_avatar.dart';

import 'remote_image_failure_support.dart';

/// A photograph with the whole ladder (the new store's public address), and the rungs a failing run asks for.
const String _gone = 'https://store.invalid/public/images/t2_gone.webp';
const String _goneSmall = 'https://store.invalid/public/images/t2_gone_s.webp';
const String _goneMedium = 'https://store.invalid/public/images/t2_gone_m.webp';

/// A pre-ladder photograph: no smaller rung can be addressed for it.
const String _legacy = 'https://store.invalid/gone.jpg';

/// The phone of the render the finding came from (`Small_Phone`, density 2.625).
void _phone(WidgetTester tester) {
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
}

Future<void> _pump(WidgetTester tester, Widget photo, {double width = 28, double height = 28}) =>
    tester.pumpWidget(failureHost(photo, width: width, height: height));

Finder _skeletons() => find.byType(SkeletonBox);

/// A photograph needing the full rung (1050 device pixels across at 2.625), so the medium rung is painted under it.
const Widget _big = RemoteImage(url: _gone, width: 400, height: 300, fallbackAsset: kCustomerPictureAsset);

void main() {
  group('T1: every load of a laddered photograph fails: the stock picture, never a skeleton', () {
    testWidgets('a small box (an avatar\'s): the small rung, then the medium rung under the full size, both gone', (WidgetTester tester) async {
      _phone(tester);
      await _pump(tester, const RemoteImage(url: _gone, width: 28, height: 28, fallbackAsset: kCustomerPictureAsset));
      expect(pendingNetworkImages(tester).map(urlOf), <String>[_goneSmall], reason: 'the smallest rung that fills the box is asked first');
      expect(_skeletons(), findsOneWidget, reason: 'CONTROL: in flight, its own skeleton');

      final List<String> steps = await walkFailures(tester, scope: find.byType(RemoteImage));
      expect(steps, hasLength(2), reason: 'the small rung, then the pair under it: $steps');
      expect(steps[1], startsWith('round 1: $_goneMedium, $_gone fail'), reason: 'the medium rung under the full size: ${steps[1]}');
      expect(pendingNetworkImages(tester), isEmpty, reason: 'nothing is left waiting: $steps');
      expect(assetsDrawn(tester), <String>[kCustomerPictureAsset], reason: 'the stock picture is drawn, once: $steps');
      expect(_skeletons(), findsNothing, reason: 'and no skeleton shimmers for ever: $steps');
    });

    testWidgets('a box that needs the full size: the medium rung under it, both gone', (WidgetTester tester) async {
      _phone(tester);
      await _pump(tester, _big, width: 400, height: 300);
      expect(pendingNetworkImages(tester).map(urlOf), <String>[_goneMedium, _gone], reason: 'the preview first, the full size on top');
      final List<String> steps = await walkFailures(tester, scope: find.byType(RemoteImage), width: 400, height: 300);
      expect(steps, hasLength(1), reason: '$steps');
      expect(assetsDrawn(tester), <String>[kCustomerPictureAsset], reason: '$steps');
      expect(_skeletons(), findsNothing, reason: '$steps');
    });
  });

  testWidgets('T2: in flight, with nothing answered, a laddered photograph draws ONE skeleton: the preview\'s, and none from the full layer', (WidgetTester tester) async {
    _phone(tester);
    await _pump(tester, _big, width: 400, height: 300);
    final Finder images = find.byType(Image);
    expect(images, findsNWidgets(2), reason: 'the preview and the full size');
    expect(_skeletons(), findsOneWidget, reason: 'one skeleton in all');
    expect(find.descendant(of: images.first, matching: _skeletons()), findsOneWidget, reason: 'it is the preview\'s own');
    expect(find.descendant(of: images.last, matching: _skeletons()), findsNothing,
        reason: 'the full size draws none: a skeleton faded in over a picture already on screen is a downgrade');
  });

  testWidgets('T3 (control): the full size fails ALONE: it says nothing, never the stock picture over a preview that loaded', (WidgetTester tester) async {
    _phone(tester);
    await _pump(tester, _big, width: 400, height: 300);
    final Image full = pendingNetworkImages(tester).singleWhere((Image i) => urlOf(i) == _gone);
    final Widget drawn = failed(tester, full);
    expect(drawn, isA<SizedBox>(), reason: 'the empty box the layer says for a failed full size');
    expect(<double?>[(drawn as SizedBox).width, drawn.height], <double?>[0, 0]);
    expect(drawn.child, isNull);
  });

  testWidgets('T4: the PREVIEW fails while the full size is still loading: the stock picture, no skeleton (the accepted trade, pinned so a change is a decision)',
      (WidgetTester tester) async {
    _phone(tester);
    await _pump(tester, _big, width: 400, height: 300);
    final List<Image> pending = pendingNetworkImages(tester);
    final Image preview = pending.singleWhere((Image i) => urlOf(i) == _goneMedium);
    final Image full = pending.singleWhere((Image i) => urlOf(i) == _gone);
    await tester.pumpWidget(failureHost(Stack(children: <Widget>[failed(tester, preview), full]), width: 400, height: 300));
    expect(assetsDrawn(tester), <String>[kCustomerPictureAsset], reason: 'the stock picture, under the photograph that may still land');
    expect(_skeletons(), findsNothing);
    expect(pendingNetworkImages(tester).map(urlOf), <String>[_gone], reason: 'the full size is still asked');
  });

  testWidgets('T5: the FULL size fails first and the preview later: no skeleton once both are walked, and the stock picture once', (WidgetTester tester) async {
    _phone(tester);
    await _pump(tester, _big, width: 400, height: 300);
    final List<Image> pending = pendingNetworkImages(tester);
    final Image preview = pending.singleWhere((Image i) => urlOf(i) == _goneMedium);
    final Image full = pending.singleWhere((Image i) => urlOf(i) == _gone);

    await tester.pumpWidget(failureHost(Stack(children: <Widget>[preview, failed(tester, full)]), width: 400, height: 300));
    expect(_skeletons(), findsOneWidget, reason: 'the preview is still loading: its own skeleton');
    expect(assetsDrawn(tester), isEmpty, reason: 'and the stock picture waits for its failure');

    await tester.pumpWidget(failureHost(Stack(children: <Widget>[failed(tester, preview), failed(tester, full)]), width: 400, height: 300));
    expect(_skeletons(), findsNothing, reason: 'both walked: no skeleton');
    expect(assetsDrawn(tester), <String>[kCustomerPictureAsset], reason: 'the stock picture, once');
  });

  group('T6: a pre-ladder photograph (no rung to fall back to) says the stock picture at once, and its one layer keeps its skeleton while loading', () {
    testWidgets('with a stock picture', (WidgetTester tester) async {
      _phone(tester);
      await _pump(tester, const RemoteImage(url: _legacy, width: 28, height: 28, fallbackAsset: kCustomerPictureAsset));
      expect(pendingNetworkImages(tester).map(urlOf), <String>[_legacy]);
      expect(_skeletons(), findsOneWidget, reason: 'in flight: its own skeleton, since no preview is under it');
      final List<String> steps = await walkFailures(tester, scope: find.byType(RemoteImage));
      expect(steps, hasLength(1), reason: 'one failure is all of it: $steps');
      expect(assetsDrawn(tester), <String>[kCustomerPictureAsset]);
      expect(_skeletons(), findsNothing);
    });

    testWidgets('with an icon and no stock picture: the icon\'s box', (WidgetTester tester) async {
      _phone(tester);
      await _pump(tester, const RemoteImage(url: _legacy, width: 28, height: 28, fallbackIcon: Icons.person));
      final List<String> steps = await walkFailures(tester, scope: find.byType(RemoteImage));
      expect(steps, hasLength(1), reason: '$steps');
      expect(find.byIcon(Icons.person), findsOneWidget);
      expect(assetsDrawn(tester), isEmpty);
      expect(_skeletons(), findsNothing);
    });
  });

  group('T8: an avatar over a failing laddered url draws the person\'s stock picture by role (the D1 case), and no skeleton', () {
    Future<void> pumpApp(WidgetTester tester, Widget avatar) => tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: Center(child: avatar))),
        ));

    for (final bool contractor in <bool>[true, false]) {
      testWidgets('PersonAvatar of a ${contractor ? 'contractor' : 'customer'}', (WidgetTester tester) async {
        _phone(tester);
        await pumpApp(tester, PersonAvatar(url: _gone, contractor: contractor));
        expect(pendingNetworkImages(tester).map(urlOf), <String>[_goneSmall]);
        final List<String> steps = await walkFailures(tester, scope: find.byType(PersonAvatar));
        expect(assetsDrawn(tester), <String>[personPictureAsset(contractor: contractor)], reason: 'the role\'s picture, and not the other\'s: $steps');
        expect(assetsDrawn(tester), isNot(contains(personPictureAsset(contractor: !contractor))));
        expect(_skeletons(), findsNothing, reason: '$steps');
      });
    }

    testWidgets('RemoteAvatar with a stock picture, and with none (the person icon)', (WidgetTester tester) async {
      _phone(tester);
      await pumpApp(tester, const RemoteAvatar(url: _gone, radius: 14, fallbackAsset: kCustomerPictureAsset));
      await walkFailures(tester, scope: find.byType(RemoteAvatar));
      expect(assetsDrawn(tester), <String>[kCustomerPictureAsset]);
      expect(_skeletons(), findsNothing);

      await pumpApp(tester, const RemoteAvatar(url: _gone, radius: 14));
      await walkFailures(tester, scope: find.byType(RemoteAvatar));
      expect(find.byIcon(Icons.person), findsOneWidget, reason: 'no stock picture: the person icon');
      expect(assetsDrawn(tester), isEmpty);
      expect(_skeletons(), findsNothing);
    });
  });
}
