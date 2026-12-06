// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B4, PRICE-LABEL-SWEEP (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»: money is never guessed, and a stored amount keeps its
// halalas). A STORED amount of an offer (its price, the filed price, the standing price, a counter round's price, the agreed price, a part's, a milestone's) is
// drawn as stored, through `priceLabelOf`: a whole amount exactly as before («1,000 ريال»), an amount with halalas WITH them («1,000.50 ريال»). `formatRiyals`
// and `formatAmount` ROUND (`amount.round()`), so a stored 1000.50 drawn through either said «1,001 ريال» in the chat's top card while the server's notice
// about the same offer said «1,000.50 ريال». A sum of stored amounts is added in whole halalas (`sumOfAmounts`) and then drawn the same way.
//
// This file holds THE PIN (a source scan of the offer files: the rounding labels may stand only on the lines listed below, each with its reason) and every row
// whose text is built by a pure function. The rows that need a widget on screen are offer_amounts_drawn_widgets_test.dart's. Every expectation is written out
// here by hand from the rule, never read back from the code under test.
//
// Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are short).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/moderator_offer.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/pages/moderator_offer_page.dart' show ModeratorEvent, moderatorEvents;
import 'package:real_state/ui/widgets/applications_section.dart' show hireConfirmLine, hireRefusedPriceLine;
import 'package:real_state/ui/widgets/chat/chat_about.dart' show chatHireLine;
import 'package:real_state/ui/widgets/quotes/hire_sheet.dart' show hireButtonLabel, hireOverOwnPriceNote;
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart' show talkOfferSentence, talkRoundSentence, talkStateLine;
import 'package:real_state/ui/widgets/quotes/offer_path.dart' show offerChangeWords;
import 'package:real_state/ui/widgets/quotes/offer_updates.dart' show OfferUpdate, offerUpdatesFor;
import 'package:real_state/ui/widgets/quotes/price_talk_sheets.dart'
    show acceptNeedsResplit, priceFigureOf, priceHasHalalas, priceLabelOf, samePriceLine, stagesSumLine;

// ---------------------------------------------------------------------------------------------------------------------------
// THE PIN
// ---------------------------------------------------------------------------------------------------------------------------

/// The files that draw an offer's stored amounts (offrw MONEY B4). A file moved onto `priceLabelOf` belongs here, and then `formatRiyals(` and `formatAmount(`
/// may stand in it only where [_allowed] says so.
const List<String> _offerFiles = <String>[
  'lib/ui/widgets/quotes/quote_widgets.dart',
  'lib/ui/widgets/quotes/talk_header.dart',
  'lib/ui/widgets/quotes/negotiation_thread.dart',
  'lib/ui/widgets/quotes/hire_sheet.dart',
  'lib/ui/widgets/quotes/offer_path.dart',
  'lib/ui/widgets/quotes/offer_details_sheet.dart',
  'lib/ui/widgets/quotes/offer_updates.dart',
  'lib/ui/widgets/quotes/quote_journey.dart',
  'lib/ui/widgets/quotes/quote_form.dart',
  'lib/ui/widgets/quotes/price_talk_sheets.dart',
  'lib/ui/widgets/applications_section.dart',
  'lib/ui/widgets/chat/chat_about.dart',
  'lib/ui/pages/moderator_offer_page.dart',
  'lib/ui/pages/full_asked_service_page.dart',
];

/// One line the rounding labels may stand on: the file, a fragment that line holds (and no other line of the file does), and why it is class (c): not a stored
/// offer amount.
typedef _Allowed = ({String file, String fragment, String why});

