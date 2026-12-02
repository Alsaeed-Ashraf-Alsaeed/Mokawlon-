// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// goods IN-1 (PLAN-IN §1e; the request of offrw, who owns six of the boxes): the six `CodePointLimit` boxes of the offer's «تحديث التفاصيل» sheet
// and of the milestone sheets, each by name, in the phone's face (1080x2400 at 2.625, the Small_Phone profile: the face `pumpOfferPage` gives by default, and the milestone sheets are opened through their own `show...` functions in it). The formatter is shared (`review_words_limit.dart`), so its rule is proved in
// code_point_limit_test.dart; this file proves that each of these boxes has it, with its own limit, and the two things a person meets:
//   (full)  a box that holds exactly its limit REFUSES a letter typed in the middle of it, and a mark typed after its last letter: the text, the
//           caret and the last letter are as they were (the old stop kept the new letter and cut the last one);
//   (paste) a paste into a box with room for 3 more is cut to those 3 (whole characters), at the caret, and the text on both sides stays.
// The limits are literals here (120, 120, 60, 120, 500, 280): the server's, not read from the constants the boxes use. The keyboard is the test's
// own (`updateEditingValue` against a controller whose selection was set), so the old selection and the new caret are the ones a keyboard sends.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart';

import 'offer_edits_support.dart';

const String _alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

/// [n] code points of distinct-looking letters, so a letter that went missing from the end or the middle shows.
String _letters(int n) => String.fromCharCodes(<int>[for (int i = 0; i < n; i++) _alphabet.runes.elementAt(i % _alphabet.runes.length)]);

TextEditingController _controller(WidgetTester tester, Finder box) => tester.widget<TextField>(box).controller!;

/// The box holds exactly [max] code points; a letter goes in at the 5th place and a fatha after the last letter: nothing changes.
Future<void> _refusedAtFull(WidgetTester tester, Finder box, int max) async {
  await tester.ensureVisible(box);
  final String full = _letters(max);
  await tester.enterText(box, full);
  await tester.pump();
  final TextEditingController c = _controller(tester, box);
  expect(c.text.runes.length, max, reason: 'the box was filled to its limit by typing: that fits');
  expect(c.text, full);

  c.selection = const TextSelection.collapsed(offset: 5);
  await tester.pump();
  tester.testTextInput.updateEditingValue(TextEditingValue(
    text: '${full.substring(0, 5)}ز${full.substring(5)}',
    selection: const TextSelection.collapsed(offset: 6),
  ));
  await tester.pump();
  expect(c.text, full, reason: 'a letter typed in the middle of a full box is refused; the old stop kept it and cut the last letter');
  expect(c.text.runes.last, full.runes.last, reason: 'the last letter is still there');
  expect(c.selection, const TextSelection.collapsed(offset: 5), reason: 'the caret is where it was');

  c.selection = TextSelection.collapsed(offset: full.length);
  await tester.pump();
  tester.testTextInput.updateEditingValue(TextEditingValue(text: '$fullَ', selection: TextSelection.collapsed(offset: full.length + 1)));
  await tester.pump();
  expect(c.text, full, reason: 'a fatha typed on the last letter of a full box is refused; the old stop deleted that letter');
  expect(c.selection, TextSelection.collapsed(offset: full.length));
}

/// The box holds [max] - 3 code points; ten letters are pasted at the 5th place: three go in, at the caret, and the box's own letters stay.
/// Then a paste of «بَ» ×5 (ten code points): one whole marked letter (two code points) goes in, never the bare letter.
Future<void> _pasteCutToRoom(WidgetTester tester, Finder box, int max) async {
  await tester.ensureVisible(box);
  await tester.showKeyboard(box);
  final TextEditingController c = _controller(tester, box);
  final String before = _letters(max - 3);
  c.value = TextEditingValue(text: before, selection: const TextSelection.collapsed(offset: 5));
  await tester.pump();
  tester.testTextInput.updateEditingValue(TextEditingValue(
    text: '${before.substring(0, 5)}سشصضطظعغفق${before.substring(5)}',
    selection: const TextSelection.collapsed(offset: 15),
  ));
  await tester.pump();
  expect(c.text, '${before.substring(0, 5)}سشص${before.substring(5)}',
      reason: 'the first three letters of the paste enter at the caret; the text after the caret is not cut');
  expect(c.text.runes.length, max);
  expect(c.selection, const TextSelection.collapsed(offset: 8), reason: 'the caret follows the three letters');

  c.value = TextEditingValue(text: before, selection: const TextSelection.collapsed(offset: 5));
  await tester.pump();
  tester.testTextInput.updateEditingValue(TextEditingValue(
    text: '${before.substring(0, 5)}${'بَ' * 5}${before.substring(5)}',
    selection: const TextSelection.collapsed(offset: 15),
  ));
  await tester.pump();
  expect(c.text, '${before.substring(0, 5)}بَ${before.substring(5)}', reason: 'room 3: one marked letter (2 code points); the next does not fit and is left out whole');
  expect(c.selection, const TextSelection.collapsed(offset: 7));
}

