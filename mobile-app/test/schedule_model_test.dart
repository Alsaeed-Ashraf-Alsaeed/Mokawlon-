// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The schedule talk's rows as every reader of an offer carries them (offrw B2c, push 4b; 0514's `schedule`): parsed once, never a throw on
// an old row, a missing list, a null or an unknown value; counted for the door's `seenRounds`; and carried through the wire mapping.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/data/models/service_application_model.dart';

Map<String, dynamic> _row(int ordinal, String kind, String by, {Map<String, dynamic>? more}) => <String, dynamic>{
      'ordinal': ordinal, 'kind': kind, 'by': by, 'startsOn': null, 'endsOn': null, 'wasStartsOn': null, 'wasEndsOn': null,
      'shiftDays': null, 'stageDates': null, 'note': '', 'at': '2026-11-20T08:00:00.000Z', ...?more,
    };

ServiceApplication _offer(Object? schedule) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'status': 'pending', 'price': 40000, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31', if (schedule != null) 'schedule': schedule,
    });

void main() {
  group('the schedule rows of an offer (0514)', () {
    test('a proposal, an acceptance with its «was» pair and shift, and a refusal are read as the wire sends them; days stay DAYS', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[
        _row(1, 'proposed', 'contractor', more: <String, dynamic>{
          'startsOn': '2026-12-05', 'endsOn': '2026-12-25', 'note': 'نبدأ بعد الإجازة',
          'stageDates': <Map<String, dynamic>>[
            <String, dynamic>{'stageKey': 'k1', 'endsOn': '2026-12-12'},
            <String, dynamic>{'stageKey': 'k2', 'endsOn': '2026-12-25'},
          ],
        }),
        _row(2, 'refused', 'customer', more: <String, dynamic>{'note': 'بعيد'}),
        _row(3, 'proposed', 'customer', more: <String, dynamic>{'startsOn': '2026-12-02', 'endsOn': '2026-12-20', 'note': 'أبكر'}),
        _row(4, 'accepted', 'contractor', more: <String, dynamic>{
          'startsOn': '2026-12-07', 'endsOn': '2026-12-25', 'wasStartsOn': '2026-12-01', 'wasEndsOn': '2026-12-31', 'shiftDays': 5,
        }),
      ]);
      expect(a.schedule.map((ScheduleRound r) => (r.ordinal, r.kind, r.by)), <(int, ScheduleKind, RoundBy)>[
        (1, ScheduleKind.proposed, RoundBy.contractor),
        (2, ScheduleKind.refused, RoundBy.customer),
        (3, ScheduleKind.proposed, RoundBy.customer),
        (4, ScheduleKind.accepted, RoundBy.contractor),
      ]);
      final ScheduleRound p = a.schedule[0];
      expect((p.startsOn, p.endsOn, p.note), ('2026-12-05', '2026-12-25', 'نبدأ بعد الإجازة'));
      expect(p.stageDates, const <StageDate>[StageDate('k1', '2026-12-12'), StageDate('k2', '2026-12-25')]);
      final ScheduleRound r = a.schedule[1];
      expect(<String>[r.startsOn, r.endsOn], <String>['', ''], reason: 'a refusal carries no dates');
      expect(r.stageDates, isEmpty);
      final ScheduleRound acc = a.schedule[3];
      expect((acc.wasStartsOn, acc.wasEndsOn, acc.shiftDays), ('2026-12-01', '2026-12-31', 5));
      expect(a.scheduleRead, 4);
    });

    test('a missing list, a null, a string, a row that is not a map, an unknown kind or side, a day that is not a day: never a throw', () {
      expect(_offer(null).schedule, isEmpty);
      expect(_offer(null).scheduleRead, 0);
      for (final Object? bad in <Object?>['x', 7, <String, dynamic>{'a': 1}]) {
        expect(_offer(bad).schedule, isEmpty, reason: '$bad');
      }
      final ServiceApplication a = _offer(<Object?>[
        'not a map',
        null,
        _row(1, 'withdrawn', 'contractor'), // a kind this build does not know
        _row(2, 'proposed', 'moderator'), // a side it does not know
        _row(0, 'refused', 'customer'), // no ordinal
        _row(3, 'proposed', 'customer', more: <String, dynamic>{'startsOn': '2026-02-30', 'endsOn': '12/31', 'stageDates': 'x', 'note': 5, 'shiftDays': 'a'}),
      ]);
      expect(a.schedule.map((ScheduleRound r) => r.ordinal), <int>[3]);
      final ScheduleRound r = a.schedule.single;
      expect(<Object>[r.startsOn, r.endsOn, r.note, r.shiftDays], <Object>['', '', '', 0]);
      expect(r.stageDates, isEmpty);
      // The door compares `seenRounds` with EVERY row it holds: the ones this build cannot draw are counted (the non-maps are not rows).
      expect(a.scheduleRead, 4, reason: 'the four map rows: three this build cannot draw, one it can');
    });

    test('rows come out by their ordinal, and no more than ten are kept', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[
        for (int i = 12; i >= 1; i--) _row(i, 'refused', i.isEven ? 'customer' : 'contractor'),
      ]);
      expect(a.schedule.map((ScheduleRound r) => r.ordinal), <int>[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(a.scheduleRead, 12, reason: 'what the page read is what the wire carried, even past the ten it keeps');
    });

    test('the wire mapping carries the list on every reader (D11, D12, D18, D19 all go through quoteJsonFromApi)', () {
      final Map<String, dynamic> wire = <String, dynamic>{
        'id': 'q1', 'status': 'pending', 'price': 100,
        'schedule': <Map<String, dynamic>>[_row(1, 'proposed', 'customer', more: <String, dynamic>{'startsOn': '2026-12-02', 'endsOn': '2026-12-10', 'note': 'x'})],
      };
      expect(ServiceApplication.fromJson(quoteRowJsonFromApi(wire)).schedule.single.startsOn, '2026-12-02');
      expect(ServiceApplication.fromJson(quoteJsonFromApi(wire)).schedule.length, 1);
      // An old server: no key at all.
      expect(ServiceApplication.fromJson(quoteRowJsonFromApi(<String, dynamic>{'id': 'q1', 'status': 'pending'})).schedule, isEmpty);
    });

    test('toJson then fromJson keeps the rows', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[
        _row(1, 'proposed', 'contractor', more: <String, dynamic>{
          'startsOn': '2026-12-05', 'endsOn': '2026-12-25', 'note': 'ن',
          'stageDates': <Map<String, dynamic>>[<String, dynamic>{'stageKey': 'k1', 'endsOn': '2026-12-25'}],
        }),
      ]);
      final ServiceApplication b = ServiceApplication.fromJson(a.toJson());
      expect(b.schedule.single.stageDates, const <StageDate>[StageDate('k1', '2026-12-25')]);
      expect(b.schedule.single.note, 'ن');
    });
  });
}