const List<_Allowed> _allowed = <_Allowed>[
  (
    file: 'lib/ui/widgets/quotes/price_talk_sheets.dart',
    fragment: "return '\${formatAmount(halalas ~/ 100)}.",
    why: 'exactAmount itself: the whole-riyal part of an amount that is then written with its halalas',
  ),
  (
    file: 'lib/ui/widgets/quotes/price_talk_sheets.dart',
    fragment: 'String priceLabelOf(num price) =>',
    why: 'the label itself: a whole amount is exactly formatRiyals',
  ),
  (
    file: 'lib/ui/widgets/quotes/price_talk_sheets.dart',
    fragment: 'String priceFigureOf(num price) =>',
    why: 'the figure itself: a whole amount is exactly formatAmount',
  ),
  (
    file: 'lib/ui/widgets/quotes/price_talk_sheets.dart',
    fragment: "final String head = 'المجموع \${formatAmount(sum)} من",
    why: 'the rows\' sum, typed in whole-riyal boxes (K1): whole by construction (the stored price beside it goes through priceLabelOf)',
  ),
  (
    file: 'lib/ui/widgets/quotes/price_talk_sheets.dart',
    fragment: 'Text(formatRiyals(price),',
    why: 'the confirm\'s figure: the price the person TYPED in the whole-riyal box (K1)',
  ),
  (
    file: 'lib/ui/widgets/quotes/quote_form.dart',
    fragment: "'مجموع البنود \${formatAmount(parts)} ريال، والمبلغ المعلن",
    why: 'the lines and the total as TYPED in the offer sheet\'s whole-riyal boxes (K1)',
  ),
  (
    file: 'lib/ui/widgets/quotes/quote_form.dart',
    fragment: "return 'مجموع المراحل \${formatAmount(sum)} ريال والسعر الإجمالي",
    why: 'the milestones and the price as TYPED in the offer sheet\'s whole-riyal boxes (K1)',
  ),
  (
    file: 'lib/ui/widgets/quotes/quote_form.dart',
    fragment: "_caption('مجموع البنود \${formatRiyals(v.linesTotal)}')",
    why: 'the lines as TYPED (the sheet draws no box for them where the price stands, so this line only exists over boxes)',
  ),
  (
    file: 'lib/ui/widgets/quotes/quote_form.dart',
    fragment: "sum > 0 && !held ? formatRiyals(sum) : '—',",
    why: '«سعر بالبنود»\'s total: the typed parts added up, over boxes (whole by construction)',
  ),
  (
    file: 'lib/ui/widgets/quotes/quote_form.dart',
    fragment: "'مجموع المراحل \${formatAmount(sum)} من \${formatAmount(v.price)} · المتبقي \${formatRiyals(left)}'",
    why: 'the typed milestones against the typed price, over boxes (whole by construction)',
  ),
  (
    file: 'lib/ui/widgets/quotes/quote_widgets.dart',
    fragment: "'\${formatRiyals(application.commission)}',",
    why: 'the commission is COMPUTED (1% of the price, `ServiceApplication.commission`), never stored: its drawing is the lead\'s decision, not a stored-amount sweep',
  ),
];

/// A rounding label's call.
final RegExp _rounds = RegExp(r'\b(formatRiyals|formatAmount)\s*\(');

/// Every `file:line` in [sources] (path -> text) where a rounding label is called and the line is neither a comment nor on [allowed]; and the allowed lines
/// that matched no line or more than one (a stale entry is as wrong as a loose one).
({List<String> violations, List<String> stale}) _scan(Map<String, String> sources, List<_Allowed> allowed) {
  final List<String> violations = <String>[];
  final Map<_Allowed, int> hits = <_Allowed, int>{for (final _Allowed a in allowed) a: 0};
  sources.forEach((String path, String text) {
    final List<String> lines = text.split('\n');
    for (int i = 0; i < lines.length; i++) {
      final String line = lines[i];
      if (line.trimLeft().startsWith('//')) continue;
      if (!_rounds.hasMatch(line)) continue;
      final Iterable<_Allowed> on = allowed.where((_Allowed a) => a.file == path && line.contains(a.fragment));
      if (on.isEmpty) violations.add('$path:${i + 1}: ${line.trim()}');
      for (final _Allowed a in on) {
        hits[a] = hits[a]! + 1;
      }
    }
  });
  final List<String> stale = <String>[
    for (final MapEntry<_Allowed, int> e in hits.entries)
      if (e.value != 1) '${e.key.file}: «${e.key.fragment}» matched ${e.value} lines',
  ];
  return (violations: violations, stale: stale);
}

