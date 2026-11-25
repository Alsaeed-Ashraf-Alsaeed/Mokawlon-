// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderator's own timeline of an offer carries the schedule talk too (offrw B2c, push 4b; the moderator's read answers `schedule` beside
// `changes`, B4B-SITE-HALF §2): each move in the third person, oldest first among the rounds and the steps, an accepted row with what it
// replaced and what it moved. A server before 0514 sends none and the timeline is as it was.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/moderator_offer.dart';
import 'package:real_state/ui/pages/moderator_offer_page.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

Map<String, dynamic> _row(int n, String kind, String by, String at, {String? start, String? end, String note = '', Map<String, dynamic>? more}) =>
    <String, dynamic>{
      'ordinal': n, 'kind': kind, 'by': by, 'startsOn': start, 'endsOn': end, 'wasStartsOn': null, 'wasEndsOn': null, 'shiftDays': null,
      'stageDates': null, 'note': note, 'at': at, ...?more,
    };

Map<String, dynamic> _answer({Object? schedule}) => <String, dynamic>{
      'quote': <String, dynamic>{'id': 'o1', 'status': 'pending', 'price': 38000, 'filedAt': '2026-11-10T08:00:00.000Z', 'contractor': <String, dynamic>{'name': 'م'}},
      'rounds': <Map<String, dynamic>>[
        <String, dynamic>{'ordinal': 1, 'byRole': 'customer', 'kind': 'counter', 'price': 35000, 'durationDays': 0, 'note': 'أقل', 'at': '2026-11-11T08:00:00.000Z'},
      ],
      'changes': <Map<String, dynamic>>[],
      'messages': <Map<String, dynamic>>[],
      'request': <String, dynamic>{'status': 'open', 'deleted': false, 'customerName': 'ع'},
      if (schedule != null) 'schedule': schedule,
    };

void main() {
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => DateTime.utc(2026, 11, 25, 9);
  });
  tearDown(() => terms.quoteNow = wasNow);

  test('the schedule talk sits among the rounds by its moments, each move in the third person; an acceptance says what it replaced and moved', () {
    final ModeratorOffer o = ModeratorOffer.fromJson(_answer(schedule: <Map<String, dynamic>>[
      _row(1, 'proposed', 'contractor', '2026-11-12T08:00:00.000Z', start: '2026-12-05', end: '2026-12-25', note: 'بعد الإجازة'),
      _row(2, 'refused', 'customer', '2026-11-13T08:00:00.000Z', note: 'بعيد'),
      _row(3, 'proposed', 'customer', '2026-11-14T08:00:00.000Z', start: '2026-11-20', end: '2026-12-10', note: 'أبكر'),
      _row(4, 'accepted', 'contractor', '2026-11-15T08:00:00.000Z', start: '2026-11-25', end: '2026-12-15', more: <String, dynamic>{
        'wasStartsOn': '2026-12-01', 'wasEndsOn': '2026-12-31', 'shiftDays': 5,
        'stageDates': <Map<String, dynamic>>[<String, dynamic>{'stageKey': 'k1', 'endsOn': '2026-12-15'}],
      }),
    ]));
    final List<ModeratorEvent> events = moderatorEvents(o);
    expect(events.map((ModeratorEvent e) => e.title).toList(), <String>[
      'أُرسل العرض',
      'اقترح العميل سعرًا: 35,000 ريال',
      'اقترح المقاول موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر',
      'رفض العميل الموعد الجديد',
      'اقترح العميل موعدًا جديدًا: من 20 نوفمبر إلى 10 ديسمبر',
      'وافق المقاول على الموعد الجديد',
    ]);
    expect(events[2].lines, <String>['الرسالة: بعد الإجازة']);
    expect(events[3].lines, <String>['السبب: بعيد']);
    expect(events[5].lines, <String>[
      'من 25 نوفمبر إلى 15 ديسمبر', 'كان من 1 ديسمبر إلى 31 ديسمبر', 'نُقلت المواعيد بمقدار 5 أيام لأن بداية الموعد المقترح كانت قد مضت', 'اعتُمدت مواعيد جديدة للمراحل',
    ]);
    expect(events[2].key, 'moderatorEvent-schedule-1');
    expect(events[5].lines.any((String l) => l.startsWith('و')), isFalse, reason: 'NIT 5: no line begins with a «و» that follows nothing');
  });

  test('NIT 1: one day is «يوم واحد» after «بمقدار», and two are «يومين»', () {
    List<String> lines(int days) => moderatorEvents(ModeratorOffer.fromJson(_answer(schedule: <Map<String, dynamic>>[
          _row(1, 'accepted', 'customer', '2026-11-15T08:00:00.000Z', start: '2026-11-25', end: '2026-12-15', more: <String, dynamic>{'shiftDays': days}),
        ]))).last.lines;
    expect(lines(1), contains('نُقلت المواعيد بمقدار يوم واحد لأن بداية الموعد المقترح كانت قد مضت'));
    expect(lines(2), contains('نُقلت المواعيد بمقدار يومين لأن بداية الموعد المقترح كانت قد مضت'));
    expect(lines(11), contains('نُقلت المواعيد بمقدار 11 يومًا لأن بداية الموعد المقترح كانت قد مضت'));
  });

  test('a server before 0514, a null, a string or a row nobody can draw: the timeline is as it was and nothing throws', () {
    final int base = moderatorEvents(ModeratorOffer.fromJson(_answer())).length;
    expect(base, 2);
    for (final Object? bad in <Object?>[null, 'x', <String, dynamic>{}, <Object?>['x', null, <String, dynamic>{'kind': 'new', 'by': 'customer', 'ordinal': 1}]]) {
      expect(moderatorEvents(ModeratorOffer.fromJson(_answer(schedule: bad))).length, base, reason: '$bad');
    }
  });
}
