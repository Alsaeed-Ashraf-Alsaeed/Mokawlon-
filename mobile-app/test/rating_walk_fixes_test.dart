// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RATING WALK'S APP FINDINGS (the owner, 16 Nov 2026, first-hand: «do a full rating logic sensrio and everything the ui to check the
// the whole rating system end to end is perfect»; the walk drove the app on an emulator, .git/mokawlon-2a/rating/e2e/ui/):
//
//   F1  the project rating box said nothing when a tap could not send: its reason was a snack on the PAGE's messenger, painted under
//       the sheet. The reason is now drawn inside the box, above the button, and goes when the person fixes it.
//   F3  at the phone's largest text the profile's rating card split a kind's name in two («المشاري/ع»): its label sat in a fixed 70.
//       It is one line now, at least 70 wide.
//   F4  at the largest text with the keyboard open, a rating or reply box ran under the status bar: every box opens in the safe area.
import 'dart:io' show Directory, File;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

Future<List<Object?>> _open(WidgetTester tester, Widget sheet) async {
  final List<Object?> popped = <Object?>[];
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext context) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () async => popped.add(await showModalBottomSheet<Object?>(
                context: context,
                isScrollControlled: true,
                builder: (_) => sheet,
              )),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('open'));
  await tester.pumpAndSettle();
  return popped;
}

Future<void> _send(WidgetTester tester) async {
  await tester.ensureVisible(find.text('أرسل التقييم'));
  await tester.tap(find.text('أرسل التقييم'));
  await tester.pump();
}

/// The reason line, found INSIDE the box: a line anywhere else on screen is the bug this file is about.
Finder get _hint => find.descendant(of: find.byType(ReviewComposerSheet), matching: find.byKey(const ValueKey<String>('rating-box-hint')));
String _hintText(WidgetTester tester) => tester.widget<Text>(_hint).data!;

const RatingsSummary _mixed = RatingsSummary(
  overall: KindRating(count: 12, avg: 4.7),
  project: KindRating(count: 8, avg: 4.5),
  property: KindRating(count: 4, avg: 4.8),
  good: KindRating.none,
);

Future<void> _card(WidgetTester tester, {required double width, required double scale}) async {
  tester.view.physicalSize = Size(width, 800);
  tester.view.devicePixelRatio = 1.0;
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) =>
        MaterialApp(home: Scaffold(body: Center(child: ProfileRatingCard(summary: _mixed, onOpen: () {})))),
  ));
  await tester.pumpAndSettle();
}

void main() {
  group('F1 the rating box says why a tap sent nothing, inside the box', () {
    testWidgets('no stars, then no pledge: each reason is drawn in the box and goes once fixed; nothing is sent until both are given',
        (WidgetTester tester) async {
      final List<Object?> popped = await _open(
        tester,
        const ReviewComposerSheet(contractorName: 'مقاول', raterPhone: '', raterName: 'عميل', raterImageUrl: '', projectDate: ''),
      );
      expect(_hint, findsNothing, reason: 'CONTROL: nothing to say before a tap');

      await _send(tester);
      expect(_hintText(tester), 'اختر عدد النجوم أولًا');
      expect(find.byType(SnackBar), findsNothing, reason: 'a snack paints under the sheet: the walk saw nothing');
      expect(popped, isEmpty);

      final Finder star = find.descendant(of: find.byType(StarInput), matching: find.byIcon(Icons.star_border_rounded)).first;
      await tester.ensureVisible(star);
      await tester.tap(star);
      await tester.pump();
      expect(_hint, findsNothing, reason: 'a star picked: the reason goes');

      await _send(tester);
      expect(_hintText(tester), 'برجاء الموافقة على الإقرار');
      expect(popped, isEmpty);
      // The line sits above the button, where the eye is when it taps.
      expect(tester.getRect(_hint).bottom, lessThanOrEqualTo(tester.getRect(find.text('أرسل التقييم')).top));

      final Finder pledge = find.byType(CheckboxListTile);
      await tester.ensureVisible(pledge);
      await tester.tap(pledge);
      await tester.pump();
      expect(_hint, findsNothing, reason: 'the pledge given: the reason goes');

      await _send(tester);
      await tester.pumpAndSettle();
      expect(popped.single, isA<RateModel>(), reason: 'both given: it is sent');
    });
  });

  group('F3 the profile card keeps a kind\'s name on one line', () {
    testWidgets('at a 320 phone and the largest text (2.0) each label is one line high and nothing overflows', (WidgetTester tester) async {
      await _card(tester, width: 320, scale: 2.0);
      expect(tester.takeException(), isNull);
      // One line of 12.r text: the average beside it is the same size in the same font, and always one line.
      final double line = tester.getSize(find.text('4.5')).height;
      for (final RatingKind k in RatingKind.values) {
        final Finder label = find.byKey(ValueKey<String>('profile-rating-kind-label-${k.name}'));
        expect(label, findsOneWidget);
        expect(tester.getSize(label).height, line, reason: '${k.name}: the name broke onto a second line');
      }
    });
    testWidgets('CONTROL: at a normal phone and text each name is whole, not cut, and the rows line up at 70', (WidgetTester tester) async {
      await _card(tester, width: 400, scale: 1.0);
      for (final RatingKind k in RatingKind.values) {
        final Finder label = find.byKey(ValueKey<String>('profile-rating-kind-label-${k.name}'));
        final RenderParagraph p = tester.renderObject<RenderParagraph>(find.descendant(of: label, matching: find.byType(RichText)));
        expect(p.didExceedMaxLines, isFalse, reason: '${k.name} is cut');
        expect(tester.getSize(label).width, greaterThanOrEqualTo(70.0 - 0.01));
      }
    });
  });

  group('F4 every rating and reply box opens in the safe area', () {
    // A catalogue: the five calls that open a box, each read in its own source. A new box that forgets it is caught by the count.
    const Map<String, List<String>> calls = <String, List<String>>{
      'lib/ui/widgets/applications_section.dart': <String>['CustomerReviewSheet(', 'ReviewComposerSheet('],
      'lib/ui/pages/each_worker_page.dart': <String>['ReviewComposerSheet('],
      'lib/ui/pages/ratings_page.dart': <String>['ReviewReplySheet('],
      'lib/ui/widgets/chat/deal_review_sheet.dart': <String>['DealReviewSheet('],
    };
    test('each showModalBottomSheet that builds a rating or reply box says useSafeArea: true', () {
      int seen = 0;
      for (final MapEntry<String, List<String>> e in calls.entries) {
        final String src = File(e.key).readAsStringSync();
        for (final String box in e.value) {
          final int at = src.indexOf('builder: (_) => $box');
          expect(at, greaterThan(0), reason: '${e.key}: $box is not built by a sheet here');
          final String call = src.substring(src.lastIndexOf('showModalBottomSheet', at), at);
          expect(call, contains('useSafeArea: true'), reason: '${e.key}: the sheet holding $box runs under the status bar');
          seen++;
        }
      }
      expect(seen, 5);
      // No other file opens one of these boxes in a sheet the catalogue has not read.
      final Iterable<File> dart = Directory('lib').listSync(recursive: true).whereType<File>().where((File f) => f.path.endsWith('.dart'));
      for (final File f in dart) {
        final String src = f.readAsStringSync();
        final bool opens = RegExp(r'=>\s*(ReviewComposerSheet|CustomerReviewSheet|ReviewReplySheet|DealReviewSheet)\(').hasMatch(src);
        if (opens) expect(calls.keys, contains(f.path), reason: '${f.path} opens a rating box the catalogue does not read');
      }
    });
  });
}