// ----------------------------------------------------------------------------------------------------------------- the offer's sheet

ServiceApplication _offerWithStagesAndParts() => offerTestOffer(
      message: 'عرض تفصيلي للمشروع بكامل التفاصيل',
      warranty: 'سنة على التنفيذ',
      mode: 'parts',
      stages: offerTestStages(),
      lines: offerTestLines(),
    );

Future<void> _openDetailsSheet(WidgetTester tester) async {
  await pumpOfferPage(tester, OfferTestQuotes()..mine = _offerWithStagesAndParts(), OfferTestEdits());
  final Finder door = keyed('quoteUpdateDetails');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await frames(tester, 8);
  expect(keyed('detailsSheetSend'), findsOneWidget, reason: 'the sheet rose');
}

// ------------------------------------------------------------------------------------------------------------- the milestone sheets

/// The Small_Phone face (a Pixel 6 profile): 1080x2400 at 2.625, the face `pumpOfferPage` gives the offer sheet's tests by default (its `size` and `dpr` parameters), so
/// the six boxes are all drawn in the same one. The milestone sheets are opened as the page opens them, through `showMilestoneSheet` and `showMilestoneReasonSheet`
/// from a button, in a modal bottom sheet.
Future<void> _pumpHostAndOpen(WidgetTester tester, void Function(BuildContext context) open) async {
  tester.view
    ..physicalSize = const Size(1080, 2400)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(child: ElevatedButton(key: const ValueKey<String>('open-sheet'), onPressed: () => open(context), child: const Text('open'))),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
  await tester.tap(find.byKey(const ValueKey<String>('open-sheet')));
  await tester.pumpAndSettle();
}

Future<void> _openMilestoneSheet(WidgetTester tester) => _pumpHostAndOpen(
      tester,
      (BuildContext context) => showMilestoneSheet(context,
          mode: MilestoneSheetMode.add, otherName: 'العميل', send: (_) async => throw StateError('this test sends nothing')),
    );

Future<void> _openReasonSheet(WidgetTester tester) => _pumpHostAndOpen(
      tester,
      (BuildContext context) => showMilestoneReasonSheet(context,
          heading: 'رفض المرحلة', otherName: 'العميل', send: (_) async => throw StateError('this test sends nothing')),
    );

typedef _Open = Future<void> Function(WidgetTester tester);

class _Box {
  const _Box(this.id, this.name, this.key, this.max, this.open);
  final String id, name, key;
  final int max;
  final _Open open;
  Finder get finder => find.byKey(ValueKey<String>(key));
}

void main() {
  offerTestHooks();

  final List<_Box> boxes = <_Box>[
    const _Box('OD1', 'offer details: the warranty (offer_details_sheet.dart:334)', 'detailsSheetWarranty', 120, _openDetailsSheet),
    const _Box('OD2', 'offer details: a stage\'s name (offer_details_sheet.dart:343)', 'detailsSheetStage-k1', 120, _openDetailsSheet),
    const _Box('OD3', 'offer details: a price line\'s name (offer_details_sheet.dart:362)', 'detailsSheetPart-1', 60, _openDetailsSheet),
    const _Box('MS1', 'milestone: the title (milestone_sheets.dart:317)', 'milestoneTitle', 120, _openMilestoneSheet),
    const _Box('MS2', 'milestone: the details (milestone_sheets.dart:327)', 'milestoneDetails', 500, _openMilestoneSheet),
    const _Box('MS3', 'milestone: the reason for a refusal (milestone_sheets.dart:503)', 'milestoneReason', 280, _openReasonSheet),
  ];

  for (final _Box b in boxes) {
    testWidgets('${b.id} ${b.name}: a full box (${b.max}) refuses a letter in the middle and a mark at the end', (WidgetTester tester) async {
      await b.open(tester);
      expect(b.finder, findsOneWidget);
      await _refusedAtFull(tester, b.finder, b.max);
    });

    testWidgets('${b.id} ${b.name}: a paste into the room left (3 of ${b.max}) is cut to it, at the caret, whole characters', (WidgetTester tester) async {
      await b.open(tester);
      expect(b.finder, findsOneWidget);
      await _pasteCutToRoom(tester, b.finder, b.max);
    });
  }
}
