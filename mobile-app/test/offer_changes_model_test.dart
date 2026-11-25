// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer's other steps (offrw B2, push 4a; the plan's §13.1 item 10 and §13.4.10 LY12): `changes` read from every reader of an
// offer as the API writes them (0513), the ordinals that skip, the days that stay the server's days in any zone
// (APP-CHANGE-DATE), the old `cost_*` lines flagged `legacy`, and `pendingOffersCount` on the customer's own project read.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/service_application_model.dart';

/// B4A-SITE-HALF.md §1.3, the three kinds as the readers publish them.
const Map<String, dynamic> _priced = <String, dynamic>{
  'ordinal': 1, 'kind': 'priced', 'changed': <String>['price', 'period', 'stages'], 'price': 42000.5,
  'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'message': null, 'warranty': null, 'at': '2026-11-24T09:00:00.000Z',
};
const Map<String, dynamic> _details = <String, dynamic>{
  'ordinal': 3, 'kind': 'details', 'changed': <String>['message', 'warranty'], 'price': null,
  'startsOn': null, 'endsOn': null, 'message': 'أنفذ العمل بمواد من الدرجة الأولى', 'warranty': '', 'at': '2026-11-24T10:30:00.000Z',
};
const Map<String, dynamic> _resplit = <String, dynamic>{
  'ordinal': 4, 'kind': 'resplit', 'changed': <String>['stages', 'lines'], 'price': 39000,
  'startsOn': null, 'endsOn': null, 'message': null, 'warranty': null, 'at': '2026-11-24T11:00:00.000Z',
};

/// A D12 answer of an offer with the steps given.
Map<String, dynamic> _offer({Object? changes, Object? priceLines}) => <String, dynamic>{
      'id': 'q-1', 'requestId': 'p-1', 'message': 'عرضي', 'price': 42000, 'status': 'pending', 'negotiation': 'none',
      'filedAt': '2026-11-24T08:00:00.000Z', if (changes != null) 'changes': changes, if (priceLines != null) 'priceLines': priceLines,
    };

