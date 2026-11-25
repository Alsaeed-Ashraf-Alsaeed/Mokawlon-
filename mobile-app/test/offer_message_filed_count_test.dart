// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PRICE message is counted as it is FILED (offrw B6b path review, F4). `clampRoundNote` files a round's note trimmed AND with every run of white
// space made one space, then cuts at 280; the batch's counter trimmed only, so a person who wrote two paragraphs (140 letters, a blank line, 139
// letters: 281 as typed, 280 as filed) was told the message was too long and refused a send the door would have taken. The counter, the three
// price sheets' limit checks and what is filed now say the same number (`roundNoteLength`). The schedule sheets file their message trimmed only
// (their lines stay lines), so their field keeps counting as typed: the same text reads 281 there, and that is also what its door counts.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/text_cut.dart' show codePointCount;
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;
import 'package:real_state/ui/widgets/quotes/schedule_sheets.dart';

import 'b6b_sheet_support.dart';

const ValueKey<String> _count = ValueKey<String>('priceSheetCount');

/// The reviewer's case: two paragraphs, 140 letters, a blank line, 139 letters.
final String _twoParagraphs = '${'ن' * 140}\n\n${'ن' * 139}';

/// What the door is given of it, written out: the paragraphs joined by ONE space.
final String _asFiled = '${'ن' * 140} ${'ن' * 139}';

({String text, bool red}) _counter(WidgetTester tester) {
  final Text t = tester.widget<Text>(find.byKey(_count));
  return (text: t.data ?? '', red: t.style?.color == kOfferSheetRed);
}

