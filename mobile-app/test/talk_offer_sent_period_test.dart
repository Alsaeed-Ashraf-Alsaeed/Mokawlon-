// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The talk's first line says the offer AS SENT: the price it was filed at AND the period it was filed with. An accepted «موعد جديد» moves
// the offer's own dates, and the line had drawn the agreed dates beside the sent price (the walk of 7 Dec 2026, B2). The period sent is the
// «was» pair of the FIRST acceptance (by ordinal); an offer no acceptance moved still holds it.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart' show sentPeriodOf, talkOfferSentence;

Map<String, dynamic> _row(int ordinal, String kind, String by, {Map<String, dynamic>? more}) => <String, dynamic>{
      'ordinal': ordinal, 'kind': kind, 'by': by, 'startsOn': null, 'endsOn': null, 'wasStartsOn': null, 'wasEndsOn': null,
      'shiftDays': null, 'stageDates': null, 'note': '', 'at': '2026-11-20T08:00:00.000Z', ...?more,
    };

Map<String, dynamic> _accepted(int ordinal, {required String was, required String wasEnd, required String now, required String nowEnd}) =>
    _row(ordinal, 'accepted', 'customer', more: <String, dynamic>{'startsOn': now, 'endsOn': nowEnd, 'wasStartsOn': was, 'wasEndsOn': wasEnd});

ServiceApplication _offer({required String startsOn, required String endsOn, List<Map<String, dynamic>>? schedule}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'status': 'pending', 'price': 40000, 'filedPrice': 40000, 'startsOn': startsOn, 'endsOn': endsOn,
      if (schedule != null) 'schedule': schedule,
    });

String _sent(ServiceApplication q) {
  final ({String startsOn, String endsOn}) p = sentPeriodOf(q);
  return '${p.startsOn}..${p.endsOn}';
}

void main() {
  test('no talk: the offer\'s own dates are the ones it was sent with', () {
    final ServiceApplication q = _offer(startsOn: '2026-12-01', endsOn: '2026-12-31');
    expect(_sent(q), '2026-12-01..2026-12-31');
    expect(talkOfferSentence(q, viewerIsCustomer: false, today: '2026-11-21'), 'أرسلتَ عرضك بـ 40,000 ريال · من 1 ديسمبر إلى 31 ديسمبر');
  });

  test('a proposal nobody accepted, and a refusal, move nothing: the offer\'s own dates', () {
    final ServiceApplication q = _offer(startsOn: '2026-12-01', endsOn: '2026-12-31', schedule: <Map<String, dynamic>>[
      _row(1, 'proposed', 'contractor', more: <String, dynamic>{'startsOn': '2026-12-05', 'endsOn': '2026-12-25', 'note': 'أبكر'}),
      _row(2, 'refused', 'customer'),
      _row(3, 'proposed', 'customer', more: <String, dynamic>{'startsOn': '2026-12-02', 'endsOn': '2026-12-20', 'note': 'أقصر'}),
    ]);
    expect(_sent(q), '2026-12-01..2026-12-31');
  });

  test('ONE acceptance moved the offer: the line says the period it was SENT with, not the agreed one (B2)', () {
    final ServiceApplication q = _offer(startsOn: '2026-12-07', endsOn: '2026-12-25', schedule: <Map<String, dynamic>>[
      _row(1, 'proposed', 'contractor', more: <String, dynamic>{'startsOn': '2026-12-07', 'endsOn': '2026-12-25', 'note': 'بعد الإجازة'}),
      _accepted(2, was: '2026-12-01', wasEnd: '2026-12-31', now: '2026-12-07', nowEnd: '2026-12-25'),
    ]);
    expect(_sent(q), '2026-12-01..2026-12-31');
    expect(talkOfferSentence(q, viewerIsCustomer: true, today: '2026-11-21'), 'أرسل المقاول عرضه بـ 40,000 ريال · من 1 ديسمبر إلى 31 ديسمبر');
  });

  test('TWO acceptances, listed out of order: the FIRST by ordinal holds the sent period (the second\'s «was» is the first\'s agreed one)', () {
    final ServiceApplication q = _offer(startsOn: '2026-12-10', endsOn: '2026-12-20', schedule: <Map<String, dynamic>>[
      _accepted(4, was: '2026-12-07', wasEnd: '2026-12-25', now: '2026-12-10', nowEnd: '2026-12-20'),
      _accepted(2, was: '2026-12-01', wasEnd: '2026-12-31', now: '2026-12-07', nowEnd: '2026-12-25'),
    ]);
    expect(_sent(q), '2026-12-01..2026-12-31');
  });

  test('an acceptance with no «was» pair (half or none) is passed over: the next one with a whole pair, else the offer\'s own dates', () {
    final ServiceApplication half = _offer(startsOn: '2026-12-10', endsOn: '2026-12-20', schedule: <Map<String, dynamic>>[
      _row(2, 'accepted', 'customer', more: <String, dynamic>{'startsOn': '2026-12-07', 'endsOn': '2026-12-25', 'wasStartsOn': '2026-12-01'}),
      _accepted(4, was: '2026-12-07', wasEnd: '2026-12-25', now: '2026-12-10', nowEnd: '2026-12-20'),
    ]);
    expect(_sent(half), '2026-12-07..2026-12-25');
    final ServiceApplication none = _offer(startsOn: '2026-12-10', endsOn: '2026-12-20', schedule: <Map<String, dynamic>>[
      _row(2, 'accepted', 'customer', more: <String, dynamic>{'startsOn': '2026-12-10', 'endsOn': '2026-12-20'}),
    ]);
    expect(_sent(none), '2026-12-10..2026-12-20');
  });
}