void main() {
  group('THE PIN: an offer\'s stored amount is never drawn through the rounding labels', () {
    test('it reads every listed file, and every file it names has a line to read', () {
      int read = 0;
      for (final String path in _offerFiles) {
        final File f = File(path);
        expect(f.existsSync(), isTrue, reason: '$path exists');
        expect(f.readAsLinesSync().length, greaterThan(50), reason: '$path was read');
        read++;
      }
      expect(read, _offerFiles.length);
      expect(_offerFiles.toSet().length, _offerFiles.length, reason: 'no file listed twice');
      for (final _Allowed a in _allowed) {
        expect(_offerFiles, contains(a.file), reason: 'an allowed line names a listed file: ${a.fragment}');
        expect(a.why.length, greaterThan(20), reason: 'each allowed line carries its reason');
      }
    });

    test('the offer files draw no stored amount through formatRiyals( or formatAmount( except on the listed class (c) lines', () {
      final Map<String, String> sources = <String, String>{for (final String p in _offerFiles) p: File(p).readAsStringSync()};
      expect(sources.length, _offerFiles.length, reason: 'it read every listed file');
      for (final MapEntry<String, String> e in sources.entries) {
        expect(e.value.length, greaterThan(2000), reason: '${e.key}: its text was read (a pin that reads nothing is green)');
        expect(e.value, contains('priceLabelOf('), reason: '${e.key} is an offer file moved onto priceLabelOf: the scan saw the label in its text');
      }
      final ({List<String> violations, List<String> stale}) r = _scan(sources, _allowed);
      expect(r.violations, isEmpty, reason: 'a stored offer amount belongs to priceLabelOf (priceFigureOf without its unit)');
      expect(r.stale, isEmpty, reason: 'every allowed line matches exactly one line of its file');
    });

    test('the pin fires: a rounding label planted on a stored price is named by file and line, and a comment or an allowed line is not', () {
      const String file = 'lib/ui/widgets/quotes/talk_header.dart';
      final String planted = <String>[
        '// formatRiyals(first.price) is what this said once',
        'final String a = priceLabelOf(q.price);',
        'final String b = formatRiyals(q.price);',
        'final String c = formatAmount(first.price);',
      ].join('\n');
      final ({List<String> violations, List<String> stale}) r = _scan(<String, String>{file: planted}, const <_Allowed>[]);
      expect(r.violations, <String>[
        '$file:3: final String b = formatRiyals(q.price);',
        '$file:4: final String c = formatAmount(first.price);',
      ]);
      final ({List<String> violations, List<String> stale}) ok = _scan(
        <String, String>{file: planted},
        const <_Allowed>[
          (file: file, fragment: 'formatRiyals(q.price)', why: 'a typed value, for the test'),
          (file: file, fragment: 'formatAmount(first.price)', why: 'a typed value, for the test'),
        ],
      );
      expect(ok.violations, isEmpty);
      expect(ok.stale, isEmpty);
      final ({List<String> violations, List<String> stale}) stale = _scan(
        <String, String>{file: planted},
        const <_Allowed>[(file: file, fragment: 'formatRiyals(nothing here)', why: 'a line that is gone')],
      );
      expect(stale.stale, hasLength(1), reason: 'an allowed line that matches nothing is reported');
    });
  });

  group('priceLabelOf and its figure: a whole amount as before, an amount with halalas WITH them', () {
    test('a stored 1000.50 says «1,000.50 ريال» and a whole 1000 says «1,000 ريال» exactly as formatRiyals did', () {
      expect(priceLabelOf(1000.50), '1,000.50 ريال');
      expect(priceLabelOf(1000), '1,000 ريال');
      expect(priceLabelOf(1000.0), '1,000 ريال');
      expect(priceLabelOf(38000), '38,000 ريال');
      expect(priceLabelOf(1234567.05), '1,234,567.05 ريال');
      expect(priceLabelOf(100000000), '100,000,000 ريال');
    });

    test('0.40 says «0.40 ريال», never «0 ريال»; 0.5 says «0.50 ريال»; a zero says «0 ريال»', () {
      expect(priceLabelOf(0.40), '0.40 ريال');
      expect(priceLabelOf(0.5), '0.50 ريال');
      expect(priceLabelOf(0.05), '0.05 ريال');
      expect(priceLabelOf(0), '0 ريال');
    });

    test('whether an amount carries halalas is decided in whole halalas, not on the double: 1000.0000000001 is 1,000, and 1000.004 is too', () {
      expect(priceHasHalalas(1000.0000000001), isFalse);
      expect(priceLabelOf(1000.0000000001), '1,000 ريال');
      expect(priceLabelOf(999.9999999999), '1,000 ريال');
      expect(priceLabelOf(1000.004), '1,000 ريال');
      expect(priceLabelOf(0.1 + 0.2), '0.30 ريال', reason: '0.30000000000000004 is thirty halalas');
      expect(priceHasHalalas(1000.50), isTrue);
      expect(priceHasHalalas(1000), isFalse);
    });

    test('the figure without its unit, for «من X إلى Y ريال»: «1,000.50» and «1,000»', () {
      expect(priceFigureOf(1000.50), '1,000.50');
      expect(priceFigureOf(1000), '1,000');
      expect(priceFigureOf(0.40), '0.40');
      expect(priceFigureOf(1000.0000000001), '1,000');
    });
  });

  group('a total of stored amounts is added in whole halalas', () {
    test('4500.40 + 4499.60 is 9000, 4500.25 + 0.50 is 4500.75, and a whole list adds as it always did', () {
      expect(sumOfAmounts(<num>[4500.40, 4499.60]), 9000);
      expect(priceLabelOf(sumOfAmounts(<num>[4500.40, 4499.60])), '9,000 ريال');
      expect(sumOfAmounts(<num>[4500.25, 0.50]), 4500.75);
      expect(priceLabelOf(sumOfAmounts(<num>[4500.25, 0.50])), '4,500.75 ريال');
      expect(sumOfAmounts(<num>[20000, 20000]), 40000);
      expect(sumOfAmounts(<num>[]), 0);
      expect(sumOfAmounts(<num>[0.40]), 0.40);
    });

    test('1000.20 + 2000.40 is EXACTLY the 3000.60 an offer says (in doubles it is 3000.6000000000004)', () {
      expect(1000.20 + 2000.40 == 3000.60, isFalse, reason: 'the double sum is off by a hair: this is why the sum is added in halalas');
      expect(sumOfAmounts(<num>[1000.20, 2000.40]) == 3000.60, isTrue);
    });
  });

  ServiceApplication offer({
    num price = 40000,
    num? filedPrice,
    List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
    List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[],
    List<Map<String, dynamic>> lines = const <Map<String, dynamic>>[],
    String mode = 'total',
    String startsOn = '2026-12-01',
    String endsOn = '2026-12-31',
  }) =>
      ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q1', 'contractorId': 'c-q1', 'contractorName': 'مقاول', 'contractorPhone': '', 'status': 'pending', 'message': 'عرض',
        'price': price, 'durationDays': 31, 'date': '2026-11-19T09:00:00.000Z', 'priceMode': mode, 'startsOn': startsOn, 'endsOn': endsOn,
        'priceLines': lines, 'proposedStages': stages, 'rounds': rounds, if (rounds.isNotEmpty) 'negotiation': 'countered',
        if (filedPrice != null) ...<String, dynamic>{'filedPrice': filedPrice, 'filedDurationDays': 31},
      });

  Map<String, dynamic> round(String by, String kind, {num price = 0}) =>
      <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'durationDays': 0, 'note': '', 'at': '2026-11-20T09:00:00.000Z'};
  Map<String, dynamic> stage(String id, num amount) =>
      <String, dynamic>{'id': id, 'title': 'مرحلة $id', 'amount': amount, 'durationDays': 0, 'note': '', 'endsOn': '2026-12-15'};
  Map<String, dynamic> line(String label, num amount) => <String, dynamic>{'label': label, 'amount': amount};

  group('the offer\'s totals', () {
    test('the milestones and the lines are added in halalas: 4500.40 + 4499.60 is 9000, 4500.25 + 0.50 is 4500.75', () {
      expect(offer(stages: <Map<String, dynamic>>[stage('k1', 4500.40), stage('k2', 4499.60)]).stagedTotal, 9000);
      expect(offer(stages: <Map<String, dynamic>>[stage('k1', 4500.25), stage('k2', 0.50)]).stagedTotal, 4500.75);
      expect(offer(lines: <Map<String, dynamic>>[line('أ', 4500.40), line('ب', 4499.60)]).breakdownTotal, 9000);
      expect(offer(lines: <Map<String, dynamic>>[line('أ', 4500.25), line('ب', 0.50)]).breakdownTotal, 4500.75);
      expect(offer(stages: <Map<String, dynamic>>[stage('k1', 20000), stage('k2', 20000)]).stagedTotal, 40000, reason: 'CONTROL: whole');
    });

    test('an offer at 3000.60 over milestones 1000.20 + 2000.40 adds up (no re-split asked); one cent off asks it', () {
      expect(acceptNeedsResplit(offer(price: 3000.60, stages: <Map<String, dynamic>>[stage('k1', 1000.20), stage('k2', 2000.40)])), isFalse);
      expect(acceptNeedsResplit(offer(price: 3000.60, stages: <Map<String, dynamic>>[stage('k1', 1000.20), stage('k2', 2000.50)])), isTrue);
      expect(
          acceptNeedsResplit(offer(
              price: 3000.60, mode: 'parts', lines: <Map<String, dynamic>>[line('أ', 1000.20), line('ب', 2000.40)])),
          isFalse,
          reason: '«سعر بالبنود»: the parts are the price');
      expect(
          acceptNeedsResplit(offer(
              price: 3000.60, mode: 'parts', lines: <Map<String, dynamic>>[line('أ', 1000.20), line('ب', 2000.50)])),
          isTrue);
      expect(acceptNeedsResplit(offer(price: 40000, stages: <Map<String, dynamic>>[stage('k1', 20000), stage('k2', 20000)])), isFalse, reason: 'CONTROL: whole');
      expect(acceptNeedsResplit(offer(price: 38000, stages: <Map<String, dynamic>>[stage('k1', 20000), stage('k2', 20000)])), isTrue, reason: 'CONTROL: whole');
    });
  });

  group('lines built by a function', () {
    test('samePriceLine names the latest counter with its halalas; a whole one as before', () {
      expect(samePriceLine(1000.50), 'هذا هو آخر سعر مقترح 1,000.50 ريال، اكتب سعرًا مختلفًا');
      expect(samePriceLine(1000), 'هذا هو آخر سعر مقترح 1,000 ريال، اكتب سعرًا مختلفًا');
      expect(samePriceLine(0.40), 'هذا هو آخر سعر مقترح 0.40 ريال، اكتب سعرًا مختلفًا');
    });

    test('the amounts sheet\'s sum line: the typed rows beside a stored price keep its halalas, and the gap is taken in whole halalas', () {
      expect(stagesSumLine(30000, 38000.50), 'المجموع 30,000 من 38,000.50 ريال · المتبقي 8,000.50 ريال');
      expect(stagesSumLine(40000, 38000.50), 'المجموع 40,000 من 38,000.50 ريال · الزيادة 1,999.50 ريال');
      expect(stagesSumLine(38000, 38000.50), 'المجموع 38,000 من 38,000.50 ريال · المتبقي 0.50 ريال');
      expect(stagesSumLine(30000, 38000), 'المجموع 30,000 من 38,000 ريال · المتبقي 8,000 ريال');
      expect(stagesSumLine(40000, 38000), 'المجموع 40,000 من 38,000 ريال · الزيادة 2,000 ريال');
      expect(stagesSumLine(38000, 38000), 'المجموع 38,000 من 38,000 ريال · المتبقي 0 ريال');
    });

    test('the chat\'s top card says the agreed price with its halalas: «السعر المتفق عليه 1,000.50 ريال», and 1,000 for a whole one', () {
      ChatThreadModel about(Map<String, dynamic> json) => ChatThreadModel(
            id: 'th1', participants: const <String>['a'], participantNames: const <String, String>{},
            lastMessageText: '', lastMessageAt: DateTime(2026, 11, 17), lastMessageSender: '', unread: const <String, int>{},
            advertKind: 'request', advertId: 'p1', projectSummary: 'ترميم مطبخ كامل',
            about: ChatAbout.fromWire(<String, dynamic>{'kind': 'request', 'status': 'inProgress', 'title': 'ترميم مطبخ كامل', ...json},
                advertKind: 'request'),
          );
      expect(chatHireLine(about(<String, dynamic>{'hire': 'hired', 'agreedPrice': 1000.50})), 'مقبول - جارٍ · السعر المتفق عليه 1,000.50 ريال');
      expect(chatHireLine(about(<String, dynamic>{'hire': 'done', 'agreedPrice': 1000.50})), 'مقبول - مكتمل · السعر المتفق عليه 1,000.50 ريال');
      expect(chatHireLine(about(<String, dynamic>{'hire': 'hired', 'agreedPrice': 1000})), 'مقبول - جارٍ · السعر المتفق عليه 1,000 ريال');
      expect(chatHireLine(about(<String, dynamic>{'hire': 'hired', 'agreedPrice': 0.40})), 'مقبول - جارٍ · السعر المتفق عليه 0.40 ريال');
    });

    test('the talk\'s sentences: the offer sent, each round, and where the talk stands, with their halalas', () {
      final ServiceApplication sent = offer(price: 1000.50);
      expect(talkOfferSentence(sent, viewerIsCustomer: true, today: '2026-11-21'), 'أرسل المقاول عرضه بـ 1,000.50 ريال · من 1 ديسمبر إلى 31 ديسمبر');
      expect(talkOfferSentence(sent, viewerIsCustomer: false, today: '2026-11-21'), 'أرسلتَ عرضك بـ 1,000.50 ريال · من 1 ديسمبر إلى 31 ديسمبر');
      expect(talkOfferSentence(offer(price: 1000), viewerIsCustomer: true, today: '2026-11-21'),
          'أرسل المقاول عرضه بـ 1,000 ريال · من 1 ديسمبر إلى 31 ديسمبر', reason: 'CONTROL: whole');
      expect(talkOfferSentence(offer(filedPrice: 2000.50, price: 1000.50), viewerIsCustomer: true, today: '2026-11-21'),
          'أرسل المقاول عرضه بـ 2,000.50 ريال · من 1 ديسمبر إلى 31 ديسمبر', reason: 'the price it was FILED at');

      final ServiceApplication talk = offer(price: 2000.50, rounds: <Map<String, dynamic>>[
        round('customer', 'counter', price: 1000.50),
        round('contractor', 'accepted'),
        round('contractor', 'counter', price: 0.40),
        round('customer', 'declined'),
      ]);
      expect(talkRoundSentence(talk.rounds, 0, viewerIsCustomer: true), 'اقترحتَ 1,000.50 ريال');
      expect(talkRoundSentence(talk.rounds, 0, viewerIsCustomer: false), 'اقترح العميل 1,000.50 ريال');
      expect(talkRoundSentence(talk.rounds, 1, viewerIsCustomer: true), 'وافق المقاول على سعرك 1,000.50 ريال', reason: 'the price it answered');
      expect(talkRoundSentence(talk.rounds, 2, viewerIsCustomer: false), 'اقترحتَ 0.40 ريال', reason: '0.40, never «0»');
      expect(talkRoundSentence(talk.rounds, 3, viewerIsCustomer: true), 'رفضتَ السعر المقترح 0.40 ريال');
      final ServiceApplication whole = offer(price: 2000, rounds: <Map<String, dynamic>>[round('customer', 'counter', price: 1000)]);
      expect(talkRoundSentence(whole.rounds, 0, viewerIsCustomer: true), 'اقترحتَ 1,000 ريال', reason: 'CONTROL: whole');

      final ServiceApplication agreed = offer(price: 1000.50, rounds: <Map<String, dynamic>>[
        round('contractor', 'counter', price: 1000.50),
        round('customer', 'accepted', price: 1000.50),
      ]);
      expect(talkStateLine(agreed, viewerIsCustomer: true), 'تم الاتفاق على 1,000.50 ريال');
      final ServiceApplication agreedWhole = offer(price: 1000, rounds: <Map<String, dynamic>>[
        round('contractor', 'counter', price: 1000),
        round('customer', 'accepted', price: 1000),
      ]);
      expect(talkStateLine(agreedWhole, viewerIsCustomer: true), 'تم الاتفاق على 1,000 ريال', reason: 'CONTROL: whole');
    });

    test('the hire\'s sentences: the confirm, the refused price, the customer\'s own price over the contractor\'s, and the button', () {
      expect(hireConfirmLine(offer(price: 1000.50), opensChat: true), contains('بمبلغ 1,000.50 ريال، وفتح محادثة بينكما.'));
      expect(hireConfirmLine(offer(price: 1000.50), opensChat: false), contains('بمبلغ 1,000.50 ريال.'));
      expect(hireConfirmLine(offer(price: 1000), opensChat: true), contains('بمبلغ 1,000 ريال، وفتح محادثة بينكما.'), reason: 'CONTROL: whole');
      expect(hireRefusedPriceLine(1000.50), 'سيتم قبول العرض بالسعر 1,000.50 ريال الذي رفضته. متابعة؟');
      expect(hireRefusedPriceLine(1000), 'سيتم قبول العرض بالسعر 1,000 ريال الذي رفضته. متابعة؟');
      expect(hireOverOwnPriceNote(1000.50, 2000.50), 'سعرك المقترح 1,000.50 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 2,000.50 ريال.');
      expect(hireOverOwnPriceNote(1000, 2000), 'سعرك المقترح 1,000 ريال لم يُرد عليه بعد، سيتم القبول بسعر المقاول 2,000 ريال.');
      final ServiceApplication refused = offer(price: 1000.50, rounds: <Map<String, dynamic>>[
        round('contractor', 'counter', price: 1000.50),
        round('customer', 'declined'),
      ]);
      expect(refused.customerRefusedStandingPrice, isTrue);
      expect(hireButtonLabel(refused), 'توظيف بـ 1,000.50 ريال (السعر الذي رفضته)');
      final ServiceApplication refusedWhole = offer(price: 1000, rounds: <Map<String, dynamic>>[
        round('contractor', 'counter', price: 1000),
        round('customer', 'declined'),
      ]);
      expect(hireButtonLabel(refusedWhole), 'توظيف بـ 1,000 ريال (السعر الذي رفضته)');
    });

    test('a step of the offer: «حدد المقاول السعر» and the re-split name the price with its halalas', () {
      OfferChange step(String kind, num price, List<String> changed) => OfferChange.tryParse(<String, dynamic>{
            'ordinal': 1, 'kind': kind, 'changed': changed, 'price': price, 'startsOn': null, 'endsOn': null, 'message': null, 'warranty': null,
            'at': '2026-11-24T09:00:00.000Z',
          })!;
      expect(offerChangeWords(step('priced', 1000.50, <String>['price']), viewerIsCustomer: true, today: '2026-11-25').title, 'حدد المقاول السعر: 1,000.50 ريال');
      expect(offerChangeWords(step('priced', 1000.50, <String>['price']), viewerIsCustomer: false, today: '2026-11-25').title, 'حددتَ السعر: 1,000.50 ريال');
      expect(offerChangeWords(step('priced', 1000, <String>['price']), viewerIsCustomer: true, today: '2026-11-25').title, 'حدد المقاول السعر: 1,000 ريال');
      expect(offerChangeWords(step('resplit', 1000.50, <String>['stages']), viewerIsCustomer: true, today: '2026-11-25').title,
          'أعاد المقاول توزيع مبالغ عرضه على السعر المتفق عليه 1,000.50 ريال');
      expect(offerChangeWords(step('resplit', 1000.50, <String>['stages']), viewerIsCustomer: false, today: '2026-11-25').title,
          'أعدتَ توزيع مبالغ عرضك على السعر المتفق عليه 1,000.50 ريال');
      expect(offerChangeWords(step('resplit', 1000, <String>['stages']), viewerIsCustomer: true, today: '2026-11-25').title,
          'أعاد المقاول توزيع مبالغ عرضه على السعر المتفق عليه 1,000 ريال');
    });

    test('«عروضي»\'s update line: the customer\'s new price beside the one it replaces, and an agreed price, with their halalas', () {
      OfferUpdate negotiation(ServiceApplication a) => offerUpdatesFor(a).firstWhere((OfferUpdate u) => u.what == 'negotiation');
      expect(negotiation(offer(price: 2000.50, rounds: <Map<String, dynamic>>[round('customer', 'counter', price: 1000.50)])).detail,
          '1,000.50 ريال بدل 2,000.50 ريال');
      expect(negotiation(offer(price: 2000, rounds: <Map<String, dynamic>>[round('customer', 'counter', price: 1000)])).detail,
          '1,000 ريال بدل 2,000 ريال', reason: 'CONTROL: whole');
      expect(negotiation(offer(price: 1000.50, rounds: <Map<String, dynamic>>[round('customer', 'counter', price: 1000.50)])).detail, '1,000.50 ريال');
      expect(negotiation(offer(price: 2000.50, rounds: <Map<String, dynamic>>[
        round('contractor', 'counter', price: 1000.50),
        round('customer', 'accepted', price: 1000.50),
      ])).detail, '1,000.50 ريال');
    });
  });

  group('the moderator\'s path', () {
    ModeratorOffer read({List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[], List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[]}) =>
        ModeratorOffer.fromJson(<String, dynamic>{
          'quote': <String, dynamic>{
            'id': 'o1', 'status': 'pending', 'price': 1000.50, 'filedAt': '2026-11-10T08:00:00.000Z',
            'contractor': <String, dynamic>{'id': 'c1', 'name': 'مقاول التجربة'},
          },
          'rounds': rounds,
          'changes': changes,
          'schedule': <dynamic>[],
          'messages': <dynamic>[],
          'request': <String, dynamic>{'id': 'r1', 'slug': 'kitchen', 'status': 'open', 'deleted': false, 'customerId': 'u1', 'customerName': 'خالد'},
        });
    Map<String, dynamic> counter(int n, String by, num price) =>
        <String, dynamic>{'ordinal': n, 'byRole': by, 'kind': 'counter', 'price': price, 'durationDays': 0, 'note': '', 'at': '2026-11-1${n}T08:00:00.000Z'};
    Map<String, dynamic> step(int n, String kind, num price) => <String, dynamic>{
          'ordinal': n, 'kind': kind, 'changed': <String>['price'], 'price': price, 'startsOn': null, 'endsOn': null, 'message': null, 'warranty': null,
          'at': '2026-11-2${n}T12:00:00.000Z', 'before': <String, dynamic>{}, 'void': false,
        };

    test('a counter, a «حدد السعر» step and a re-split say their price with its halalas; a whole one as before', () {
      final ModeratorOffer o = read(
        rounds: <Map<String, dynamic>>[counter(1, 'customer', 1000.50), counter(2, 'contractor', 2000)],
        changes: <Map<String, dynamic>>[step(1, 'priced', 1000.50), step(2, 'resplit', 1000.50)],
      );
      final String all = moderatorEvents(o).map((ModeratorEvent e) => <String>[e.title, ...e.lines].join(' | ')).join('\n');
      expect(all, contains('اقترح العميل سعرًا: 1,000.50 ريال'));
      expect(all, contains('اقترح المقاول سعرًا: 2,000 ريال'), reason: 'CONTROL: whole');
      expect(all, contains('السعر: 1,000.50 ريال'));
      expect(all, contains('السعر المتفق عليه: 1,000.50 ريال'));
      expect(all, isNot(contains('1,001')));
    });
  });
}
