// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «تحديث التفاصيل» (offrw B2, push 4a; plan §6.5e, §3.3 A7, §13.1 B2+B5 items 10-12; B4a's door, B4A-SITE-HALF.md §0 and §1.1):
// the sheet an offer's contractor changes its message, warranty and milestone and part names with, after the offer was sent.
// APP-DT (what is shown and typed, what is sent: ONLY what changed), APP-MSG-UNIT (the message in code points, a loaded long one),
// APP-LEGACY-LINES (old cost lines are read only and not sent), APP-LOCK, APP-NAFATH, and the door's refusals and its silence
// (APP-RE, APP-RE-STUCK, APP-FAIL-TIMEOUT).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/quotes_api.dart' show detailsDraftToApi;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/ui/widgets/quotes/offer_actions_lock.dart';
import 'package:real_state/ui/widgets/quotes/offer_details_sheet.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart' show editableParts;
import 'package:real_state/ui/widgets/quotes/quote_message_limit.dart';

import 'offer_edits_support.dart';

/// A text of [n] code points that is a real sentence's length: letters, so a test of the limit counts the same in any unit.
String _letters(int n) => 'ا' * n;

OfferDetailsDraft _draftOf(
  ServiceApplication offer, {
  String? message,
  String? warranty,
  List<String>? stages,
  List<String>? lines,
}) =>
    detailsDraftOf(
      offer,
      message: message ?? offer.message,
      warranty: warranty ?? offer.warranty,
      stageTitles: stages ?? <String>[for (final ProposedStage s in offer.proposedStages) s.title],
      lineLabels: lines ?? <String>[for (final QuotePriceLine l in offer.priceLines.where((QuotePriceLine l) => !l.legacy)) l.label],
    );

Future<void> _open(WidgetTester tester) async {
  final Finder door = keyed('quoteUpdateDetails');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await frames(tester, 8);
  expect(keyed('detailsSheetSend'), findsOneWidget, reason: 'the sheet rose');
}

bool _pressable(WidgetTester tester) => tester.widget<ElevatedButton>(keyed('detailsSheetSend')).onPressed != null;

String _fieldText(WidgetTester tester, String key) => tester.widget<TextField>(keyed(key)).controller!.text;

Future<void> _send(WidgetTester tester) async {
  await tapSettled(tester, keyed('detailsSheetSend'));
  await frames(tester, 10);
}

/// The details sheet's own red sentence (above the send), or null when it says none.
String? _error(WidgetTester tester) {
  final Finder f = keyed('priceSheetError');
  return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
}

String _info(WidgetTester tester, String key) => tester.widget<Text>(keyed(key)).data!;

ServiceApplication _full({String message = 'عرض تفصيلي للمشروع بكامل التفاصيل', String warranty = 'سنة على التنفيذ'}) => offerTestOffer(
      message: message,
      warranty: warranty,
      mode: 'parts',
      stages: offerTestStages(),
      lines: offerTestLines(),
    );

