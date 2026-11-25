// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «N / 280» under a price or schedule sheet's message counts what the server counts: the TRIMMED text, in CODE POINTS (offrw B6b; b2cfix
// «Left» 2). The round is filed trimmed (`clampRoundNote`), so a message of 280 letters with a space before it and another after it is 280
// to the door and must read «280 / 280», not «282 / 280» in red; and 281 trimmed is refused, whatever the spaces. The unit is the code
// point (a letter with its marks is two, an emoji is one or more), as every limit of the offer is (memory: a-limit-is-a-number-and-a-unit).
//
// The field is one widget under every sheet that takes a message (the three price sheets and the two schedule ones); the three price sheets
// also ASK the limit before a send, and each of them is held here, so the count and the check cannot say different things.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart';

import 'b6b_sheet_support.dart';

const ValueKey<String> _count = ValueKey<String>('priceSheetCount');

/// What the counter says and whether it is red.
({String text, bool red}) _counter(WidgetTester tester) {
  final Text t = tester.widget<Text>(find.byKey(_count));
  return (text: t.data ?? '', red: t.style?.color == kOfferSheetRed);
}

void main() {
  group('the field\'s counter reads the trimmed text, in code points', () {
    final TextEditingController controller = TextEditingController();
    tearDownAll(controller.dispose);

    Future<void> field(WidgetTester tester, String text) async {
      controller.text = text;
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Scaffold(
            body: OfferMessageField(controller: controller, hint: 'رسالتك', onChanged: () {}),
          ),
        ),
      ));
    }

    final String at280 = 'ن' * 280;
    final Map<String, ({String text, String says, bool red})> cases = <String, ({String text, String says, bool red})>{
      'no spaces: the plain count': (text: 'ن' * 12, says: '12 / 280', red: false),
      'leading and trailing spaces are not counted': (text: '   ${'ن' * 12}   ', says: '12 / 280', red: false),
      'a newline, a tab and a no-break space at the ends are not counted either': (text: '\n\t ${'ن' * 12} \t\n', says: '12 / 280', red: false),
      'spaces alone are nothing': (text: '        ', says: '0 / 280', red: false),
      'spaces INSIDE are words, and are counted': (text: 'ن ن ن', says: '5 / 280', red: false),
      '280 trimmed with spaces round it is the most the door takes: not red': (text: '  $at280  ', says: '280 / 280', red: false),
      '281 trimmed is over, spaces or not: red': (text: '  $at280ن  ', says: '281 / 280', red: true),
      'a letter with its marks is two code points: 140 of them are 280': (text: ' ${'بَ' * 140} ', says: '280 / 280', red: false),
      '… and 141 are over': (text: ' ${'بَ' * 141} ', says: '282 / 280', red: true),
      'an emoji is one code point (two UTF-16 units): 280 of them are 280': (text: ' ${'😀' * 280} ', says: '280 / 280', red: false),
      'a family emoji is seven code points (four people and three joiners)': (text: ' 👨‍👩‍👧‍👦 ', says: '7 / 280', red: false),
      'marks, emoji and spaces together: the marked letter, the emoji and the family, trimmed': (text: '  بَ😀👨‍👩‍👧‍👦  ', says: '10 / 280', red: false),
    };
    cases.forEach((String name, ({String text, String says, bool red}) c) {
      testWidgets(name, (WidgetTester tester) async {
        await field(tester, c.text);
        final ({String text, bool red}) got = _counter(tester);
        expect(got.text, c.says);
        expect(got.red, c.red, reason: 'red exactly when the trimmed count is over 280');
      });
    });
  });

  group('the three price sheets ask the limit of the same trimmed text', () {
    final String at280 = 'ن' * 280;
    const String tooLong = 'الرسالة أطول من 280 حرفًا';

    /// The customer over the contractor's counter, the sheet [open]ed, [text] typed, the send pressed.
    Future<({SheetStore store, String? error})> send(
      WidgetTester tester,
      Future<bool> Function(BuildContext, SheetStore, SchedCubit) open,
      String text, {
      String sendKey = 'priceSheetSend',
      bool counter = false,
    }) async {
      final SheetStore store = SheetStore(schedOffer(stages: false, rounds: alternatingRounds(1, firstBy: 'contractor')));
      final SchedCubit cubit = SchedCubit(store, schedCustomer);
      await mountSheetHost(tester, cubit, (BuildContext context) => open(context, store, cubit));
      await openHostSheet(tester);
      if (counter) await typeInto(tester, 'priceSheetPrice', '39000');
      await typeInto(tester, 'priceSheetMessage', text);
      await tester.tap(find.byKey(ValueKey<String>(sendKey)));
      await schedFrames(tester, 8);
      final Finder error = find.byKey(const ValueKey<String>('priceSheetError'));
      return (store: store, error: error.evaluate().isEmpty ? null : tester.widget<Text>(error).data);
    }

    ServiceApplication offer(SheetStore store) => asCustomerOffer(store.offer);

    testWidgets('«قبول السعر»: 280 with spaces round it is sent (and sent trimmed); 281 trimmed is refused with the counter red', (WidgetTester tester) async {
      Future<bool> open(BuildContext c, SheetStore s, SchedCubit u) =>
          showAcceptPriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s), asContractor: false);
      final ({SheetStore store, String? error}) ok = await send(tester, open, '  $at280  ');
      expect(ok.error, isNull);
      expect(ok.store.rounds, <String>['customer|accepted|40900'], reason: '280 trimmed reached the door');
      expect((ok.store.offer['rounds'] as List<dynamic>).last['note'], at280, reason: 'filed trimmed');

      final ({SheetStore store, String? error}) over = await send(tester, open, '  $at280ن  ');
      expect(over.error, tooLong);
      expect(over.store.rounds, isEmpty, reason: 'nothing was sent');
      expect(_counter(tester), (text: '281 / 280', red: true));
    });

    testWidgets('«رفض السعر»: the same', (WidgetTester tester) async {
      Future<bool> open(BuildContext c, SheetStore s, SchedCubit u) =>
          showDeclinePriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s));
      final ({SheetStore store, String? error}) ok = await send(tester, open, '  $at280  ', sendKey: 'declineSheetSend');
      expect(ok.error, isNull);
      expect(ok.store.rounds, <String>['customer|declined|0']);
      final ({SheetStore store, String? error}) over = await send(tester, open, '  $at280ن  ', sendKey: 'declineSheetSend');
      expect(over.error, tooLong);
      expect(over.store.rounds, isEmpty);
    });

    testWidgets('«سعر جديد»: the same, and 281 trimmed is refused before the confirm', (WidgetTester tester) async {
      Future<bool> open(BuildContext c, SheetStore s, SchedCubit u) =>
          showNewPriceSheet(c, usersCubit: u, askedService: schedOwnProject(), application: offer(s), asContractor: false);
      final ({SheetStore store, String? error}) over = await send(tester, open, '  $at280ن  ', counter: true);
      expect(over.error, tooLong);
      expect(find.byKey(const ValueKey<String>('priceConfirm')), findsNothing, reason: 'refused before it asks');
      expect(over.store.rounds, isEmpty);

      final ({SheetStore store, String? error}) ok = await send(tester, open, '  $at280  ', counter: true);
      expect(ok.error, isNull);
      expect(find.byKey(const ValueKey<String>('priceConfirm')), findsOneWidget, reason: '280 trimmed passes: the confirm is next');
      await tester.tap(find.text('إرسال').last);
      await schedFrames(tester, 8);
      expect(ok.store.rounds, <String>['customer|counter|39000']);
      expect((ok.store.offer['rounds'] as List<dynamic>).last['note'], at280);
    });
  });
}