void main() {
  test('THE THREE KINDS parse as the readers publish them: the ordinal, the kind, what changed, the price, the new message, '
      'a warranty cleared as \'\' (not null) and the moment', () {
    final ServiceApplication q = ServiceApplication.fromJson(
        quoteJsonFromApi(_offer(changes: <Map<String, dynamic>>[_priced, _details, _resplit])));
    expect(q.changes.map((OfferChange c) => '${c.ordinal}|${c.kind.name}|${c.changed.join(',')}'),
        <String>['1|priced|price,period,stages', '3|details|message,warranty', '4|resplit|stages,lines']);
    expect(q.changes[0].price, 42000.5);
    expect(q.changes[1].price, isNull, reason: 'a details step carries no price');
    expect(q.changes[1].message, 'أنفذ العمل بمواد من الدرجة الأولى');
    expect(q.changes[1].warranty, '', reason: 'a cleared warranty is the empty string: the step says «حذف المقاول ضمان عرضه»');
    expect(q.changes[0].warranty, isNull, reason: 'a step that did not touch the warranty carries null, not \'\'');
    expect(q.changes[2].price, 39000, reason: 'a re-split step carries the AGREED price the amounts were laid out to');
    expect(q.changes[0].when, DateTime.utc(2026, 11, 24, 9));
    expect(q.changes[1].changes('message'), isTrue);
    expect(q.changes[1].changes('price'), isFalse);
  });

  test('THE ORDINALS SKIP (a void step spends its number and is never published to a party): nothing assumes 1..n and the order '
      'is the server\'s', () {
    final ServiceApplication q = ServiceApplication.fromJson(quoteJsonFromApi(_offer(changes: <Map<String, dynamic>>[
      <String, dynamic>{..._details, 'ordinal': 2},
      <String, dynamic>{..._details, 'ordinal': 5, 'message': 'رسالة أخرى للعميل'},
      <String, dynamic>{..._details, 'ordinal': 9, 'message': 'وثالثة للعميل'},
    ])));
    expect(q.changes.map((OfferChange c) => c.ordinal), <int>[2, 5, 9]);
  });

  test('A VOID ROW (a moderator\'s reader only), an unknown kind, a row with no ordinal and a stray value are dropped — never an '
      'error, the rest of the list stays', () {
    final ServiceApplication q = ServiceApplication.fromJson(quoteJsonFromApi(_offer(changes: <Object?>[
      <String, dynamic>{..._details, 'ordinal': 2, 'void': true},
      <String, dynamic>{..._details, 'ordinal': 3, 'kind': 'schedule'},
      <String, dynamic>{..._details, 'ordinal': 0},
      <String, dynamic>{..._details}..remove('ordinal'),
      'x', 7, null,
      _priced,
    ])));
    expect(q.changes.map((OfferChange c) => c.ordinal), <int>[1]);
  });

  test('KEYS THIS BUILD DOES NOT KNOW (`before`, `void: false`, a future field) never throw, and `schedule` (push 4b) is its own list: parsed into '
      '`schedule` and the round trip, never into `changes`', () {
    final Map<String, dynamic> wire = _offer(changes: <Map<String, dynamic>>[
      <String, dynamic>{..._details, 'before': <String, dynamic>{'message': 'قديمة'}, 'void': false, 'someFutureField': 1},
    ])
      ..['schedule'] = <Map<String, dynamic>>[
        <String, dynamic>{'ordinal': 1, 'kind': 'proposed', 'by': 'customer', 'startsOn': '2026-12-02', 'endsOn': '2026-12-20', 'note': 'ن'},
      ];
    final ServiceApplication q = ServiceApplication.fromJson(quoteJsonFromApi(wire));
    expect(q.changes.single.ordinal, 3);
    expect(q.schedule.single.startsOn, '2026-12-02', reason: 'the schedule talk is read since 4b');
    expect(q.toJson().containsKey('schedule'), isTrue);
    expect(q.changes.any((OfferChange c) => c.kind.name == 'proposed'), isFalse, reason: 'a schedule row is never a step of `changes`');
  });

  test('NO `changes` (a server before 0513, a reader that carries none) is an empty list, and a malformed one is too', () {
    expect(ServiceApplication.fromJson(quoteJsonFromApi(_offer())).changes, isEmpty);
    expect(ServiceApplication.fromJson(quoteJsonFromApi(_offer(changes: 'x'))).changes, isEmpty);
    expect(ServiceApplication.fromJson(quoteJsonFromApi(_offer(changes: <String, dynamic>{'ordinal': 1}))).changes, isEmpty);
  });

  test('APP-CHANGE-DATE: a day is the server\'s day, read at midnight UTC with no zone applied — year, month and day as written, '
      'on a phone anywhere; a moment, a typo and an impossible day are no day', () {
    final OfferChange c = OfferChange.tryParse(_priced)!;
    for (final DateTime d in <DateTime>[c.startsOn!, c.endsOn!]) {
      expect(d.isUtc, isTrue, reason: 'a local DateTime would move the day on a phone west of UTC (or east of it, near midnight)');
      expect(<int>[d.hour, d.minute, d.second], <int>[0, 0, 0]);
    }
    expect(<int>[c.startsOn!.year, c.startsOn!.month, c.startsOn!.day], <int>[2026, 12, 1]);
    expect(<int>[c.endsOn!.year, c.endsOn!.month, c.endsOn!.day], <int>[2026, 12, 31]);
    expect(offerChangeDayOf(c.startsOn!), '2026-12-01');
    for (final Object? bad in <Object?>['2026-12-01T00:00:00Z', '2026-02-30', '2026-13-01', '1-2-3', '', null, 20261201]) {
      expect(offerChangeDay(bad), isNull, reason: '$bad');
    }
    expect(offerChangeDay('2028-02-29'), DateTime.utc(2028, 2, 29), reason: 'a real leap day');
    // The year-end and the day a UTC-8 phone would read as the day before.
    expect(offerChangeDayOf(offerChangeDay('2027-01-01')!), '2027-01-01');
  });

  test('THE ROUND TRIP: toJson and fromJson give the same steps back, days included, and the copy carries no schedule', () {
    final ServiceApplication q = ServiceApplication.fromJson(
        quoteJsonFromApi(_offer(changes: <Map<String, dynamic>>[_priced, _details, _resplit])));
    final ServiceApplication back = ServiceApplication.fromJson(q.toJson());
    expect(back.changes.map((OfferChange c) => c.toJson()), q.changes.map((OfferChange c) => c.toJson()));
    expect(back.changes[0].startsOn, DateTime.utc(2026, 12, 1));
    expect(back.changes[1].warranty, '');
    expect(back.changes[1].price, isNull);
    expect(q.toJson()['changes'], isA<List<dynamic>>());
  });

  test('A LIST BEYOND THE SERVER\'S BOUND (twenty details, two priced, one re-split) is cut, not drawn', () {
    final List<Map<String, dynamic>> many = <Map<String, dynamic>>[
      for (int i = 1; i <= 30; i++) <String, dynamic>{..._details, 'ordinal': i},
    ];
    expect(ServiceApplication.fromJson(quoteJsonFromApi(_offer(changes: many))).changes.length, kMaxOfferChanges);
    expect(kMaxOfferChanges, 23, reason: '0515\'s ordinal CHECK is 1..23: twenty details, two priced, one re-split');
  });

  test('THE 23rd STEP IS KEPT (review A, NIT-1): twenty details, two priced and the re-split, in ordinal order, none lost; a 24th is cut', () {
    final List<Map<String, dynamic>> all = <Map<String, dynamic>>[
      for (int i = 1; i <= 20; i++) <String, dynamic>{..._details, 'ordinal': i},
      <String, dynamic>{..._priced, 'ordinal': 21},
      <String, dynamic>{..._priced, 'ordinal': 22},
      <String, dynamic>{..._resplit, 'ordinal': 23},
    ];
    final List<OfferChange> kept = ServiceApplication.fromJson(quoteJsonFromApi(_offer(changes: all))).changes;
    expect(kept.length, 23);
    expect(kept.last.ordinal, 23, reason: 'the NEWEST step, the re-split, is the one a cut at 22 lost');
    expect(kept.last.kind, OfferChangeKind.resplit);
    expect(kept.where((OfferChange c) => c.kind == OfferChangeKind.priced).length, 2);
    final List<Map<String, dynamic>> beyond = <Map<String, dynamic>>[...all, <String, dynamic>{..._details, 'ordinal': 24}];
    expect(ServiceApplication.fromJson(quoteJsonFromApi(_offer(changes: beyond))).changes.length, 23, reason: 'a list the server cannot send is cut');
  });

  test('EVERY READER CARRIES THEM: D11\'s rows and its approved card, and D19\'s offers, go through the one mapper', () {
    final Map<String, dynamic> row = <String, dynamic>{
      ..._offer(changes: <Map<String, dynamic>>[_priced]),
      'contractor': <String, dynamic>{'id': 'c1', 'name': 'م'},
    };
    expect(ServiceApplication.fromJson(quoteRowJsonFromApi(row)).changes.single.kind, OfferChangeKind.priced);
    expect(ServiceApplication.fromJson(offerJsonFromApi(row, PlaceNames.fromJson(const <String, dynamic>{}))).changes.single.ordinal, 1);
  });

  test('`legacy` LINES (the old four-way cost_* shape, 0513): kept on the line, drawn read only; a real line is not legacy; and the '
      'sheet\'s body never carries the key', () {
    final ServiceApplication q = ServiceApplication.fromJson(quoteJsonFromApi(_offer(priceLines: <Map<String, dynamic>>[
      <String, dynamic>{'label': 'المصنعية', 'amount': 20000, 'legacy': true},
      <String, dynamic>{'label': 'أعمال الدهان', 'amount': 22000},
    ])));
    expect(q.priceLines.map((QuotePriceLine l) => '${l.label}|${l.amount}|${l.legacy}'), <String>['المصنعية|20000|true', 'أعمال الدهان|22000|false']);
    expect(q.priceLines[0].toJson().containsKey('legacy'), isFalse, reason: 'the offer sheet SENDS toJson: the API\'s body refuses a key it does not know');
    expect(quoteDraftToApi(q)['priceLines'], <Map<String, dynamic>>[
      <String, dynamic>{'label': 'المصنعية', 'amount': 20000},
      <String, dynamic>{'label': 'أعمال الدهان', 'amount': 22000},
    ]);
    // The copy of the offer keeps the flag.
    expect(ServiceApplication.fromJson(q.toJson()).priceLines.map((QuotePriceLine l) => l.legacy), <bool>[true, false]);
    // `legacy: 'yes'` is no flag.
    expect(QuotePriceLine.fromJson(<String, dynamic>{'label': 'x', 'amount': 1, 'legacy': 'yes'}).legacy, isFalse);
  });

  group('pendingOffersCount on the customer\'s own project read (D9, D10)', () {
    final PlaceNames names = PlaceNames.fromJson(const <String, dynamic>{
      'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
      'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
      'districts': <Map<String, dynamic>>[],
    });
    final TradeNames trades = TradeNames.fromJson(const <String, dynamic>{'items': <dynamic>[]});
    Map<String, dynamic> row(Map<String, dynamic> extra) => <String, dynamic>{
          'id': 'p-1', 'details': 'ترميم', 'postedAt': '2026-11-20T10:00:00.000Z', 'cityId': 7, 'status': 'open',
          'applicationsCount': 5, 'tradeIds': <int>[], ...extra,
        };
    AskedService read(Map<String, dynamic> extra) =>
        AskedService.fromJson(requestJsonFromMine(row(extra), names, trades, phone: '+966552160053'));

    test('it is read where the server sends it, and stays apart from applicationsCount (every quote ever filed)', () {
      final AskedService s = read(<String, dynamic>{'pendingOffersCount': 2});
      expect(<int?>[s.pendingOffersCount, s.applicationsCount], <int?>[2, 5]);
      expect(read(<String, dynamic>{'pendingOffersCount': 0}).pendingOffersCount, 0, reason: '0 is a count, not "absent"');
    });

    test('absent, null, negative or a string is null: the card falls back to nothing, never to a wrong number', () {
      expect(read(const <String, dynamic>{}).pendingOffersCount, isNull);
      for (final Object? bad in <Object?>[null, -1, '3', true]) {
        expect(read(<String, dynamic>{'pendingOffersCount': bad}).pendingOffersCount, isNull, reason: '$bad');
      }
    });

    test('toJson writes it only when there is one, and fromJson takes it back', () {
      final AskedService s = read(<String, dynamic>{'pendingOffersCount': 3});
      expect(AskedService.fromJson(s.toJson()).pendingOffersCount, 3);
      expect(read(const <String, dynamic>{}).toJson().containsKey('pendingOffersCount'), isFalse);
    });
  });
}
