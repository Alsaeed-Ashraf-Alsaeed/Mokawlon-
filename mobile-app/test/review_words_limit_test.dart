// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A review's words stop where the server stops them: 400 CODE POINTS, not 400 letters as a reader sees them. A letter
// typed with its fatha is two code points and an emoji with a skin tone is two, so a text field's own `maxLength` let
// through a body the route then refused with a 400, after the sheet had closed. `ReviewWordsLimit` is the stop, and every
// sheet that takes a review's words carries it.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart';

TextEditingValue _typed(String text, {int? caret}) =>
    TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret ?? text.length));

/// A page with one button that opens [sheet] and keeps what the sheet popped.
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

TextEditingController _field(WidgetTester tester) => tester.widget<TextField>(find.byType(TextField)).controller!;

void main() {
  group('the formatter', () {
    const ReviewWordsLimit limit = ReviewWordsLimit();

    test('words within the limit pass untouched, 400 code points exactly included', () {
      final TextEditingValue exact = _typed('ا' * kMaxReviewBodyChars);
      expect(identical(limit.formatEditUpdate(_typed(''), exact), exact), isTrue);
      final TextEditingValue emoji = _typed('😀' * 250);
      expect(identical(limit.formatEditUpdate(_typed(''), emoji), emoji), isTrue, reason: '500 UTF-16 units, 250 code points');
    });

    test('past 400 code points the text is cut, between letters, with the caret at the end', () {
      final TextEditingValue out = limit.formatEditUpdate(_typed(''), _typed('ا' * (kMaxReviewBodyChars + 1)));
      expect(out.text, 'ا' * kMaxReviewBodyChars);
      expect(out.selection.baseOffset, kMaxReviewBodyChars);
      final TextEditingValue fatha = limit.formatEditUpdate(_typed(''), _typed('بَ' * 300));
      expect(fatha.text, 'بَ' * 200, reason: '600 code points were typed: 200 letters are 400');
      expect(fatha.selection.baseOffset, fatha.text.length);
      expect(limit.formatEditUpdate(_typed(''), _typed('😀' * 450)).text, '😀' * kMaxReviewBodyChars);
    });

    test('a caret in the middle stays where it was', () {
      final TextEditingValue out = limit.formatEditUpdate(_typed(''), _typed('ا' * 450, caret: 10));
      expect(out.text.length, kMaxReviewBodyChars);
      expect(out.selection.baseOffset, 10);
      expect(out.selection.extentOffset, 10);
    });
  });

  group('each sheet that takes a review\'s words stops at 400 code points', () {
    testWidgets('«قيّم العميل» (the contractor\'s rating of a customer)', (WidgetTester tester) async {
      await _open(tester, const CustomerReviewSheet(raterName: 'مقاول'));
      await tester.enterText(find.byType(TextField), 'بَ' * 300);
      expect(codePointCount(_field(tester).text), kMaxReviewBodyChars);
      await tester.enterText(find.byType(TextField), '😀' * 450);
      expect(_field(tester).text, '😀' * kMaxReviewBodyChars);
    });

    testWidgets('the composer (a customer\'s review of a contractor) stops there too, and counts the same way when it sends',
        (WidgetTester tester) async {
      final List<Object?> popped = await _open(
        tester,
        const ReviewComposerSheet(contractorName: 'مقاول', raterPhone: '', raterName: 'عميل', raterImageUrl: '', projectDate: ''),
      );
      await tester.enterText(find.byType(TextField), 'بَ' * 300);
      expect(codePointCount(_field(tester).text), kMaxReviewBodyChars);

      // 250 emoji are 500 UTF-16 units but 250 code points: under the server's bound, so they are sent.
      await tester.enterText(find.byType(TextField), '😀' * 250);
      expect(_field(tester).text, '😀' * 250);
      await _takeStarAndPledge(tester);
      await tester.ensureVisible(find.text('أرسل التقييم'));
      await tester.tap(find.text('أرسل التقييم'));
      await tester.pumpAndSettle();
      expect(popped.single, isA<RateModel>());
      expect((popped.single! as RateModel).body, '😀' * 250);
    });

    testWidgets('the composer still refuses what the field was not asked about: text set past 400 code points is not sent',
        (WidgetTester tester) async {
      final List<Object?> popped = await _open(
        tester,
        const ReviewComposerSheet(contractorName: 'مقاول', raterPhone: '', raterName: 'عميل', raterImageUrl: '', projectDate: ''),
      );
      _field(tester).text = '😀' * (kMaxReviewBodyChars + 1); // the controller bypasses the formatter, as a restored draft would
      await _takeStarAndPledge(tester);
      await tester.ensureVisible(find.text('أرسل التقييم'));
      await tester.tap(find.text('أرسل التقييم'));
      await tester.pump();
      expect(popped, isEmpty, reason: 'the sheet is still open');
      expect(find.text('التقييم أطول من $kMaxReviewBodyChars حرف'), findsOneWidget);
    });
  });
}

/// One star and the pledge: what the composer needs before it sends.
Future<void> _takeStarAndPledge(WidgetTester tester) async {
  final Finder star = find.descendant(of: find.byType(StarInput), matching: find.byIcon(Icons.star_border_rounded)).first;
  await tester.ensureVisible(star);
  await tester.tap(star);
  await tester.pump();
  final Finder pledge = find.byType(CheckboxListTile);
  await tester.ensureVisible(pledge);
  await tester.tap(pledge);
  await tester.pump();
}