void main() {
  group('roundNoteLength is what clampRoundNote files, before its cut', () {
    // Strings of every kind of white space the field can hold, with marks, emoji and nothing at all.
    final List<String> samples = <String>[
      '',
      '   ',
      'نص',
      '  نص  ',
      'ن  ن',
      'ن\n\nن',
      'ن\r\nن',
      'ن\tن',
      'ن\u00A0\u00A0ن',
      'ن\u3000ن',
      'ن\u2028ن',
      '\u00A0 ن \u00A0',
      'بَ  بَ',
      '😀  😀\n😀',
      '👨\u200D👩\u200D👧\u200D👦   x',
      'ن\u200Bن',
      _twoParagraphs,
      '  ${'ن' * 270}\n\n${'ن' * 9}  ',
    ];

    for (final String raw in samples) {
      test('«${raw.replaceAll('\n', '\\n').replaceAll('\t', '\\t')}» counts as the note the round files', () {
        // Under the cut the filed note IS the counted text; the count equals its code points.
        expect(roundNoteLength(raw), codePointCount(clampRoundNote(raw)), reason: 'under 280 the filed note is exactly what is counted');
      });
    }

    test('over the cut the count says so: the clamp would cut at 280, the count reports what it was before', () {
      final String raw = '${'ن' * 200}  \n  ${'ن' * 200}';
      expect(codePointCount(clampRoundNote(raw)), 280, reason: 'the filed note was cut');
      expect(roundNoteLength(raw), 401, reason: 'the count is the collapsed length, never the cut one: 200 + 1 + 200');
    });

    test('the reviewer\'s case: 140 letters, a blank line, 139 letters is 280, as typed it is 281', () {
      expect(roundNoteLength(_twoParagraphs), 280);
      expect(_twoParagraphs.trim().runes.length, 281, reason: 'CONTROL: trimming alone counts the two line breaks');
      expect(clampRoundNote(_twoParagraphs), _asFiled);
    });
  });

  group('the field', () {
    final TextEditingController controller = TextEditingController();
    tearDownAll(controller.dispose);

    Future<void> field(WidgetTester tester, String text, {bool collapsed = true}) async {
      controller.text = text;
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Scaffold(
            body: collapsed
                ? OfferMessageField(controller: controller, hint: 'رسالتك', onChanged: () {}, count: roundNoteLength)
                : OfferMessageField(controller: controller, hint: 'رسالتك', onChanged: () {}),
          ),
        ),
      ));
    }

    testWidgets('a price field reads the two paragraphs as 280, not red', (WidgetTester tester) async {
      await field(tester, _twoParagraphs);
      expect(_counter(tester), (text: '280 / 280', red: false));
    });

    testWidgets('… and 281 as filed is red, however it is spaced', (WidgetTester tester) async {
      await field(tester, '${'ن' * 140}\n\n${'ن' * 140}');
      expect(_counter(tester), (text: '281 / 280', red: true));
    });

    testWidgets('runs of spaces inside are one: «ن   ن» is 3 on a price field', (WidgetTester tester) async {
      await field(tester, '  ن   ن  ');
      expect(_counter(tester).text, '3 / 280');
    });

    testWidgets('the DEFAULT field (the schedule sheets\') counts as typed, trimmed only: the same two paragraphs are 281 and red', (WidgetTester tester) async {
      await field(tester, _twoParagraphs, collapsed: false);
      expect(_counter(tester), (text: '281 / 280', red: true));
    });
  });

  group('the three price sheets, driven to the door with the two paragraphs', () {
    const String tooLong = 'الرسالة أطول من 280 حرفًا';

    /// The customer over the contractor's counter, the sheet [open]ed, [text] typed, the send pressed.
    Future<({SheetStore store, String? error})> send(
      WidgetTester tester,
      Future<bool> Function(BuildContext, SheetStore, SchedCubit) open,
      String text, {
      String sendKey = 'priceSheetSend',
      bool counter = false,
    }) async {
      final SheetStore store = SheetStore(schedOffer(stages: false, rounds: alternatingRounds(1, lastBy: 'contractor')));
      final SchedCubit cubit = SchedCubit(store, schedCustomer);
      await mountSheetHost(tester, cubit, (BuildContext context) => open(context, store, cubit));
      await openHostSheet(tester);
      if (counter) await typeInto(tester, 'priceSheetPrice', '39000');
      await typeInto(tester, 'priceSheetMessage', text);
      expect(_counter(tester), (text: '${roundNoteLength(text)} / 280', red: roundNoteLength(text) > 280), reason: 'the counter and the count agree');
      await tester.tap(find.byKey(ValueKey<String>(sendKey)));
      await schedFrames(tester, 8);
      final Finder error = find.byKey(const ValueKey<String>('priceSheetError'));
      return (store: store, error: error.evaluate().isEmpty ? null : tester.widget<Text>(error).data);
    }

    ServiceApplication offer(SheetStore store) => asCustomerOffer(store.offer);

    testWidgets('«قبول السعر»: the counter reads 280 and the acceptance is filed, with the paragraphs joined by one space', (WidgetTester tester) async {
      Future<bool> open(BuildContext c, SheetStore s, SchedCubit u) =>
          showAcceptPriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s), asContractor: false);
      final ({SheetStore store, String? error}) r = await send(tester, open, _twoParagraphs);
      expect(r.error, isNull);
      expect(r.store.rounds, <String>['customer|accepted|40900']);
      expect((r.store.offer['rounds'] as List<dynamic>).last['note'], _asFiled);
    });

    testWidgets('«رفض السعر»: the same', (WidgetTester tester) async {
      Future<bool> open(BuildContext c, SheetStore s, SchedCubit u) =>
          showDeclinePriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s));
      final ({SheetStore store, String? error}) r = await send(tester, open, _twoParagraphs, sendKey: 'declineSheetSend');
      expect(r.error, isNull);
      expect(r.store.rounds, <String>['customer|declined|0']);
      expect((r.store.offer['rounds'] as List<dynamic>).last['note'], _asFiled);
    });

    testWidgets('«سعر جديد»: the counter reads 280, the confirm comes, and the counter is filed whole', (WidgetTester tester) async {
      Future<bool> open(BuildContext c, SheetStore s, SchedCubit u) =>
          showNewPriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s), asContractor: false);
      final ({SheetStore store, String? error}) r = await send(tester, open, _twoParagraphs, counter: true);
      expect(r.error, isNull, reason: 'the door takes 280');
      expect(find.byKey(const ValueKey<String>('priceConfirm')), findsOneWidget, reason: 'the confirm is next');
      await tester.tap(find.text('إرسال').last);
      await schedFrames(tester, 8);
      expect(r.store.rounds, <String>['customer|counter|39000']);
      expect((r.store.offer['rounds'] as List<dynamic>).last['note'], _asFiled);
    });

    testWidgets('and one letter more, as filed, is still refused by all three', (WidgetTester tester) async {
      final String over = '${'ن' * 140}\n\n${'ن' * 140}';
      Future<bool> accept(BuildContext c, SheetStore s, SchedCubit u) =>
          showAcceptPriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s), asContractor: false);
      Future<bool> decline(BuildContext c, SheetStore s, SchedCubit u) =>
          showDeclinePriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s));
      Future<bool> counter(BuildContext c, SheetStore s, SchedCubit u) =>
          showNewPriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s), asContractor: false);
      final ({SheetStore store, String? error}) a = await send(tester, accept, over);
      expect(a.error, tooLong);
      expect(a.store.rounds, isEmpty);
      final ({SheetStore store, String? error}) d = await send(tester, decline, over, sendKey: 'declineSheetSend');
      expect(d.error, tooLong);
      expect(d.store.rounds, isEmpty);
      final ({SheetStore store, String? error}) c = await send(tester, counter, over, counter: true);
      expect(c.error, tooLong);
      expect(find.byKey(const ValueKey<String>('priceConfirm')), findsNothing);
      expect(c.store.rounds, isEmpty);
    });
  });

  group('the schedule sheets keep counting as they file: trimmed only', () {
    late DateTime Function() wasNow;
    setUp(() {
      wasNow = terms.quoteNow;
      terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
    });
    tearDown(() => terms.quoteNow = wasNow);

    testWidgets('the proposal sheet reads the same two paragraphs as 281 and red (its note is sent trimmed, and the door counts it so)', (WidgetTester tester) async {
      final SheetStore store = SheetStore(schedOffer(stages: false));
      final SchedCubit cubit = SchedCubit(store, schedCustomer);
      final ServiceApplication offer = asCustomerOffer(store.offer);
      await mountSheetHost(
        tester,
        cubit,
        (BuildContext context) => showScheduleProposalSheet(context, usersCubit: cubit, askedService: projectFor(false), application: offer, asContractor: false),
      );
      await openHostSheet(tester);
      await typeInto(tester, 'priceSheetMessage', _twoParagraphs);
      expect(_counter(tester), (text: '281 / 280', red: true));
    });
  });
}
