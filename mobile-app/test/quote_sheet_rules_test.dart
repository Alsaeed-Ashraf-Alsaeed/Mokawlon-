// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer sheet's rules and its wire (the owner, 20-21 Nov 2026, «تقديم عرض سعر»; .git/mokawlon-2a/phone/PLAN-offer-form.md
// §1, §2, §14, §16): what «إرسال العرض» checks, in the plan's order, each sentence written out here and never read from the
// function under test; the days the sheet counts; and the D13 body the save sends — the new shape, and nothing of the fields
// the sheet no longer asks.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart';

const String _today = '2026-11-21';
const String _msg = 'أنفذ العمل خلال شهر بجودة عالية';
ProposedStage _st(String id, String title, num amount, String endsOn) =>
    ProposedStage(id: id, title: title, amount: amount, endsOn: endsOn);
QuoteSheetValues _v({
  String message = _msg,
  num total = 0,
  QuotePriceMode mode = QuotePriceMode.total,
  List<QuotePriceLine> lines = const <QuotePriceLine>[],
  String startsOn = '',
  String endsOn = '',
  List<ProposedStage> stages = const <ProposedStage>[],
}) =>
    QuoteSheetValues(message: message, total: total, mode: mode, lines: lines, startsOn: startsOn, endsOn: endsOn, stages: stages);
String? _problem(QuoteSheetValues v, {bool datesChanged = true}) => quoteSheetProblem(v, today: _today, datesChanged: datesChanged);

