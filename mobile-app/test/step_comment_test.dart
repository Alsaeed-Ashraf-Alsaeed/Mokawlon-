// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The widgets Design A draws a step's message with (offrw B6; the owner, 23 Nov 2026: «I pick design A»; plan §6.9). Held here:
//   * APP-DA-BIDI: a MESSAGE takes the direction of its OWN text, as the server isolates a quoted message: the first strong letter; the
//     writer's NAME keeps the page's direction, isolated by U+2068…U+2069, and stays beside the picture (review A F3, review B L-2);
//   * APP-DA-RTL: the picture sits on the START side outside the bubble, and the elbow leaves the rail on the start side and runs
//     into the picture, in right-to-left AND in left-to-right (the painter is checked on its pixels);
//   * APP-ID, the picture: a stock picture by role where a person has none, the person's own where they have one, 28 across.
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar, kContractorPictureAsset, kCustomerPictureAsset;
import 'package:real_state/ui/widgets/quotes/person_avatar.dart';
import 'package:real_state/ui/widgets/quotes/step_comment.dart';

Future<void> _host(WidgetTester tester, Widget child, {TextDirection dir = TextDirection.rtl, double width = 360, double scale = 1.0}) async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, 4000 * 3);
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: dir,
        child: Scaffold(
          body: SingleChildScrollView(
            child: Padding(padding: const EdgeInsets.all(40), child: SizedBox(width: width - 80, child: child)),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

const PathWriter _them = PathWriter(name: 'سعيد', imageUrl: '', contractor: true);

void main() {
  group('APP-DA-BIDI: a message reads in the direction of its own first strong letter', () {
    const Map<String, TextDirection> cases = <String, TextDirection>{
      'ميزانيتي محدودة': TextDirection.rtl,
      '150 ألف ريال شامل': TextDirection.rtl,
      '١٥٠ ألف ريال': TextDirection.rtl,
      '«ok» هذا مناسب': TextDirection.ltr,
      'Hello, I accept': TextDirection.ltr,
      '150,000 SAR all in': TextDirection.ltr,
      '٥٠٠ and more': TextDirection.ltr,
      '  😀 Good price': TextDirection.ltr,
      '😀 سعر مناسب': TextDirection.rtl,
      'שלום': TextDirection.rtl,
    };
    cases.forEach((String text, TextDirection want) {
      test('«$text» reads $want, whichever the page is', () {
        expect(stepMessageDirection(text, fallback: TextDirection.rtl), want);
        expect(stepMessageDirection(text, fallback: TextDirection.ltr), want);
      });
    });

    for (final String neutral in <String>['150000', '٥٠٠٠', '...', '😀', '', '  ', '12 - 15']) {
      test('«$neutral» has no strong letter: it keeps the page\'s own direction', () {
        expect(stepMessageDirection(neutral, fallback: TextDirection.rtl), TextDirection.rtl);
        expect(stepMessageDirection(neutral, fallback: TextDirection.ltr), TextDirection.ltr);
      });
    }

    testWidgets('an English message in an Arabic page is drawn left to right at its own left edge; an Arabic one right to left', (WidgetTester tester) async {
      await _host(
        tester,
        const Column(children: <Widget>[
          StepComment(key: ValueKey<String>('en'), writer: _them, message: 'I can do it for less', reach: 26, messageKey: ValueKey<String>('enText'), nameKey: ValueKey<String>('enName')),
          StepComment(key: ValueKey<String>('ar'), writer: _them, message: 'أقدر أنفذه بسعر أقل', reach: 26, messageKey: ValueKey<String>('arText'), nameKey: ValueKey<String>('arName')),
        ]),
      );
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('enText'))).textDirection, TextDirection.ltr);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('arText'))).textDirection, TextDirection.rtl);
      // The NAME does not follow the message: it keeps the page's direction (A-F3, B-L-2), so it stays beside the picture.
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('enName'))).textDirection, TextDirection.rtl);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('arName'))).textDirection, TextDirection.rtl);
      final double enBubbleLeft = tester.getTopLeft(find.ancestor(of: find.byKey(const ValueKey<String>('enText')), matching: find.byType(Container)).first).dx;
      expect(tester.getTopLeft(find.byKey(const ValueKey<String>('enText'))).dx, closeTo(enBubbleLeft + 12.w, 1.5),
          reason: 'the English message starts at the left padding of its bubble');
      final double arBubbleRight = tester.getTopRight(find.ancestor(of: find.byKey(const ValueKey<String>('arText')), matching: find.byType(Container)).first).dx;
      expect(tester.getTopRight(find.byKey(const ValueKey<String>('arText'))).dx, closeTo(arBubbleRight - 12.w, 1.5),
          reason: 'the Arabic message starts at the right padding of its bubble');
      expect(tester.takeException(), isNull);
    });

    /// The left x of the [from]..[to] slice of a Text's paragraph, in global coordinates.
    double xOf(WidgetTester tester, String key, int from, int to) {
      final RenderParagraph p = tester.renderObject<RenderParagraph>(find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.byType(RichText)));
      final List<TextBox> boxes = p.getBoxesForSelection(TextSelection(baseOffset: from, extentOffset: to));
      return p.localToGlobal(Offset(boxes.first.left, 0)).dx;
    }

    testWidgets('A-F3: the writer\'s name is an isolate in the PAGE\'s direction, so a mixed name reads in the same order under an Arabic and under an English message', (WidgetTester tester) async {
      const String name = 'مؤسسة ABC للمقاولات';
      const PathWriter mixed = PathWriter(name: name, imageUrl: '', contractor: true);
      await _host(
        tester,
        const Column(children: <Widget>[
          StepComment(writer: mixed, message: 'هذا آخر سعر', reach: 26, nameKey: ValueKey<String>('arName'), messageKey: ValueKey<String>('arText')),
          StepComment(writer: mixed, message: 'OK, 150000 final', reach: 26, nameKey: ValueKey<String>('enName'), messageKey: ValueKey<String>('enText')),
        ]),
      );
      for (final String k in <String>['arName', 'enName']) {
        final Text t = tester.widget<Text>(find.byKey(ValueKey<String>(k)));
        expect(t.data, '\u2068$name\u2069', reason: '$k: the name is wrapped in a first-strong isolate');
        expect(t.textDirection, TextDirection.rtl, reason: '$k: the page\'s direction, whatever the message is');
        // The marks take the first offset: «مؤسسة» is 1..6, «ABC» 7..10, «للمقاولات» 11..end.
        final double first = xOf(tester, k, 1, 6), latin = xOf(tester, k, 7, 10), last = xOf(tester, k, 11, name.length + 1);
        expect(first, greaterThan(latin), reason: '$k: read right to left, «مؤسسة» is the rightmost word');
        expect(latin, greaterThan(last), reason: '$k: «ABC» is between the two Arabic words');
      }
      expect(tester.getTopRight(find.byKey(const ValueKey<String>('enName'))).dx,
          closeTo(tester.getTopRight(find.ancestor(of: find.byKey(const ValueKey<String>('enText')), matching: find.byType(Container)).first).dx - 12.w, 1.5),
          reason: 'the name of an English bubble starts at the picture\'s side, not at the far end of the bubble');
      expect(tester.takeException(), isNull);
    });

    testWidgets('A-F3: a Latin name that ends in a full stop keeps it at its end in an Arabic page', (WidgetTester tester) async {
      const String name = 'Al Waha Contracting Est.';
      await _host(
        tester,
        const StepComment(writer: PathWriter(name: name, imageUrl: '', contractor: true), message: 'هذا آخر سعر', reach: 26, nameKey: ValueKey<String>('n')),
      );
      final double est = xOf(tester, 'n', name.indexOf('Est') + 1, name.length), stop = xOf(tester, 'n', name.length, name.length + 1);
      expect(stop, greaterThan(est), reason: 'the full stop is to the RIGHT of «Est»: it ends the name, it does not open it («.Est»)');
    });

    testWidgets('A-F3: in an English page an Arabic message is right to left and its name is left to right, on the picture\'s side', (WidgetTester tester) async {
      await _host(
        tester,
        const StepComment(writer: _them, message: 'أقدر أنفذه بسعر أقل', reach: 26, nameKey: ValueKey<String>('n'), messageKey: ValueKey<String>('m')),
        dir: TextDirection.ltr,
      );
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('n'))).textDirection, TextDirection.ltr);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('m'))).textDirection, TextDirection.rtl);
      final Rect avatar = tester.getRect(find.byType(PersonAvatar));
      expect(tester.getTopLeft(find.byKey(const ValueKey<String>('n'))).dx, greaterThan(avatar.right), reason: 'the name is on the side of the picture');
    });

    testWidgets('digits alone keep the page: right to left in an Arabic page, left to right in an English one', (WidgetTester tester) async {
      const Widget c = StepComment(writer: _them, message: '150000', reach: 26, messageKey: ValueKey<String>('t'));
      await _host(tester, c);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('t'))).textDirection, TextDirection.rtl);
      await _host(tester, c, dir: TextDirection.ltr);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('t'))).textDirection, TextDirection.ltr);
    });
  });

  group('APP-DA-RTL: the picture and the elbow are on the START side', () {
    for (final TextDirection dir in TextDirection.values) {
      testWidgets('${dir.name}: the picture is outside the bubble on the start side, the elbow starts one reach out and ends at the picture', (WidgetTester tester) async {
        const double reach = 26;
        await _host(tester, const StepComment(key: ValueKey<String>('c'), writer: _them, message: 'رسالة قصيرة', reach: reach), dir: dir);
        final Rect comment = tester.getRect(find.byKey(const ValueKey<String>('c')));
        final Rect avatar = tester.getRect(find.byType(PersonAvatar));
        final Rect bubble = tester.getRect(find.ancestor(of: find.text('رسالة قصيرة'), matching: find.byType(Container)).first);
        final Rect elbow = tester.getRect(find.byKey(const ValueKey<String>('stepElbow')));
        if (dir == TextDirection.rtl) {
          expect(avatar.right, closeTo(comment.right, 0.5), reason: 'the picture is at the right edge');
          expect(bubble.right, lessThan(avatar.left), reason: 'the bubble is beside the picture, not under it');
          expect(elbow.right, closeTo(comment.right + reach, 0.5), reason: 'the elbow starts one reach out to the right: on the rail');
          expect(elbow.left, greaterThan(avatar.right), reason: 'and stops short of the picture');
        } else {
          expect(avatar.left, closeTo(comment.left, 0.5));
          expect(bubble.left, greaterThan(avatar.right));
          expect(elbow.left, closeTo(comment.left - reach, 0.5));
          expect(elbow.right, lessThan(avatar.left));
        }
        expect(avatar.width, closeTo(28.r, 0.01), reason: 'a picture is 28 across');
        expect(avatar.height, closeTo(28.r, 0.01));
        // The elbow runs down to the picture's middle.
        expect(elbow.bottom, closeTo(avatar.center.dy, 0.5));
        expect(tester.takeException(), isNull);
      });
    }

    for (final TextDirection dir in TextDirection.values) {
      testWidgets('the painter draws its vertical stroke on the START edge and its run towards the picture (${dir.name})', (WidgetTester tester) async {
        const Size size = Size(24, 22);
        final ByteData? rgba = await tester.runAsync<ByteData?>(() async {
          final ui.PictureRecorder rec = ui.PictureRecorder();
          ElbowPainter(colour: kPathRail, textDirection: dir).paint(Canvas(rec), size);
          final ui.Image image = await rec.endRecording().toImage(24, 22);
          return image.toByteData(format: ui.ImageByteFormat.rawRgba);
        });
        bool ink(int x, int y) => rgba!.getUint8((y * 24 + x) * 4 + 3) > 100;
        final bool rtl = dir == TextDirection.rtl;
        final int startX = rtl ? 22 : 1, endX = rtl ? 1 : 22;
        expect(ink(startX, 2), isTrue, reason: 'the vertical stroke is on the start edge');
        expect(ink(rtl ? 1 : 22, 2), isFalse, reason: 'and not on the other');
        expect(ink(endX, 20), isTrue, reason: 'the run along the bottom reaches the far edge');
        expect(ink(startX, 20), isFalse, reason: 'the corner is rounded: no ink in the corner itself');
      });
    }
  });

  group('B-L-4: the measure that folds a message is the phone\'s own', () {
    const TextStyle style = TextStyle(fontSize: 13, height: 1.5);
    const String text = 'مرحبا بكم في تطبيق مقاولون، نبدأ العمل بعد الاتفاق مباشرة وأوفر المواد من مورد معتمد ومعروف';

    /// What a Text really lays out to: its height over the height of one line of it, at the same scale.
    Future<int> drawnLines(WidgetTester tester, double scale, double width) async {
      Future<double> heightOf(String m) async {
        await _host(tester, Align(alignment: Alignment.topCenter, child: SizedBox(width: width, child: Text(m, key: const ValueKey<String>('probe'), style: style))),
            dir: TextDirection.rtl, width: width + 80, scale: scale);
        return tester.getSize(find.byKey(const ValueKey<String>('probe'))).height;
      }

      final double one = await heightOf('مرحبا');
      return ((await heightOf(text)) / one).round();
    }

    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets('at text ×$scale it counts the lines a Text draws, in the width it is given', (WidgetTester tester) async {
        final int drawn = await drawnLines(tester, scale, 160);
        late int counted;
        await _host(tester, Builder(builder: (BuildContext context) {
          counted = messageLinesAt(context, text, style, TextDirection.rtl, 160);
          return const SizedBox.shrink();
        }), scale: scale);
        expect(counted, drawn, reason: 'the TextPainter and the Text agree at ×$scale');
        expect(counted, greaterThan(2));
      });
    }

    testWidgets('the larger the text, the more lines: the measure takes the phone\'s text scale, and a wider box fewer lines', (WidgetTester tester) async {
      final Map<double, int> at = <double, int>{};
      for (final double scale in <double>[1.0, 1.3]) {
        await _host(tester, Builder(builder: (BuildContext context) {
          at[scale] = messageLinesAt(context, text, style, TextDirection.rtl, 160);
          return const SizedBox.shrink();
        }), scale: scale);
      }
      expect(at[1.3]!, greaterThan(at[1.0]!), reason: 'a message that fits eight lines at the normal size does not at ×1.3');
      late int wide;
      await _host(tester, Builder(builder: (BuildContext context) {
        wide = messageLinesAt(context, text, style, TextDirection.rtl, 320);
        return const SizedBox.shrink();
      }));
      expect(wide, lessThan(at[1.0]!));
    });
  });

  group('the bubble\'s own tokens (plan §6.9: «bubble #F0F2F5, radius 18»; B-L-9)', () {
    testWidgets('the bubble is grey #F0F2F5 with a radius of 18 and the mock-up\'s padding, so it reads as a comment and not as bare text', (WidgetTester tester) async {
      await _host(tester, const StepComment(writer: _them, message: 'رسالة قصيرة', reach: 26));
      final Container bubble = tester.widget<Container>(find.ancestor(of: find.text('رسالة قصيرة'), matching: find.byType(Container)).first);
      final BoxDecoration decoration = bubble.decoration! as BoxDecoration;
      expect(decoration.color, const Color(0xFFF0F2F5), reason: 'white would vanish on the white card');
      expect(decoration.borderRadius, BorderRadius.circular(18.r), reason: 'a small radius reads as a square card, not a comment');
      expect(bubble.padding, EdgeInsetsDirectional.fromSTEB(12.w, 7.h, 12.w, 8.h));
    });
  });

  group('APP-ID, the picture: a stock picture by role, the person\'s own where they have one', () {
    Iterable<String> assets(WidgetTester tester) => tester
        .widgetList<Image>(find.byType(Image))
        .map((Image i) => i.image)
        .whereType<AssetImage>()
        .map((AssetImage a) => a.assetName);

    testWidgets('no url: the contractor\'s stock picture to a contractor, the customer\'s to a customer, both 28 across', (WidgetTester tester) async {
      await _host(tester, const Column(children: <Widget>[PersonAvatar(url: '', contractor: true), PersonAvatar(url: '  ', contractor: false)]));
      expect(assets(tester).toList(), <String>[kContractorPictureAsset, kCustomerPictureAsset]);
      expect(tester.getSize(find.byType(PersonAvatar).first), Size(28.r, 28.r));
      expect(tester.takeException(), isNull);
    });

    testWidgets('a url is the person\'s own photograph, handed to the one avatar the app draws everywhere', (WidgetTester tester) async {
      await _host(tester, const PersonAvatar(url: 'https://img.invalid/a.jpg', contractor: true));
      expect(tester.widget<RemoteAvatar>(find.byType(RemoteAvatar)).url, 'https://img.invalid/a.jpg');
      expect(tester.widget<RemoteAvatar>(find.byType(RemoteAvatar)).fallbackAsset, kContractorPictureAsset,
          reason: 'where the photograph fails to load the stock picture of the role stands in');
    });
  });

  group('RC-1 (offrw B6 re-check B): «عرض المزيد» is a target a thumb can hit, on the smallest phone too', () {
    // 500 code points of plain Arabic words: folded at every size below (12 lines at the normal text size on a 360-wide phone).
    final String long = List<String>.filled(40, 'مرحبا بكم في مقاولون').join(' ');
    const String id = 'round:3:2026-11-25T09:00:00.000Z';
    final Finder more = find.byKey(const ValueKey<String>('stepMore:$id'));

    /// The bubble on a PHONE: the view is the phone's own size (a taller capture surface would inflate every `.h`, docs/LESSONS.md, B6).
    Future<void> phone(WidgetTester tester, Size size, {double scale = 1.0}) async {
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
      tester.view.devicePixelRatio = 2;
      tester.view.physicalSize = size * 2;
      addTearDown(tester.view.reset);
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SingleChildScrollView(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(40, 16, 16, 16),
                  child: StepFolds(child: StepComment(writer: _them, message: long, reach: 26, foldId: id)),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.pump();
      await tester.ensureVisible(more);
      await tester.pump();
    }

    const List<Size> phones = <Size>[Size(320, 568), Size(360, 740)];

    for (final Size size in phones) {
      for (final double scale in <double>[1.0, 1.3]) {
        testWidgets('${size.width.toInt()}x${size.height.toInt()} at ×$scale: the area a thumb hits is at least 48x48 and the button itself at least 48x40, in logical px', (WidgetTester tester) async {
          await phone(tester, size, scale: scale);
          expect(more, findsOneWidget, reason: 'the message is folded: the button is there');
          final Size hit = tester.getSize(more);
          expect(hit.width, greaterThanOrEqualTo(48), reason: 'the hit area\'s width');
          expect(hit.height, greaterThanOrEqualTo(48), reason: 'the hit area\'s height (Android\'s 48 dp)');
          final Size face = tester.getSize(find.descendant(of: more, matching: find.byType(Material)).first);
          expect(face.width, greaterThanOrEqualTo(48), reason: 'the button\'s own width');
          expect(face.height, greaterThanOrEqualTo(40), reason: 'the button\'s own height, in plain px: `.h` made it 22 on this phone');
          expect(tester.takeException(), isNull);
        });
      }

      testWidgets('${size.width.toInt()}x${size.height.toInt()}: a tap on each corner of the hit area unfolds the message, and one just outside it does not', (WidgetTester tester) async {
        await phone(tester, size);
        final Rect area = tester.getRect(more);
        final List<Offset> corners = <Offset>[
          area.topLeft + const Offset(1, 1),
          area.topRight + const Offset(-1, 1),
          area.bottomLeft + const Offset(1, -1),
          area.bottomRight + const Offset(-1, -1),
        ];
        await tester.tapAt(area.topLeft + const Offset(-4, -4));
        await tester.pump();
        expect(more, findsOneWidget, reason: 'a tap outside the area does nothing');
        for (final Offset corner in corners) {
          await phone(tester, size);
          expect(more, findsOneWidget, reason: 'folded again for the next corner');
          expect(tester.getRect(more), area, reason: 'the same place every time');
          await tester.tapAt(corner);
          await tester.pump();
          expect(more, findsNothing, reason: 'a tap at $corner of $area unfolds it');
        }
      });
    }
  });
}