void main() {
  offerTestHooks();

  // ---------------------------------------------------------------------------------------------------- what it would send

  group('what the sheet sends, from what its fields hold (detailsDraftOf)', () {
    test('NOTHING CHANGED sends nothing, and a change that is only spaces is not a change', () {
      final ServiceApplication offer = _full();
      expect(_draftOf(offer).isEmpty, isTrue);
      expect(_draftOf(offer, message: '  ${offer.message}  ', warranty: ' سنة على التنفيذ ').isEmpty, isTrue, reason: 'compared trimmed, as the server compares');
      expect(_draftOf(offer, stages: <String>[' الحفر', 'التشطيب '], lines: <String>['المصنعية ', ' المواد']).isEmpty, isTrue);
    });

    test('ONLY WHAT CHANGED goes: the message alone, the warranty alone', () {
      final ServiceApplication offer = _full();
      final OfferDetailsDraft m = _draftOf(offer, message: '  رسالة جديدة للعميل عن العرض  ');
      expect(m.message, 'رسالة جديدة للعميل عن العرض', reason: 'trimmed');
      expect(m.warranty, isNull);
      expect(m.stageTitles, isNull);
      expect(m.lineLabels, isNull);
      final OfferDetailsDraft w = _draftOf(offer, warranty: 'سنتان');
      expect(w.warranty, 'سنتان');
      expect(w.message, isNull);
    });

    test('A WARRANTY WRITTEN EMPTY IS «» (it clears), and an offer with none left empty sends nothing', () {
      expect(_draftOf(_full(), warranty: '   ').warranty, '');
      expect(_draftOf(_full(warranty: ''), warranty: '  ').isEmpty, isTrue);
    });

    test('ONE NAME CHANGED sends the WHOLE set, by key (milestones) and by place (parts), trimmed', () {
      final ServiceApplication offer = _full();
      final OfferDetailsDraft s = _draftOf(offer, stages: <String>['الحفر', ' التشطيب النهائي ']);
      expect(s.stageTitles, <({String stageKey, String title})>[(stageKey: 'k1', title: 'الحفر'), (stageKey: 'k2', title: 'التشطيب النهائي')]);
      expect(s.lineLabels, isNull);
      final OfferDetailsDraft l = _draftOf(offer, lines: <String>['المصنعية', 'المواد والمعدات']);
      expect(l.lineLabels, <({int ordinal, String label})>[(ordinal: 1, label: 'المصنعية'), (ordinal: 2, label: 'المواد والمعدات')]);
      expect(l.stageTitles, isNull);
    });

    test('AN OFFER WITH NO MILESTONES AND NO REAL PARTS has no names to send, whatever the lists hold', () {
      final ServiceApplication plain = offerTestOffer();
      expect(_draftOf(plain, stages: <String>['x'], lines: <String>['y']).isEmpty, isTrue);
    });

    test('THE OLD COST LINES (legacy) are never sent: the server has no line rows to rename and would answer lines_changed for ever', () {
      final ServiceApplication old = offerTestOffer(lines: offerTestLegacyLines());
      expect(editableParts(old), isEmpty);
      final OfferDetailsDraft d = detailsDraftOf(old,
          message: old.message, warranty: old.warranty, stageTitles: const <String>[], lineLabels: <String>['غيّرتُ الاسم', 'وهذا']);
      expect(d.lineLabels, isNull);
      expect(d.isEmpty, isTrue);
    });

    test('NO START DATE, NO AMOUNT, NO PRICE can be in a draft: it has no field for them', () {
      final Map<String, dynamic> body = detailsDraftToApi(_draftOf(_full(),
          message: 'رسالة جديدة للعميل عن العرض', warranty: 'سنتان', stages: <String>['أ', 'ب'], lines: <String>['ج', 'د']));
      expect(body.keys.toSet(), <String>{'message', 'warranty', 'stageTitles', 'lineLabels'});
      for (final String forbidden in <String>['startsOn', 'endsOn', 'price', 'amount', 'amounts', 'stageAmounts', 'lineAmounts']) {
        expect(body.containsKey(forbidden), isFalse, reason: forbidden);
      }
    });
  });

  group('what is wrong with it (detailsProblem): the API\'s words, in the API\'s unit', () {
    test('A MESSAGE under 10 code points after the trim is message_short; 10 passes', () {
      final ServiceApplication offer = _full();
      expect(detailsProblem(_draftOf(offer, message: '123456789')), quoteMessageShortSentence);
      expect(detailsProblem(_draftOf(offer, message: '   123456789   ')), quoteMessageShortSentence, reason: 'the trim, not the spaces');
      expect(detailsProblem(_draftOf(offer, message: '1234567890')), isNull);
      expect(detailsProblem(_draftOf(offer, message: '😀' * 9)), quoteMessageShortSentence, reason: 'nine emoji are nine code points');
    });

    test('A MESSAGE is counted in CODE POINTS at the edge: 500 passes, 501 is message_long, marks and emoji count as they do on the wire', () {
      final ServiceApplication offer = _full();
      expect(detailsProblem(_draftOf(offer, message: _letters(500))), isNull);
      expect(detailsProblem(_draftOf(offer, message: _letters(501))), quoteMessageLongSentence);
      expect(detailsProblem(_draftOf(offer, message: 'بَ' * 250)), isNull, reason: '250 letters with a mark = 500 code points');
      expect(detailsProblem(_draftOf(offer, message: 'بَ' * 300)), quoteMessageLongSentence, reason: '300 letters but 600 code points');
      expect(detailsProblem(_draftOf(offer, message: '😀' * 500)), isNull, reason: '500 emoji = 500 code points (1000 UTF-16 units)');
      expect(detailsProblem(_draftOf(offer, message: '😀' * 501)), quoteMessageLongSentence);
      expect(detailsProblem(_draftOf(offer, message: '👨‍👩‍👧' * 100)), isNull, reason: 'a family is 5 code points: 100 of them are exactly 500');
      expect(detailsProblem(_draftOf(offer, message: '👨‍👩‍👧' * 101)), quoteMessageLongSentence, reason: '505 code points, 101 letters as a reader sees them');
    });

    test('A LONG OLD MESSAGE LEFT ALONE is not asked: it is not in the draft', () {
      final ServiceApplication old = _full(message: _letters(700));
      final OfferDetailsDraft d = _draftOf(old, warranty: 'سنتان');
      expect(d.message, isNull);
      expect(detailsProblem(d), isNull);
      expect(detailsProblem(_draftOf(old, message: _letters(600))), quoteMessageLongSentence, reason: 'touched and still over: asked');
      expect(detailsProblem(_draftOf(old, message: _letters(500))), isNull, reason: 'brought under the limit');
    });

    test('A WARRANTY past 120 code points, a milestone or a part left blank say the API\'s sentences', () {
      final ServiceApplication offer = _full();
      expect(detailsProblem(_draftOf(offer, warranty: _letters(121))), isNotNull);
      expect(detailsProblem(_draftOf(offer, warranty: _letters(120))), isNull);
      expect(detailsProblem(_draftOf(offer, stages: <String>['الحفر', '   '])), kApiMessages['stage_unnamed']);
      expect(detailsProblem(_draftOf(offer, lines: <String>['', 'المواد'])), kApiMessages['line_unnamed']);
    });
  });

  group('whether the fresh offer shows the write (detailsSentEvidence, the timeout rule)', () {
    const OfferChange step = OfferChange(ordinal: 1, kind: OfferChangeKind.details, at: '2026-11-24T10:00:00.000Z', changed: <String>['message']);

    test('A NEW details step beyond the ones the sheet opened on is evidence; a price step is not', () {
      const OfferDetailsDraft sent = OfferDetailsDraft(message: 'رسالة جديدة للعميل عن العرض');
      expect(detailsSentEvidence(offerTestOffer(changes: <Map<String, dynamic>>[]), opened: 0, sent: sent), isFalse);
      final ServiceApplication withStep = offerTestOffer();
      withStep.changes.add(step);
      expect(detailsSentEvidence(withStep, opened: 0, sent: sent), isTrue);
      expect(detailsSentEvidence(withStep, opened: 1, sent: sent), isFalse, reason: 'the step was already there when it opened');
      final ServiceApplication priced = offerTestOffer();
      priced.changes.add(const OfferChange(ordinal: 1, kind: OfferChangeKind.priced, at: '2026-11-24T10:00:00.000Z'));
      expect(detailsSentEvidence(priced, opened: 0, sent: sent), isFalse);
    });

    test('A SAVE MERGED INTO THE STEP BEFORE adds no step: the values say it landed (message, warranty, names, labels)', () {
      final ServiceApplication fresh = offerTestOffer(
        message: 'رسالة جديدة للعميل عن العرض',
        warranty: 'سنتان',
        stages: <Map<String, dynamic>>[
          <String, dynamic>{'id': 'k1', 'title': 'الحفر العميق', 'amount': 25000},
          <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 15000},
        ],
        lines: offerTestLines()..[0]['label'] = 'العمالة',
        mode: 'parts',
      );
      const OfferDetailsDraft all = OfferDetailsDraft(
        message: 'رسالة جديدة للعميل عن العرض',
        warranty: 'سنتان',
        stageTitles: <({String stageKey, String title})>[(stageKey: 'k1', title: 'الحفر العميق'), (stageKey: 'k2', title: 'التشطيب')],
        lineLabels: <({int ordinal, String label})>[(ordinal: 1, label: 'العمالة'), (ordinal: 2, label: 'المواد')],
      );
      expect(detailsSentEvidence(fresh, opened: 0, sent: all), isTrue);
      expect(detailsSentEvidence(fresh, opened: 0, sent: const OfferDetailsDraft(message: 'رسالة أخرى تمامًا للعميل')), isFalse);
      expect(detailsSentEvidence(fresh, opened: 0, sent: const OfferDetailsDraft(warranty: 'ثلاث سنوات')), isFalse);
      expect(
          detailsSentEvidence(fresh, opened: 0, sent: const OfferDetailsDraft(stageTitles: <({String stageKey, String title})>[(stageKey: 'k1', title: 'غير هذا')])),
          isFalse);
      expect(
          detailsSentEvidence(fresh, opened: 0, sent: const OfferDetailsDraft(lineLabels: <({int ordinal, String label})>[(ordinal: 1, label: 'غير هذا')])),
          isFalse);
      expect(detailsSentEvidence(fresh, opened: 0, sent: const OfferDetailsDraft()), isFalse, reason: 'an empty draft proves nothing');
    });
  });

  // ------------------------------------------------------------------------------------------------------------- the sheet

  group('the sheet over an offer (APP-DT)', () {
    testWidgets('IT OPENS ON THE OFFER AS IT STANDS: its message and warranty, every milestone and part with its name typed and its '
        'amount only drawn; nothing is sendable and it says so', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits());
      await _open(tester);
      expect(_fieldText(tester, 'detailsSheetMessage'), 'عرض تفصيلي للمشروع بكامل التفاصيل');
      expect(_fieldText(tester, 'detailsSheetWarranty'), 'سنة على التنفيذ');
      expect(_fieldText(tester, 'detailsSheetStage-k1'), 'الحفر');
      expect(_fieldText(tester, 'detailsSheetStage-k2'), 'التشطيب');
      expect(_fieldText(tester, 'detailsSheetPart-1'), 'المصنعية');
      expect(_fieldText(tester, 'detailsSheetPart-2'), 'المواد');
      expect(_info(tester, 'detailsSheetStageInfo-k1'), contains('25,000'));
      expect(_info(tester, 'detailsSheetStageInfo-k1'), contains('10'), reason: 'when it ends, drawn beside what it is worth');
      expect(_info(tester, 'detailsSheetPartInfo-2'), contains('15,000'));
      expect(_pressable(tester), isFalse, reason: 'nothing differs');
      expect(keyed('detailsSheetNothing'), findsOneWidget);
      expect(find.text('لم تغيّر شيئًا'), findsOneWidget);
      // Only the words are typed: message, warranty, two milestones, two parts. No amount, no date, no price field of any kind.
      final Finder sheetFields = find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField));
      expect(sheetFields, findsNWidgets(6));
      for (final String absent in <String>['priceSheetPrice', 'quote-total', 'quote-starts-on', 'quote-ends-on', 'priceSheetStage-k1']) {
        expect(keyed(absent), findsNothing, reason: absent);
      }
      expect(find.descendant(of: find.byType(BottomSheet), matching: find.textContaining('موعد البدء')), findsNothing);
      expect(find.descendant(of: find.byType(BottomSheet), matching: find.textContaining('تاريخ البدء')), findsNothing);
    });

    testWidgets('AN OFFER WITH NO MILESTONES AND NO PARTS draws only the message and the warranty', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = offerTestOffer(), OfferTestEdits());
      await _open(tester);
      expect(find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField)), findsNWidgets(2));
      expect(find.text('أسماء المراحل'), findsNothing);
      expect(find.text('أسماء البنود'), findsNothing);
    });

    testWidgets('THE OLD COST LINES are drawn read only: no field for them, their amounts shown, and a change elsewhere sends none of them',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(tester, OfferTestQuotes()..mine = offerTestOffer(lines: offerTestLegacyLines(), warranty: 'سنة'), edits);
      await _open(tester);
      expect(find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField)), findsNWidgets(2), reason: 'message and warranty only');
      expect(keyed('detailsSheetLegacyLine'), findsNWidgets(2));
      expect(find.text('بنود السعر'), findsOneWidget);
      await typeIn(tester, keyed('detailsSheetWarranty'), 'سنتان');
      await _send(tester);
      expect(edits.details, hasLength(1));
      expect(edits.details.single.warranty, 'سنتان');
      expect(edits.details.single.lineLabels, isNull);
      expect(edits.details.single.stageTitles, isNull);
    });

    testWidgets('A CHANGE ENABLES THE SEND and takes «لم تغيّر شيئًا» away; changing it back disables it again', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits());
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetWarranty'), 'سنتان');
      expect(_pressable(tester), isTrue);
      expect(keyed('detailsSheetNothing'), findsNothing);
      await typeIn(tester, keyed('detailsSheetWarranty'), 'سنة على التنفيذ');
      expect(_pressable(tester), isFalse);
      expect(keyed('detailsSheetNothing'), findsOneWidget);
    });

    testWidgets('THE BODY CARRIES ONLY WHAT CHANGED: the warranty alone; a warranty cleared is «»', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = _full();
      await pumpOfferPage(tester, quotes, edits);
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetWarranty'), '');
      expect(_pressable(tester), isTrue, reason: 'clearing a warranty is a change');
      await _send(tester);
      expect(edits.details, hasLength(1));
      expect(edits.details.single.warranty, '');
      expect(edits.details.single.message, isNull);
      expect(edits.details.single.stageTitles, isNull);
      expect(edits.details.single.lineLabels, isNull);
      expect(keyed('detailsSheetSend'), findsNothing, reason: 'the sheet closed');
      expect(find.text(kDetailsDone), findsOneWidget, reason: 'the page says what was done');
    });

    testWidgets('A RENAMED MILESTONE sends the whole set by key; a RENAMED PART the whole set by place; each alone', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), edits);
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetStage-k2'), 'التشطيب النهائي');
      await _send(tester);
      expect(edits.details.single.stageTitles, <({String stageKey, String title})>[(stageKey: 'k1', title: 'الحفر'), (stageKey: 'k2', title: 'التشطيب النهائي')]);
      expect(edits.details.single.lineLabels, isNull);
      expect(edits.details.single.message, isNull);
      await tester.pump(const Duration(seconds: 5));
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetPart-1'), 'العمالة');
      await _send(tester);
      expect(edits.details, hasLength(2));
      expect(edits.details.last.lineLabels, <({int ordinal, String label})>[(ordinal: 1, label: 'العمالة'), (ordinal: 2, label: 'المواد')]);
      expect(edits.details.last.stageTitles, isNull);
    });

    testWidgets('A NEW MESSAGE is sent trimmed with nothing else; amounts, dates and a start date never go', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), edits);
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetMessage'), '  رسالة جديدة للعميل عن العرض  ');
      await _send(tester);
      final Map<String, dynamic> body = detailsDraftToApi(edits.details.single);
      expect(body, <String, dynamic>{'message': 'رسالة جديدة للعميل عن العرض'});
    });

    testWidgets('A BLANK MILESTONE NAME says stage_unnamed and keeps the send off; a blank part says line_unnamed',
        (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits());
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetStage-k1'), '   ');
      expect(find.text(kApiMessages['stage_unnamed']!), findsOneWidget);
      expect(_pressable(tester), isFalse);
      await typeIn(tester, keyed('detailsSheetStage-k1'), 'الحفر');
      await typeIn(tester, keyed('detailsSheetPart-2'), '');
      expect(find.text(kApiMessages['line_unnamed']!), findsOneWidget);
      expect(_pressable(tester), isFalse);
    });

    testWidgets('A BLANK NAME is said even while the message changed with it (the two sentences do not hide each other)',
        (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits());
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetMessage'), 'رسالة جديدة للعميل عن العرض');
      await typeIn(tester, keyed('detailsSheetStage-k2'), '');
      expect(keyed('detailsProblem'), findsOneWidget);
      expect(tester.widget<Text>(keyed('detailsProblem')).data, kApiMessages['stage_unnamed']);
      expect(_pressable(tester), isFalse);
    });

    testWidgets('A MESSAGE UNDER 10 CODE POINTS says message_short under its field and keeps the send off', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits());
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetMessage'), '123456789');
      expect(keyed('detailsMessageProblem'), findsOneWidget);
      expect(tester.widget<Text>(keyed('detailsMessageProblem')).data, quoteMessageShortSentence);
      expect(_pressable(tester), isFalse);
      await typeIn(tester, keyed('detailsSheetMessage'), '1234567890');
      expect(keyed('detailsMessageProblem'), findsNothing);
      expect(_pressable(tester), isTrue);
    });

    group('the message in code points (APP-MSG-UNIT)', () {
      testWidgets('TYPING PAST 500 STOPS AT 500 CODE POINTS, between letters: 510 letters, 300 marked letters and 600 emoji all end at 500',
          (WidgetTester tester) async {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits());
        await _open(tester);
        for (final (String typed, int kept) c in <(String, int)>[(_letters(510), 500), ('بَ' * 300, 500), ('😀' * 600, 500)]) {
          await typeIn(tester, keyed('detailsSheetMessage'), c.$1);
          expect(_fieldText(tester, 'detailsSheetMessage').runes.length, c.$2);
          expect(tester.widget<Text>(keyed('quote-message-counter')).data, '500 / 500');
          expect(keyed('quote-message-long'), findsNothing, reason: 'at the limit, not over it');
          expect(_pressable(tester), isTrue, reason: '500 is the most the server takes');
        }
      });

      testWidgets('A MESSAGE LOADED AT 700 CODE POINTS shows the counter red and message_long, is NOT cut, and a save that leaves the '
          'message alone goes through', (WidgetTester tester) async {
        final OfferTestEdits edits = OfferTestEdits();
        await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(message: _letters(700)), edits);
        await _open(tester);
        expect(_fieldText(tester, 'detailsSheetMessage').runes.length, 700, reason: 'not silently cut');
        expect(tester.widget<Text>(keyed('quote-message-counter')).data, '700 / 500');
        expect(tester.widget<Text>(keyed('quote-message-counter')).style!.color, Colors.red.shade700);
        expect(tester.widget<Text>(keyed('quote-message-long')).data, quoteMessageLongSentence);
        expect(_pressable(tester), isFalse, reason: 'nothing changed yet');
        await typeIn(tester, keyed('detailsSheetWarranty'), 'سنتان');
        expect(_pressable(tester), isTrue, reason: 'the message is untouched: it is not asked');
        await _send(tester);
        expect(edits.details.single.warranty, 'سنتان');
        expect(edits.details.single.message, isNull, reason: 'the long message is not sent');
        expect(keyed('detailsSheetSend'), findsNothing);
      });

      testWidgets('TOUCHING A LONG MESSAGE and leaving it over 500 keeps the send off until it is brought under the limit',
          (WidgetTester tester) async {
        final OfferTestEdits edits = OfferTestEdits();
        await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(message: _letters(700)), edits);
        await _open(tester);
        await typeIn(tester, keyed('detailsSheetMessage'), _letters(600));
        expect(_fieldText(tester, 'detailsSheetMessage').runes.length, 600, reason: 'shrinking is let through, never cut for the person');
        expect(_pressable(tester), isFalse, reason: 'touched and still over');
        await typeIn(tester, keyed('detailsSheetMessage'), _letters(500));
        expect(_pressable(tester), isTrue);
        await _send(tester);
        expect(edits.details.single.message, _letters(500));
      });
    });

    testWidgets('A WARRANTY TYPED PAST 120 CODE POINTS stops at 120', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits());
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetWarranty'), _letters(130));
      expect(_fieldText(tester, 'detailsSheetWarranty').runes.length, 120);
      await typeIn(tester, keyed('detailsSheetStage-k1'), _letters(130));
      expect(_fieldText(tester, 'detailsSheetStage-k1').runes.length, 120);
      await typeIn(tester, keyed('detailsSheetPart-1'), _letters(70));
      expect(_fieldText(tester, 'detailsSheetPart-1').runes.length, 60);
    });
  });

  // ------------------------------------------------------------------------------------------------ doors and locks

  group('where the door is, and where it is shut (APP-LOCK, APP-NAFATH)', () {
    testWidgets('APP-NAFATH: an account that has not verified is asked first and no sheet rises; verified, it opens',
        (WidgetTester tester) async {
      NafathConfig.debugSource = OfferTestGate(true);
      final OfferTestEdits edits = OfferTestEdits();
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), edits, verified: false);
      final Finder door = keyed('quoteUpdateDetails');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await frames(tester, 8);
      expect(keyed('detailsSheetSend'), findsNothing, reason: 'no sheet before Nafath');
      expect(keyed('nafathId'), findsOneWidget, reason: 'Nafath asks first');
      expect(edits.details, isEmpty);
    });

    testWidgets('A PENDING OFFER draws «تحديث التفاصيل» in every talk state: untouched, a customer\'s price waiting, agreed, and no lock line',
        (WidgetTester tester) async {
      final List<List<Map<String, dynamic>>> talks = <List<Map<String, dynamic>>>[
        <Map<String, dynamic>>[],
        <Map<String, dynamic>>[
          <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000, 'note': 'أقل', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z'},
        ],
        offerTestAgreedRounds(),
      ];
      for (final List<Map<String, dynamic>> rounds in talks) {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = offerTestOffer(rounds: rounds), OfferTestEdits());
        expect(keyed('quoteUpdateDetails'), findsOneWidget, reason: 'rounds: ${rounds.length}');
        expect(keyed('quoteDetailsLock'), findsNothing);
      }
    });

    for (final (String name, AskedService Function() row, String line) lock in <(String, AskedService Function(), String)>[
      ('closed', () => offerTestRow(status: 'closed'), kOfferProjectClosedLine),
      ('completed', () => offerTestRow(status: 'completed'), kOfferProjectClosedLine),
      ('taken down', () => offerTestRow(takenDown: true), kOfferProjectGoneLine),
      ('a customer the contractor blocked', () => offerTestRow(blocked: true), kOfferBlockedLine),
    ]) {
      testWidgets('APP-LOCK: the project is ${lock.$1}: no «تحديث التفاصيل», the lock line stands in its place, once',
          (WidgetTester tester) async {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(), OfferTestEdits(), row: lock.$2());
        expect(keyed('quoteUpdateDetails'), findsNothing);
        expect(keyed('quoteDetailsLock'), findsOneWidget);
        expect(find.descendant(of: keyed('quoteDetailsLock'), matching: find.text(lock.$3)), findsOneWidget);
        expect(find.text(lock.$3), findsOneWidget, reason: 'one line, not two');
      });
    }

    testWidgets('A LENGTH WITH NO DATES already draws the lock line under its length: the details section does not say it a second time',
        (WidgetTester tester) async {
      final ServiceApplication lengthOnly = offerTestOffer(starts: '', ends: '');
      await pumpOfferPage(tester, OfferTestQuotes()..mine = lengthOnly, OfferTestEdits(), row: offerTestRow(status: 'closed'));
      expect(keyed('quoteUpdateDetails'), findsNothing);
      expect(keyed('quoteSetDatesLock'), findsOneWidget);
      expect(keyed('quoteDetailsLock'), findsNothing);
      expect(find.text(kOfferProjectClosedLine), findsOneWidget);
    });

    for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
      testWidgets('A $status offer draws no «تحديث التفاصيل» and no lock line', (WidgetTester tester) async {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = offerTestOffer(status: status), OfferTestEdits());
        expect(keyed('quoteUpdateDetails'), findsNothing);
        expect(keyed('quoteDetailsLock'), findsNothing);
      });
    }
  });

  // ------------------------------------------------------------------------------------------------- refusals and silence

  group('the door refused, or silent (APP-RE, RR7, APP-RE-STUCK, APP-FAIL-TIMEOUT)', () {
    Future<OfferTestQuotes> openWithWarranty(WidgetTester tester, OfferTestEdits edits) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = _full();
      await pumpOfferPage(tester, quotes, edits);
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetWarranty'), 'سنتان');
      return quotes;
    }

    testWidgets('EVERY 409 reason says ITS sentence, closes the sheet, and costs exactly ONE read', (WidgetTester tester) async {
      for (final String reason in kApiConflictMessages.keys) {
        final OfferTestEdits edits = OfferTestEdits()..failWith = conflict(reason);
        final OfferTestQuotes quotes = await openWithWarranty(tester, edits);
        final int before = quotes.reads;
        await _send(tester);
        expect(find.text(kApiConflictMessages[reason]!), findsOneWidget, reason: '$reason: its sentence is on screen');
        expect(keyed('detailsSheetSend'), findsNothing, reason: '$reason: the sheet is gone');
        expect(quotes.reads - before, 1, reason: '$reason: ONE read, by the page, after the sheet');
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 5));
      }
    });

    testWidgets('A 404 (the offer is gone) reads again too', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(404, 'not_found');
      final OfferTestQuotes quotes = await openWithWarranty(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(keyed('detailsSheetSend'), findsNothing);
      expect(quotes.reads - before, 1);
    });

    testWidgets('A 422 keeps the sheet, says the sentence and reads nothing', (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(422, 'stage_unnamed');
      final OfferTestQuotes quotes = await openWithWarranty(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(_error(tester), kApiMessages['stage_unnamed']);
      expect(keyed('detailsSheetSend'), findsOneWidget);
      expect(quotes.reads - before, 0);
      expect(_pressable(tester), isTrue, reason: 'nothing waits: it was not a meter');
    });

    testWidgets('A 429 (details_limit) keeps the sheet, says the sentence, reads NOTHING, and the send waits kMeterWait; nothing retries',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(429, 'details_limit');
      final OfferTestQuotes quotes = await openWithWarranty(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(_error(tester), kApiMessages['details_limit']);
      expect(keyed('detailsSheetSend'), findsOneWidget);
      expect(quotes.reads - before, 0, reason: 'a meter says nothing moved');
      expect(_pressable(tester), isFalse, reason: 'the send waits');
      await tester.pump(kMeterWait - const Duration(seconds: 2));
      expect(_pressable(tester), isFalse);
      await tester.pump(const Duration(seconds: 3));
      expect(_pressable(tester), isTrue);
      await tester.pump(const Duration(seconds: 40));
      expect(edits.details, isEmpty, reason: 'no retry behind the wait');
      expect(quotes.reads - before, 0);
    });

    testWidgets('NO ANSWER after the write landed: the page reads BEFORE it speaks, finds the warranty as sent and says «تم الإرسال»',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..landThenSilent = true;
      final OfferTestQuotes quotes = await openWithWarranty(tester, edits);
      edits.onDetails = (OfferDetailsDraft d) => quotes.mine = _full(warranty: d.warranty!);
      final int before = quotes.reads;
      await _send(tester);
      expect(quotes.reads - before, 1, reason: 'it read once: the door\'s own read, and no second one after the sheet (A-F6)');
      expect(find.text(kSentLine), findsOneWidget, reason: 'the offer shows what was sent');
      expect(find.text(kDetailsFailed), findsNothing);
      expect(find.text(kDetailsDone), findsNothing, reason: 'learned by reading: «تم الإرسال», not the done line');
      expect(keyed('detailsSheetSend'), findsNothing, reason: 'the sheet closed');
      expect(edits.details, hasLength(1), reason: 'sent once, not again');
    });

    testWidgets('NO ANSWER and a details step is on the path: it landed (a merged save adds no step, but a new one is also evidence)',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..landThenSilent = true;
      final OfferTestQuotes quotes = await openWithWarranty(tester, edits);
      edits.onDetails = (OfferDetailsDraft d) => quotes.mine = offerTestOffer(
            message: 'عرض تفصيلي للمشروع بكامل التفاصيل',
            warranty: 'سنة على التنفيذ',
            mode: 'parts',
            stages: offerTestStages(),
            lines: offerTestLines(),
            changes: <Map<String, dynamic>>[
              <String, dynamic>{'ordinal': 1, 'kind': 'details', 'changed': <String>['warranty'], 'at': '2026-11-24T10:00:00.000Z'},
            ],
          );
      await _send(tester);
      expect(find.text(kSentLine), findsOneWidget);
      expect(keyed('detailsSheetSend'), findsNothing);
    });

    testWidgets('NO ANSWER and nothing written: the read shows nothing sent, the failed sentence is said, the sheet stays',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(0, 'network');
      final OfferTestQuotes quotes = await openWithWarranty(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(quotes.reads - before, 1, reason: 'it read before it spoke');
      expect(_error(tester), QuoteFailure.of(const ApiException(0, 'network')).sentence);
      expect(keyed('detailsSheetSend'), findsOneWidget);
      expect(find.text(kSentLine), findsNothing);
    });

    testWidgets('NO ANSWER and nothing written, over an offer that ALREADY has a details step: the old step is not evidence of this save',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = const ApiException(0, 'network');
      final OfferTestQuotes quotes = OfferTestQuotes()
        ..mine = offerTestOffer(
          warranty: 'سنة على التنفيذ',
          changes: <Map<String, dynamic>>[
            <String, dynamic>{'ordinal': 1, 'kind': 'details', 'changed': <String>['message'], 'at': '2026-11-23T10:00:00.000Z'},
          ],
        );
      await pumpOfferPage(tester, quotes, edits);
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetWarranty'), 'سنتان');
      await _send(tester);
      expect(find.text(kSentLine), findsNothing, reason: 'the step that was there before the sheet opened proves nothing');
      expect(_error(tester), QuoteFailure.of(const ApiException(0, 'network')).sentence);
      expect(keyed('detailsSheetSend'), findsOneWidget);
    });

    testWidgets('THE VERY SAME SAVE, refused, is not offered again over an offer that did not change (APP-RE-STUCK); a different one is',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = conflict('details_full');
      await openWithWarranty(tester, edits);
      await _send(tester);
      expect(keyed('detailsSheetSend'), findsNothing);
      await tester.pump(const Duration(seconds: 5));
      edits.failWith = null;
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetWarranty'), 'سنتان');
      expect(keyed('offerStuckLine'), findsOneWidget);
      expect(tester.widget<Text>(keyed('offerStuckLine')).data, kStuckLine);
      expect(_pressable(tester), isFalse, reason: 'the same save against the same offer');
      await typeIn(tester, keyed('detailsSheetWarranty'), 'ثلاث سنوات');
      expect(keyed('offerStuckLine'), findsNothing, reason: 'another body');
      expect(_pressable(tester), isTrue);
    });

    testWidgets('A STALE KEY SET (stages_changed) closes the sheet and the page reads; reopened over the new names, the same body is not the old one',
        (WidgetTester tester) async {
      final OfferTestEdits edits = OfferTestEdits()..failWith = conflict('stages_changed');
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = _full();
      await pumpOfferPage(tester, quotes, edits);
      await _open(tester);
      await typeIn(tester, keyed('detailsSheetStage-k1'), 'الحفر والردم');
      await _send(tester);
      expect(find.text(kApiConflictMessages['stages_changed']!), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
      // The site re-filed the offer under other keys while the sheet was open: the read brings them.
      quotes.mine = offerTestOffer(
        mode: 'parts',
        lines: offerTestLines(),
        stages: <Map<String, dynamic>>[
          <String, dynamic>{'id': 'n1', 'title': 'الحفر', 'amount': 25000},
          <String, dynamic>{'id': 'n2', 'title': 'التشطيب', 'amount': 15000},
        ],
      );
      edits.failWith = null;
      await tester.pumpWidget(const SizedBox());
      await pumpOfferPage(tester, quotes, edits);
      await _open(tester);
      expect(keyed('detailsSheetStage-n1'), findsOneWidget);
      expect(keyed('detailsSheetStage-k1'), findsNothing);
      await typeIn(tester, keyed('detailsSheetStage-n1'), 'الحفر والردم');
      expect(keyed('offerStuckLine'), findsNothing);
      await _send(tester);
      expect(edits.details.single.stageTitles!.map((({String stageKey, String title}) t) => t.stageKey), <String>['n1', 'n2']);
    });
  });

  // --------------------------------------------------------------------------------------------------------- layout

  group('the sheet fits (APP-SCALE)', () {
    for (final (double w, double scale) size in <(double, double)>[(320, 1.0), (320, 1.3), (360, 1.0), (360, 1.3)]) {
      testWidgets('width ${size.$1} at text ×${size.$2}: nothing overflows, over an offer with milestones, parts and a long message',
          (WidgetTester tester) async {
        await pumpOfferPage(tester, OfferTestQuotes()..mine = _full(message: _letters(700), warranty: _letters(120)), OfferTestEdits(),
            size: Size(size.$1, 800), dpr: 1, textScale: size.$2);
        await _open(tester);
        await tester.drag(find.byType(BottomSheet), const Offset(0, -300));
        await tester.pump();
        expect(tester.takeException(), isNull, reason: 'no overflow at ${size.$1} × ${size.$2}');
        expect(keyed('quote-message-long'), findsOneWidget);
      });
    }
  });
}