void main() {
  group('what «إرسال العرض» checks, in order (§2)', () {
    test('a message, a total, lines: each its own sentence', () {
      expect(_problem(_v(message: 'قصير')), 'اكتب رسالة أوضح للعميل');
      expect(_problem(_v(lines: const <QuotePriceLine>[QuotePriceLine(label: ' ', amount: 500)])), 'اكتب اسمًا لكل بند');
      expect(_problem(_v(mode: QuotePriceMode.parts)), 'أضف بندًا واحدًا على الأقل بسعره');
      expect(_problem(_v(mode: QuotePriceMode.parts, lines: const <QuotePriceLine>[QuotePriceLine(label: 'المصنعية', amount: 0)])),
          'أضف بندًا واحدًا على الأقل بسعره', reason: 'a pre-named row left empty is not a line');
      expect(_problem(_v(lines: const <QuotePriceLine>[QuotePriceLine(label: 'المواد', amount: 9000)])),
          'اكتب السعر الإجمالي، أو اختر سعر بالبنود');
      expect(_problem(_v(total: 150000000)), 'اكتب سعرًا صحيحًا بالأرقام');
      expect(_problem(_v(mode: QuotePriceMode.parts, lines: const <QuotePriceLine>[
        QuotePriceLine(label: 'أ', amount: 60000000), QuotePriceLine(label: 'ب', amount: 60000000)])), 'مجموع البنود أكبر من الحد المسموح');
      // The control: an offer with no price and no period is a whole offer («السعر بعد المعاينة»).
      expect(_problem(_v()), isNull);
      expect(_problem(_v(total: 100000000)), isNull, reason: 'the bound itself is allowed');
    });

    test('the period: both or neither; a past start only when this save set the dates; an end before the start; ten years at most', () {
      expect(_problem(_v(startsOn: '2026-12-01')), 'اختر تاريخ البدء وتاريخ الانتهاء معًا');
      expect(_problem(_v(startsOn: '2026-11-20', endsOn: '2026-12-20')), 'تاريخ البدء مضى، اختر تاريخًا جديدًا');
      expect(_problem(_v(startsOn: '2026-11-20', endsOn: '2026-12-20'), datesChanged: false), isNull,
          reason: 'an offer whose work began can still be edited (§14.9)');
      expect(_problem(_v(startsOn: '2026-11-21', endsOn: '2026-12-20')), isNull, reason: 'today itself is allowed');
      expect(_problem(_v(startsOn: '2027-11-23', endsOn: '2027-12-20')), 'تاريخ البدء بعيد، اختر تاريخًا خلال سنة');
      expect(_problem(_v(startsOn: '2026-12-20', endsOn: '2026-12-01')), 'تاريخ الانتهاء قبل تاريخ البدء');
      expect(_problem(_v(startsOn: '2026-12-01', endsOn: '2026-12-01')), isNull, reason: 'a one-day period is a period');
      expect(_problem(_v(startsOn: '2026-12-01', endsOn: '2036-11-27')), isNull, reason: '3650 days, the longest, is allowed');
      expect(_problem(_v(startsOn: '2026-12-01', endsOn: '2036-12-01')), 'المدة أطول من الحد المسموح');
    });

    test('the milestones: a price and a period first, a name, a price and an end inside the period each, no two on one day, '
        'and they add up to the price', () {
      const String from = '2026-12-01', to = '2026-12-31';
      expect(_problem(_v(total: 90000, stages: <ProposedStage>[_st('p1', 'الكل', 90000, to)])),
          'حدد السعر والمدة لتبقى المراحل، أو احذفها');
      expect(_problem(_v(startsOn: from, endsOn: to, stages: <ProposedStage>[_st('p1', 'الكل', 90000, to)])),
          'حدد السعر والمدة لتبقى المراحل، أو احذفها', reason: 'no price to divide');
      QuoteSheetValues staged(List<ProposedStage> s) => _v(total: 90000, startsOn: from, endsOn: to, stages: s);
      expect(_problem(staged(<ProposedStage>[_st('p1', ' ', 90000, to)])), 'اكتب اسمًا لكل مرحلة');
      expect(_problem(staged(<ProposedStage>[_st('p1', 'الكل', 0, to)])), 'اكتب سعرًا لكل مرحلة');
      expect(_problem(staged(<ProposedStage>[_st('p1', 'الكل', 90000, '')])), 'اختر تاريخ انتهاء كل مرحلة');
      expect(_problem(staged(<ProposedStage>[_st('p1', 'الحفر', 90000, '2027-01-05')])), 'تاريخ انتهاء «الحفر» خارج مدة التنفيذ');
      expect(_problem(staged(<ProposedStage>[_st('p1', 'أ', 40000, '2026-12-10'), _st('p2', 'ب', 50000, '2026-12-10')])),
          'لكل مرحلة تاريخ انتهاء مختلف');
      expect(_problem(staged(<ProposedStage>[_st('p1', 'أ', 40000, '2026-12-10'), _st('p2', 'ب', 40000, to)])),
          'مجموع المراحل 80,000 ريال والسعر الإجمالي 90,000 ريال: يجب أن يتساويا');
      expect(_problem(staged(<ProposedStage>[_st('p1', 'أ', 40000, '2026-12-10'), _st('p2', 'ب', 50000, to)])), isNull);
      expect(_problem(staged(<ProposedStage>[_st('p1', 'أ', 40000, from), _st('p2', 'ب', 50000, to)])), isNull,
          reason: 'the period\'s own first and last days are inside it');
    });
  });

  test('the price that is sent: «سعر بالبنود» is its priced lines added up, «سعر إجمالي» what was typed', () {
    const List<QuotePriceLine> lines = <QuotePriceLine>[
      QuotePriceLine(label: ' المصنعية ', amount: 60000), QuotePriceLine(label: 'المواد', amount: 0), QuotePriceLine(label: 'النقل', amount: 5000)];
    final QuoteSheetValues parts = _v(mode: QuotePriceMode.parts, lines: lines, total: 1);
    expect(parts.price, 65000);
    expect(parts.pricedLines.map((QuotePriceLine l) => [l.label, l.amount]).toList(), <List<Object>>[<Object>['المصنعية', 60000], <Object>['النقل', 5000]]);
    expect(_v(lines: lines, total: 70000).price, 70000);
  });

  test('days: Riyadh\'s today, a period\'s length with both ends, and the milestones in end-date order with an undated one last', () {
    expect(riyadhToday(DateTime.utc(2026, 11, 21, 20, 59)), '2026-11-21');
    expect(riyadhToday(DateTime.utc(2026, 11, 21, 21, 0)), '2026-11-22', reason: 'midnight in Riyadh is 21:00 UTC');
    expect(quotePeriodDays('2026-12-01', '2026-12-31'), 31);
    expect(quotePeriodDays('2026-12-01', '2026-12-01'), 1);
    expect(quoteDayPlus('2026-12-31', 1), '2027-01-01');
    expect(quoteDayLabel('2026-12-01', today: _today), '1 ديسمبر');
    expect(quoteDayLabel('2027-01-05', today: _today), '5 يناير 2027');
    final List<ProposedStage> sorted = stagesByEnd(<ProposedStage>[
      _st('a', 'بلا تاريخ', 1, ''), _st('b', 'الأخيرة', 1, '2026-12-30'), _st('c', 'الأولى', 1, '2026-12-05')]);
    expect(sorted.map((ProposedStage s) => s.id).toList(), <String>['c', 'b', 'a']);
    expect(quoteAmountOf('١٥٠,٠٠٠'), 150000, reason: 'Arabic digits, and the grouping dropped');
    expect(quoteAmountOf(''), 0);
    expect(quoteAmountText(150000), '150,000');
  });

  group('the wire (D13 and its readers)', () {
    test('the body is the sheet\'s new shape: no tax, validity, «شروط السعر» or fixed cost lines; the period or null; the days only '
        'without a period; each milestone\'s end only when it has one', () {
      final ServiceApplication dated = ServiceApplication(
        contractorPhone: '', contractorName: '', contractorImageUrl: '', message: _msg, date: '', price: 90000,
        durationDays: 31, priceMode: QuotePriceMode.parts,
        priceLines: const <QuotePriceLine>[QuotePriceLine(label: 'المصنعية', amount: 90000)],
        startsOn: '2026-12-01', endsOn: '2026-12-31', warranty: 'سنتان على العزل',
        proposedStages: <ProposedStage>[_st('p1', 'الكل', 90000, '2026-12-31'), ProposedStage(id: 'p2', title: 'قديمة', durationDays: 4)],
      );
      expect(quoteDraftToApi(dated), <String, dynamic>{
        'message': _msg, 'price': 90000, 'priceMode': 'parts',
        'priceLines': <Map<String, dynamic>>[<String, dynamic>{'label': 'المصنعية', 'amount': 90000}],
        'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'warranty': 'سنتان على العزل',
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'stageKey': 'p1', 'title': 'الكل', 'amount': 90000, 'durationDays': 0, 'note': '', 'endsOn': '2026-12-31'},
          <String, dynamic>{'stageKey': 'p2', 'title': 'قديمة', 'amount': 0, 'durationDays': 4, 'note': ''},
        ],
      });
      final ServiceApplication open = ServiceApplication(
          contractorPhone: '', contractorName: '', contractorImageUrl: '', message: _msg, date: '', durationDays: 12);
      final Map<String, dynamic> body = quoteDraftToApi(open);
      expect(<Object?>[body['startsOn'], body['endsOn'], body['durationDays'], body['priceMode']], <Object?>[null, null, 12, 'total']);
      for (final String gone in <String>['vat', 'vatRate', 'validDays', 'materials', 'costLabour', 'costMaterials', 'costEquipment', 'costOther']) {
        expect(body.containsKey(gone), isFalse, reason: gone);
      }
    });

    test('a quote read back carries the terms, and a filed price with no days of its own keeps the offer\'s days as sent', () {
      final ServiceApplication q = ServiceApplication.fromJson(quoteJsonFromApi(<String, dynamic>{
        'id': 'q1', 'message': _msg, 'price': 80000, 'filedPrice': 90000, 'durationDays': 31, 'priceMode': 'parts',
        'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'warranty': 'سنة',
        'priceLines': <Map<String, dynamic>>[<String, dynamic>{'label': 'المصنعية', 'amount': 90000}],
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'stageKey': 'p1', 'title': 'الكل', 'amount': 80000, 'durationDays': 31, 'note': '', 'endsOn': '2026-12-31'}],
      }));
      expect(<Object?>[q.priceMode, q.startsOn, q.endsOn, q.warranty, q.priceLines.single.label, q.proposedStages.single.endsOn],
          <Object?>[QuotePriceMode.parts, '2026-12-01', '2026-12-31', 'سنة', 'المصنعية', '2026-12-31']);
      expect(q.offeredTerms, (price: 90000, days: 31), reason: 'the days were lost from «العرض كما أرسلته» once 0501 sent filedPrice');
      // A half period, or a day that is not on the calendar, is no period.
      final ServiceApplication half = ServiceApplication.fromJson(quoteJsonFromApi(<String, dynamic>{'startsOn': '2026-12-01', 'endsOn': null}));
      expect(<String>[half.startsOn, half.endsOn], <String>['', '']);
      expect(quoteDay('2026-02-30'), '');
    });
  });
}
