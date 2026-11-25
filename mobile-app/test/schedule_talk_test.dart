// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The schedule talk's RULES (offrw B2c, push 4b; DECISIONS-v3 §S, PLAN-v2 §14.3, the server's 0514): whose turn it is, the ten rows with
// the tenth only an answer, an agreed schedule final, no talk without a price and dates, a lapsed start shifted (H4), the milestones fitted
// (S3), and the date rules asked before a send in the door's own order.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/schedule_talk.dart';

Map<String, dynamic> _row(int ordinal, String kind, String by, {String? start, String? end, Map<String, dynamic>? more}) => <String, dynamic>{
      'ordinal': ordinal, 'kind': kind, 'by': by, 'startsOn': start, 'endsOn': end, 'wasStartsOn': null, 'wasEndsOn': null,
      'shiftDays': null, 'stageDates': null, 'note': kind == 'proposed' ? 'سبب' : '', 'at': '2026-11-20T08:00:00.000Z', ...?more,
    };

/// An offer of [price] and the days [start]..[end], with the given talk, and the milestones [stages] (key: end day).
ServiceApplication _offer(List<Map<String, dynamic>> talk,
        {num price = 40000, String start = '2026-12-01', String end = '2026-12-31', String status = 'pending', Map<String, String>? stages}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'status': status, 'price': price,
      if (start.isNotEmpty) 'startsOn': start,
      if (end.isNotEmpty) 'endsOn': end,
      'schedule': talk,
      'proposedStages': <Map<String, dynamic>>[
        for (final MapEntry<String, String> e in (stages ?? const <String, String>{}).entries)
          <String, dynamic>{'id': e.key, 'title': 'مرحلة ${e.key}', 'amount': 1000, 'endsOn': e.value},
      ],
    });

/// [n] rows: the state reads only the last one and the count, so the ones before it are refusals; the last is [lastKind] by [lastBy].
List<Map<String, dynamic>> _talk(int n, {String lastBy = 'customer', String lastKind = 'proposed'}) => <Map<String, dynamic>>[
      for (int i = 1; i <= n; i++)
        i == n
            ? _row(i, lastKind, lastBy, start: lastKind == 'refused' ? null : '2026-12-02', end: lastKind == 'refused' ? null : '2026-12-20')
            : _row(i, 'refused', i.isEven ? 'customer' : 'contractor'),
    ];

void main() {
  group('whose turn it is (S2), and the cap (S4)', () {
    test('no rows: either side may propose; nobody owes an answer', () {
      final ServiceApplication a = _offer(const <Map<String, dynamic>>[]);
      expect(a.scheduleState, ScheduleTalkState.none);
      expect(<bool>[a.canProposeSchedule(RoundBy.customer), a.canProposeSchedule(RoundBy.contractor)], <bool>[true, true]);
      expect(<bool>[a.canAnswerSchedule(RoundBy.customer), a.canAnswerSchedule(RoundBy.contractor)], <bool>[false, false]);
    });

    test('THE TURN RULE: a side whose own proposal waits cannot propose again; the other side may answer or propose back', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[_row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25')]);
      expect(a.scheduleState, ScheduleTalkState.waitingOnCustomer);
      expect(a.canProposeSchedule(RoundBy.contractor), isFalse, reason: 'his own proposal is the latest: schedule_not_your_turn');
      expect(a.canProposeSchedule(RoundBy.customer), isTrue, reason: 'a counter answers the waiting proposal');
      expect(a.canAnswerSchedule(RoundBy.customer), isTrue);
      expect(a.canAnswerSchedule(RoundBy.contractor), isFalse);
      expect(a.scheduleAwaiting, RoundBy.customer);
      final ServiceApplication b = _offer(<Map<String, dynamic>>[_row(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25')]);
      expect(b.scheduleState, ScheduleTalkState.waitingOnContractor);
      expect(<bool>[b.canProposeSchedule(RoundBy.customer), b.canProposeSchedule(RoundBy.contractor)], <bool>[false, true]);
    });

    test('after a refusal either side may propose again (the turn rule is about a proposal waiting)', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[
        _row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25'),
        _row(2, 'refused', 'customer'),
      ]);
      expect(a.scheduleState, ScheduleTalkState.refused);
      expect(<bool>[a.canProposeSchedule(RoundBy.customer), a.canProposeSchedule(RoundBy.contractor)], <bool>[true, true]);
    });

    test('THE CAP: with eight rows a proposal is still offered; with NINE it is not (the tenth can only be an answer); with ten nothing', () {
      expect(_offer(_talk(8, lastKind: 'refused')).canProposeSchedule(RoundBy.contractor), isTrue);
      // Nine rows, the ninth a customer's waiting proposal: the contractor can ANSWER it (the tenth row) but cannot counter.
      final ServiceApplication nine = _offer(_talk(9));
      expect(nine.scheduleRead, 9);
      expect(nine.scheduleState, ScheduleTalkState.waitingOnContractor);
      expect(nine.canProposeSchedule(RoundBy.contractor), isFalse, reason: 'a proposal at the tenth row is schedule_rounds_full');
      expect(nine.canProposeSchedule(RoundBy.customer), isFalse);
      expect(nine.canAnswerSchedule(RoundBy.contractor), isTrue, reason: 'the tenth row is an answer');
      expect(nine.canAcceptSchedule(RoundBy.contractor), isTrue);
      // Nine rows and the ninth a refusal: nobody may file anything.
      final ServiceApplication nineRefused = _offer(_talk(9, lastKind: 'refused'));
      expect(nineRefused.scheduleState, ScheduleTalkState.over);
      expect(<bool>[nineRefused.canProposeSchedule(RoundBy.customer), nineRefused.canProposeSchedule(RoundBy.contractor)], <bool>[false, false]);
      expect(scheduleStateLine(nineRefused, viewerIsCustomer: true), kScheduleOverLine);
      // Ten rows: over, whatever the last one is.
      final ServiceApplication ten = _offer(_talk(10, lastKind: 'refused'));
      expect(ten.scheduleState, ScheduleTalkState.over);
      expect(ten.canAnswerSchedule(RoundBy.customer) || ten.canAnswerSchedule(RoundBy.contractor), isFalse);
    });

    test('rows this build cannot draw still count toward the cap, and an offer with only such rows is left alone', () {
      final ServiceApplication a = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q1', 'status': 'pending', 'price': 4, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
        'schedule': <Map<String, dynamic>>[<String, dynamic>{'ordinal': 1, 'kind': 'a-new-kind', 'by': 'contractor'}],
      });
      expect(a.scheduleRead, 1);
      expect(a.canProposeSchedule(RoundBy.customer), isFalse);
    });

    test('AN AGREED SCHEDULE IS FINAL: nothing more is offered, an answer included (S5, LOW-2)', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[
        _row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25'),
        _row(2, 'accepted', 'customer', start: '2026-12-05', end: '2026-12-25', more: <String, dynamic>{'shiftDays': 0}),
      ]);
      expect(a.scheduleState, ScheduleTalkState.agreed);
      for (final RoundBy side in RoundBy.values) {
        expect(a.canProposeSchedule(side), isFalse);
        expect(a.canAnswerSchedule(side), isFalse);
      }
      expect(scheduleStateLine(a, viewerIsCustomer: false), kScheduleAgreedLine);
    });

    test('S6/LOW-1: an offer with no price, or no DATES (a length alone is not a period), has no talk; a closed offer neither', () {
      const List<Map<String, dynamic>> none = <Map<String, dynamic>>[];
      expect(_offer(none, price: 0).canProposeSchedule(RoundBy.customer), isFalse);
      expect(_offer(none, start: '', end: '').canProposeSchedule(RoundBy.contractor), isFalse);
      expect(_offer(none, status: 'rejected').canProposeSchedule(RoundBy.customer), isFalse);
      expect(_offer(none, status: 'withdrawn').canProposeSchedule(RoundBy.customer), isFalse);
      expect(_offer(none, status: 'approved').canProposeSchedule(RoundBy.customer), isFalse);
      // A refusal is not asked the offer's terms: the offer lost its price while a proposal waited.
      final ServiceApplication lost = _offer(<Map<String, dynamic>>[_row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25')], price: 0);
      expect(lost.canAnswerSchedule(RoundBy.customer), isTrue, reason: 'a refusal passes');
      expect(lost.canAcceptSchedule(RoundBy.customer), isFalse, reason: 'an accept needs the terms (schedule_needs_terms)');
    });

    test('§14.3.8: a contractor\'s proposal whose milestone keys are no longer the offer\'s reads closed: no accept, a refusal and a counter pass', () {
      final ScheduleRound p = ScheduleRound.tryParse(_row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25',
          more: <String, dynamic>{'stageDates': <Map<String, dynamic>>[<String, dynamic>{'stageKey': 'k1', 'endsOn': '2026-12-25'}]}))!;
      final List<Map<String, dynamic>> talk = <Map<String, dynamic>>[
        _row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25',
            more: <String, dynamic>{'stageDates': <Map<String, dynamic>>[<String, dynamic>{'stageKey': 'k1', 'endsOn': '2026-12-25'}]}),
      ];
      final ServiceApplication same = _offer(talk, stages: <String, String>{'k1': '2026-12-25'});
      expect(same.scheduleKeysMatch(p), isTrue);
      expect(same.canAcceptSchedule(RoundBy.customer), isTrue);
      expect(same.scheduleWaitsOnCustomer, isTrue);
      final ServiceApplication moved = _offer(talk, stages: <String, String>{'k9': '2026-12-25'});
      expect(moved.canAcceptSchedule(RoundBy.customer), isFalse);
      expect(moved.canAnswerSchedule(RoundBy.customer), isTrue, reason: '«رفض» and «موعد جديد» still pass');
      expect(moved.canProposeSchedule(RoundBy.customer), isTrue);
      expect(moved.scheduleWaitsOnCustomer, isFalse, reason: 'a closed proposal does not block the hire');
    });

    test('the customer\'s OWN waiting proposal never blocks (H2): it is named, not answered', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[_row(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25')]);
      expect(a.scheduleOwnWaitsOnContractor, isTrue);
      expect(a.scheduleWaitsOnCustomer, isFalse);
    });
  });

  group('H4: an acceptance after the proposed start has passed shifts the schedule', () {
    final ServiceApplication offer = _offer(const <Map<String, dynamic>>[]);
    ScheduleRound proposal(String start, String end) => ScheduleRound.tryParse(_row(1, 'proposed', 'customer', start: start, end: end))!;

    test('a proposal that MOVES the start and whose start is before today moves by the days between: start today, the length kept', () {
      final ScheduleRound p = proposal('2026-11-20', '2026-12-10');
      expect(scheduleShiftDays(offer, p, today: '2026-11-25'), 5);
      final ({String startsOn, String endsOn, int shift}) d = scheduleAcceptedDates(offer, p, today: '2026-11-25');
      expect((d.startsOn, d.endsOn, d.shift), ('2026-11-25', '2026-12-15', 5));
    });

    test('no shift when the start is today or later, or when the proposal did not move the offer\'s own start (0503\'s hire shift is for that)', () {
      expect(scheduleShiftDays(offer, proposal('2026-11-25', '2026-12-10'), today: '2026-11-25'), 0);
      expect(scheduleShiftDays(offer, proposal('2026-12-05', '2026-12-10'), today: '2026-11-25'), 0);
      final ServiceApplication lapsed = _offer(const <Map<String, dynamic>>[], start: '2026-11-10', end: '2026-12-10');
      expect(scheduleShiftDays(lapsed, proposal('2026-11-10', '2026-12-20'), today: '2026-11-25'), 0, reason: 'an end-only proposal');
    });

    test('the hint says the schedule starts today and every date moves, and the number after «بمقدار» AGREES: one, two, three to ten, eleven and over', () {
      expect(scheduleShiftHint(5), 'مضى موعد البدء المقترح، فسيبدأ الموعد اليوم وتتحرك كل التواريخ بمقدار 5 أيام');
      expect(scheduleShiftHint(1), 'مضى موعد البدء المقترح، فسيبدأ الموعد اليوم وتتحرك كل التواريخ بمقدار يوم واحد');
      expect(<String>[for (final int n in <int>[1, 2, 3, 10, 11, 12, 99, 100]) scheduleShiftLabel(n)],
          <String>['يوم واحد', 'يومين', '3 أيام', '10 أيام', '11 يومًا', '12 يومًا', '99 يومًا', '100 يوم']);
    });
  });

  group('S3: the milestones fitted inside the new period', () {
    MilestoneDay m(String k, String d) => (key: k, endsOn: d);
    List<String> days(List<MilestoneDay> r) => <String>[for (final MilestoneDay x in r) x.endsOn];

    test('a pure shift when the length is the same: each milestone keeps its place', () {
      final List<MilestoneDay> out = fitMilestoneDates(
          <MilestoneDay>[m('a', '2026-12-10'), m('b', '2026-12-20'), m('c', '2026-12-31')], '2026-12-01', '2026-12-31', '2026-12-05', '2027-01-04');
      expect(days(out), <String>['2026-12-14', '2026-12-24', '2027-01-04']);
      expect(out.map((MilestoneDay x) => x.key), <String>['a', 'b', 'c']);
    });

    test('scaled to a longer and to a shorter length, whole days', () {
      expect(days(fitMilestoneDates(<MilestoneDay>[m('a', '2026-12-05'), m('b', '2026-12-11')], '2026-12-01', '2026-12-11', '2026-12-01', '2026-12-21')),
          <String>['2026-12-09', '2026-12-21']);
      expect(days(fitMilestoneDates(<MilestoneDay>[m('a', '2026-12-16'), m('b', '2026-12-31')], '2026-12-01', '2026-12-31', '2026-12-01', '2026-12-16')),
          <String>['2026-12-09', '2026-12-16']);
    });

    test('THE LAST MILESTONE IS THE END DATE, even when it was not the old end', () {
      final List<MilestoneDay> out =
          fitMilestoneDates(<MilestoneDay>[m('a', '2026-12-05'), m('b', '2026-12-20')], '2026-12-01', '2026-12-31', '2026-12-10', '2026-12-30');
      expect(out.last.endsOn, '2026-12-30');
    });

    test('distinct and inside, down to AS MANY DAYS AS MILESTONES (n = days: one day each)', () {
      final List<MilestoneDay> out = fitMilestoneDates(
          <MilestoneDay>[m('a', '2026-12-01'), m('b', '2026-12-01'), m('c', '2026-12-02'), m('d', '2026-12-31')],
          '2026-12-01', '2026-12-31', '2026-12-07', '2026-12-10');
      expect(days(out), <String>['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
    });

    test('rows in any order keep their own key; a milestone with no end yet is laid out evenly; no milestones, nothing', () {
      final List<MilestoneDay> out = fitMilestoneDates(
          <MilestoneDay>[m('late', '2026-12-31'), m('early', '2026-12-05')], '2026-12-01', '2026-12-31', '2026-12-01', '2026-12-31');
      expect(<String, String>{for (final MilestoneDay x in out) x.key: x.endsOn}, <String, String>{'late': '2026-12-31', 'early': '2026-12-05'});
      expect(days(fitMilestoneDates(<MilestoneDay>[m('a', ''), m('b', ''), m('c', '')], '2026-12-01', '2026-12-30', '2026-12-01', '2026-12-30')),
          <String>['2026-12-10', '2026-12-20', '2026-12-30']);
      expect(fitMilestoneDates(const <MilestoneDay>[], '2026-12-01', '2026-12-31', '2026-12-05', '2026-12-25'), isEmpty);
    });

    test('FOR EVERY SIZE: strictly increasing, inside [start, end], the last on the end, whenever there is a day each', () {
      for (int n = 1; n <= 12; n++) {
        for (final int oldLen in <int>[1, 2, 7, 31, 90]) {
          for (final int newLen in <int>[n, n + 1, n + 5, 31, 120, 400]) {
            if (newLen < n) continue;
            final String oldStart = '2026-12-01', oldEnd = quoteDayPlusForTest(oldStart, oldLen - 1);
            final List<MilestoneDay> rows = <MilestoneDay>[
              for (int i = 0; i < n; i++) m('k$i', quoteDayPlusForTest(oldStart, ((i + 1) * oldLen / n).ceil() - 1)),
            ];
            final String newStart = '2027-01-03', newEnd = quoteDayPlusForTest(newStart, newLen - 1);
            final List<String> out = days(fitMilestoneDates(rows, oldStart, oldEnd, newStart, newEnd));
            final String why = 'n=$n old=$oldLen new=$newLen -> $out';
            expect(out.last, newEnd, reason: why);
            expect(out.first.compareTo(newStart) >= 0, isTrue, reason: why);
            for (int i = 1; i < n; i++) {
              expect(out[i].compareTo(out[i - 1]) > 0, isTrue, reason: why);
            }
          }
        }
      }
    });
  });

  group('the date rules, asked before a send, in the door\'s order (0501, 0514)', () {
    final ServiceApplication offer = _offer(const <Map<String, dynamic>>[], stages: <String, String>{'k1': '2026-12-15', 'k2': '2026-12-31'});
    String? check({
      RoundBy side = RoundBy.customer,
      String start = '2026-12-05',
      String end = '2026-12-25',
      List<StageDate> stages = const <StageDate>[],
      String note = 'نبدأ بعد الإجازة',
      ServiceApplication? over,
    }) =>
        scheduleProposalProblem(offer: over ?? offer, side: side, startsOn: start, endsOn: end, stageDates: stages, note: note, today: '2026-11-25');
    const List<StageDate> okStages = <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-25')];

    test('a good customer\'s proposal and a good contractor\'s proposal pass', () {
      expect(check(), isNull);
      expect(check(side: RoundBy.contractor, stages: okStages), isNull);
    });

    test('both dates; the message (required, at most 280 CODE POINTS); end after start; at most ten years', () {
      expect(check(start: ''), 'اختر تاريخ البدء وتاريخ الانتهاء معًا');
      expect(check(end: ''), 'اختر تاريخ البدء وتاريخ الانتهاء معًا');
      expect(check(note: '   '), 'اكتب رسالة مع الموعد الجديد');
      expect(check(note: '😀' * 280), isNull, reason: '280 code points, 560 UTF-16 units');
      expect(check(note: '😀' * 281), 'الرسالة أطول من 280 حرفًا');
      // The door counts the note TRIMMED, and the body sends it trimmed: blanks around 280 letters are no excess (review A, F3).
      expect(check(note: '${'ب' * 278}     '), isNull, reason: '278 letters and five blanks: 278 after the trim');
      expect(check(note: '   ${'ب' * 280}  '), isNull, reason: '280 letters between blanks');
      expect(check(note: '  ${'ب' * 281}'), 'الرسالة أطول من 280 حرفًا', reason: '281 letters are 281 whatever surrounds them');
      expect(check(start: '2026-12-25', end: '2026-12-05'), 'تاريخ الانتهاء قبل تاريخ البدء');
      expect(check(end: quoteDayPlusForTest('2026-12-05', 3650)), 'المدة أطول من الحد المسموح');
      expect(check(end: quoteDayPlusForTest('2026-12-05', 3649)), isNull, reason: '3650 days, both ends counted, is the most');
    });

    test('NOT PAST IN RIYADH: an end before today, a start before today (when it MOVES the start), a start over a year ahead', () {
      expect(check(start: '2026-11-01', end: '2026-11-24'), 'تاريخ الانتهاء مضى، اختر تاريخًا جديدًا');
      expect(check(start: '2026-11-24', end: '2026-12-25'), 'تاريخ البدء مضى، اختر تاريخًا جديدًا');
      expect(check(start: '2026-11-25', end: '2026-12-25'), isNull, reason: 'today is allowed');
      expect(check(start: '2027-11-25', end: '2027-12-25'), isNull, reason: 'a year ahead to the day');
      expect(check(start: '2027-11-26', end: '2027-12-25'), 'تاريخ البدء بعيد، اختر تاريخًا خلال سنة');
      // The start the offer ALREADY has, though it lapsed (a late visit), is not asked again: an end-only proposal passes.
      final ServiceApplication lapsed = _offer(const <Map<String, dynamic>>[], start: '2026-11-10', end: '2026-12-10');
      expect(check(over: lapsed, start: '2026-11-10', end: '2026-12-20'), isNull);
      expect(check(over: lapsed, start: '2026-11-11', end: '2026-12-20'), 'تاريخ البدء مضى، اختر تاريخًا جديدًا');
    });

    test('29 February: a year after 2027-02-28... and a leap day goes to the 28th, as Postgres counts it', () {
      expect(quoteDayOneYearAfter('2028-02-29'), '2029-02-28');
      expect(quoteDayOneYearAfter('2026-11-25'), '2027-11-25');
    });

    test('«هذا هو الموعد الحالي»: the offer\'s own dates (and, a contractor\'s, its own milestone dates) are no proposal', () {
      expect(check(start: '2026-12-01', end: '2026-12-31'), 'هذا هو الموعد الحالي، اختر مواعيد مختلفة');
      const List<StageDate> same = <StageDate>[StageDate('k1', '2026-12-15'), StageDate('k2', '2026-12-31')];
      expect(check(side: RoundBy.contractor, start: '2026-12-01', end: '2026-12-31', stages: same), 'هذا هو الموعد الحالي، اختر مواعيد مختلفة');
      expect(check(side: RoundBy.contractor, start: '2026-12-01', end: '2026-12-31', stages: const <StageDate>[StageDate('k1', '2026-12-16'), StageDate('k2', '2026-12-31')]),
          isNull, reason: 'a milestone moved: something differs');
    });

    test('M6: a customer\'s period shorter than the offer\'s milestone count is refused; as many days as milestones is fine', () {
      expect(check(start: '2026-12-05', end: '2026-12-05'), 'المدة أقصر من عدد مراحل العرض');
      expect(check(start: '2026-12-05', end: '2026-12-06'), isNull);
    });

    test('a contractor\'s milestones: every one dated, inside the period, each on a day of its own, and the sentence NAMES the milestone at fault (b2cfix «Left» 3)', () {
      // The fixture's milestones are «مرحلة k1» and «مرحلة k2».
      expect(check(side: RoundBy.contractor), 'اختر تاريخ انتهاء مرحلة «مرحلة k1»', reason: 'none dated: the first is named');
      expect(check(side: RoundBy.contractor, stages: const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '')]), 'اختر تاريخ انتهاء مرحلة «مرحلة k2»');
      expect(check(side: RoundBy.contractor, stages: const <StageDate>[StageDate('k1', '2026-12-04'), StageDate('k2', '2026-12-25')]),
          'تاريخ انتهاء مرحلة «مرحلة k1» خارج مدة الموعد الجديد');
      expect(check(side: RoundBy.contractor, stages: const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-26')]),
          'تاريخ انتهاء مرحلة «مرحلة k2» خارج مدة الموعد الجديد');
      expect(check(side: RoundBy.contractor, stages: const <StageDate>[StageDate('k1', '2026-12-25'), StageDate('k2', '2026-12-25')]),
          'مرحلتا «مرحلة k1» و«مرحلة k2» تنتهيان في اليوم نفسه، لكل مرحلة تاريخ انتهاء مختلف');
    });

    test('the milestone is named by ITS title, in the door\'s order (undated, then outside, then the same day), whichever of the offer\'s it is', () {
      final ServiceApplication named = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q1', 'status': 'pending', 'price': 40000, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'schedule': const <dynamic>[],
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': 1000, 'endsOn': '2026-12-15'},
          <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 1000, 'endsOn': '2026-12-31'},
          <String, dynamic>{'id': 'k3', 'title': 'التسليم', 'amount': 1000, 'endsOn': '2026-12-31'},
        ],
      });
      String? ask(List<StageDate> stages) => check(over: named, side: RoundBy.contractor, stages: stages);
      expect(ask(const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-12'), StageDate('k3', '')]), 'اختر تاريخ انتهاء مرحلة «التسليم»');
      expect(ask(const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-26'), StageDate('k3', '2026-12-25')]), 'تاريخ انتهاء مرحلة «التشطيب» خارج مدة الموعد الجديد');
      expect(ask(const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-25'), StageDate('k3', '2026-12-25')]),
          'مرحلتا «التشطيب» و«التسليم» تنتهيان في اليوم نفسه، لكل مرحلة تاريخ انتهاء مختلف');
      // Undated is asked before outside, outside before the same day (the door's order).
      expect(ask(const <StageDate>[StageDate('k1', ''), StageDate('k2', '2026-12-26'), StageDate('k3', '2026-12-26')]), 'اختر تاريخ انتهاء مرحلة «الحفر»');
      expect(ask(const <StageDate>[StageDate('k1', '2026-12-04'), StageDate('k2', '2026-12-25'), StageDate('k3', '2026-12-25')]), 'تاريخ انتهاء مرحلة «الحفر» خارج مدة الموعد الجديد');
      expect(ask(const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-20'), StageDate('k3', '2026-12-25')]), isNull, reason: 'CONTROL: a good fit passes');
      // A milestone missing from the list reads undated, and is named.
      expect(ask(const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-20')]), 'اختر تاريخ انتهاء مرحلة «التسليم»');
    });

    test('an acceptance\'s fitted milestones are held to the period the acceptance LEAVES, and the sentence NAMES the milestone at fault (B L-5)', () {
      const Map<String, String> titles = <String, String>{'k1': 'الحفر', 'k2': 'التشطيب', 'k3': 'التسليم'};
      FitProblem? fit(List<StageDate> dates, {String start = '2026-12-05', String end = '2026-12-25'}) =>
          scheduleFitProblem(startsOn: start, endsOn: end, stageDates: dates, titles: titles);
      expect(fit(okStages), isNull);
      expect(fit(const <StageDate>[StageDate('k1', '2026-12-04'), StageDate('k2', '2026-12-25')])!.sentence, 'تاريخ انتهاء مرحلة «الحفر» خارج مدة الموعد الجديد');
      expect(fit(const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-26')])!.sentence, 'تاريخ انتهاء مرحلة «التشطيب» خارج مدة الموعد الجديد');
      expect(fit(const <StageDate>[StageDate('k1', '2026-12-25'), StageDate('k2', '2026-12-25')])!.sentence,
          'مرحلتا «الحفر» و«التشطيب» تنتهيان في اليوم نفسه، لكل مرحلة تاريخ انتهاء مختلف');
      expect(fit(const <StageDate>[StageDate('k1', ''), StageDate('k2', '2026-12-25')])!.sentence, 'اختر تاريخ انتهاء مرحلة «الحفر»');
      expect(fit(const <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '')])!.sentence, 'اختر تاريخ انتهاء مرحلة «التشطيب»');
      // The keys to mark: every milestone at fault, none other.
      expect(fit(const <StageDate>[StageDate('k1', '2026-12-25'), StageDate('k2', '2026-12-25'), StageDate('k3', '2026-12-10')])!.keys, <String>{'k1', 'k2'});
      expect(fit(const <StageDate>[StageDate('k1', '2026-12-04'), StageDate('k2', '2026-12-26'), StageDate('k3', '2026-12-10')])!.keys, <String>{'k1', 'k2'});
      expect(fit(const <StageDate>[StageDate('k1', ''), StageDate('k2', '2026-12-25'), StageDate('k3', '')])!.keys, <String>{'k1', 'k3'});
      // A milestone with no name known is still named something.
      expect(scheduleFitProblem(startsOn: '2026-12-05', endsOn: '2026-12-25', stageDates: const <StageDate>[StageDate('zz', '')])!.sentence, 'اختر تاريخ انتهاء مرحلة «مرحلة»');
    });

    test('the frame is the SHIFTED period: milestones that sit inside the proposal but past the shifted end are outside it', () {
      // Proposed 20 Nov - 20 Dec, accepted on 25 Nov: the acceptance leaves 25 Nov - 25 Dec.
      const List<StageDate> shifted = <StageDate>[StageDate('k1', '2026-12-09'), StageDate('k2', '2026-12-25')];
      expect(scheduleFitProblem(startsOn: '2026-11-25', endsOn: '2026-12-25', stageDates: shifted), isNull);
      expect(scheduleFitProblem(startsOn: '2026-11-20', endsOn: '2026-12-20', stageDates: shifted)!.keys, <String>{'k2'}, reason: 'against the unshifted frame the last would be outside');
    });
  });

  group('where the talk stands, in the viewer\'s words (B review: M-1, L-2, L-4, NIT 2)', () {
    final List<Map<String, dynamic>> contractorsProposal = <Map<String, dynamic>>[_row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25')];
    final List<Map<String, dynamic>> customersProposal = <Map<String, dynamic>>[_row(1, 'proposed', 'customer', start: '2026-12-05', end: '2026-12-25')];

    test('M-1: a proposal still waiting on an offer that is NOT pending (hired, refused, withdrawn) reads CLOSED to both sides, never «بانتظار …»', () {
      for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
        for (final List<Map<String, dynamic>> talk in <List<Map<String, dynamic>>>[contractorsProposal, customersProposal]) {
          for (final bool customer in <bool>[true, false]) {
            expect(scheduleStateLine(_offer(talk, status: status), viewerIsCustomer: customer), kScheduleClosedUnansweredLine,
                reason: '$status, ${talk == contractorsProposal ? 'his' : 'hers'}, ${customer ? 'customer' : 'contractor'}');
          }
        }
      }
      expect(kScheduleClosedUnansweredLine, 'أُغلق الاقتراح دون رد');
      // While pending, the same talk reads as it did.
      expect(scheduleStateLine(_offer(contractorsProposal), viewerIsCustomer: true), 'بانتظار ردك');
      expect(scheduleStateLine(_offer(contractorsProposal), viewerIsCustomer: false), 'بانتظار رد العميل');
      expect(scheduleStateLine(_offer(customersProposal), viewerIsCustomer: true), 'بانتظار رد المقاول');
      expect(scheduleStateLine(_offer(customersProposal), viewerIsCustomer: false), 'بانتظار ردك');
    });

    test('M-1: an AGREED schedule stays agreed on a hired offer (it is final and true)', () {
      final ServiceApplication a = _offer(<Map<String, dynamic>>[
        _row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25'),
        _row(2, 'accepted', 'customer', start: '2026-12-05', end: '2026-12-25', more: <String, dynamic>{'shiftDays': 0}),
      ], status: 'approved');
      expect(scheduleStateLine(a, viewerIsCustomer: true), kScheduleAgreedLine);
    });

    test('L-2: where the viewer has no answers in front of them (the doors are shut) the line they would owe is NOT said; the proposer\'s own waiting line is', () {
      expect(scheduleStateLine(_offer(contractorsProposal), viewerIsCustomer: true, answerable: false), isNull);
      expect(scheduleStateLine(_offer(customersProposal), viewerIsCustomer: false, answerable: false), isNull);
      expect(scheduleStateLine(_offer(contractorsProposal), viewerIsCustomer: false, answerable: false), 'بانتظار رد العميل');
      expect(scheduleStateLine(_offer(customersProposal), viewerIsCustomer: true, answerable: false), 'بانتظار رد المقاول');
    });

    test('L-4: at NINE rows the side that must answer is told it is the last round; at eight, and the other side, are not', () {
      expect(scheduleStateLine(_offer(_talk(9)), viewerIsCustomer: false), 'هذه آخر جولة: اقبل الموعد أو ارفضه');
      expect(scheduleStateLine(_offer(_talk(9, lastBy: 'contractor')), viewerIsCustomer: true), kScheduleLastRoundLine);
      expect(scheduleStateLine(_offer(_talk(8, lastBy: 'contractor')), viewerIsCustomer: true), kScheduleWaitsOnYouLine);
      expect(scheduleStateLine(_offer(_talk(9)), viewerIsCustomer: true), 'بانتظار رد المقاول', reason: 'the proposer of the ninth row only waits');
      expect(scheduleStateLine(_offer(_talk(9), status: 'withdrawn'), viewerIsCustomer: false), kScheduleClosedUnansweredLine, reason: 'closed beats last round');
    });
  });

  group('the evidence that a send with no answer landed (review A, F2)', () {
    final ServiceApplication offer = _offer(<Map<String, dynamic>>[
      _row(1, 'refused', 'contractor'),
      _row(2, 'proposed', 'customer', start: '2026-12-02', end: '2026-12-20'),
    ]);
    bool evidence({int opened = 1, RoundBy by = RoundBy.customer, ScheduleKind kind = ScheduleKind.proposed, String? start = '2026-12-02', String? end = '2026-12-20'}) =>
        scheduleSentEvidence(offer, opened: opened, by: by, kind: kind, startsOn: start, endsOn: end);

    test('a row of MY side, of the kind sent, on the days sent, beyond the rows the sheet opened on', () {
      expect(evidence(), isTrue);
    });
    test('not a row the sheet opened on (the first is not new), not the other side\'s, not another kind, not other days', () {
      expect(evidence(opened: 2), isFalse, reason: 'the row was there when the sheet opened');
      expect(evidence(by: RoundBy.contractor), isFalse, reason: 'the other side\'s proposal is no proof of mine');
      expect(evidence(kind: ScheduleKind.refused), isFalse);
      expect(evidence(start: '2026-12-03'), isFalse);
      expect(evidence(end: '2026-12-21'), isFalse);
    });
    test('an answer carries no days to compare: side and kind are the evidence', () {
      final ServiceApplication answered = _offer(<Map<String, dynamic>>[_row(1, 'proposed', 'contractor', start: '2026-12-02', end: '2026-12-20'), _row(2, 'refused', 'customer')]);
      expect(scheduleSentEvidence(answered, opened: 1, by: RoundBy.customer, kind: ScheduleKind.refused), isTrue);
      expect(scheduleSentEvidence(answered, opened: 1, by: RoundBy.customer, kind: ScheduleKind.accepted), isFalse);
      expect(scheduleSentEvidence(answered, opened: 2, by: RoundBy.customer, kind: ScheduleKind.refused), isFalse);
    });
  });

  group('the words of the path\'s steps', () {
    test('a proposal names who and the days; an acceptance says what it replaced and what it moved; a refusal keeps its reason', () {
      final ScheduleRound prop = ScheduleRound.tryParse(_row(1, 'proposed', 'contractor', start: '2026-12-05', end: '2026-12-25'))!;
      expect(scheduleStepWords(prop, viewerIsCustomer: true, today: '2026-11-25').title, 'اقترح المقاول موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر');
      expect(scheduleStepWords(prop, viewerIsCustomer: false, today: '2026-11-25').title, 'اقترحتَ موعدًا جديدًا: من 5 ديسمبر إلى 25 ديسمبر');
      final ScheduleRound acc = ScheduleRound.tryParse(_row(2, 'accepted', 'customer', start: '2026-11-25', end: '2026-12-15', more: <String, dynamic>{
        'wasStartsOn': '2026-12-01', 'wasEndsOn': '2026-12-31', 'shiftDays': 5, 'at': '2026-11-25T09:00:00.000Z',
        'stageDates': <Map<String, dynamic>>[<String, dynamic>{'stageKey': 'k1', 'endsOn': '2026-12-15'}],
      }))!;
      final ({String title, String sub, String note}) w = scheduleStepWords(acc, viewerIsCustomer: false, today: '2026-11-25');
      expect(w.title, 'وافق العميل على موعدك الجديد');
      expect(w.sub.split('\n'), <String>[
        'من 25 نوفمبر إلى 15 ديسمبر · المدة 21 يومًا · انتقلت مواعيد المراحل',
        'كان من 1 ديسمبر إلى 31 ديسمبر',
        'كان البدء المقترح 20 نوفمبر، ونُقل إلى 25 نوفمبر لأن الموعد قُبل بعد بدايته',
      ]);
      expect(scheduleStepWords(acc, viewerIsCustomer: true, today: '2026-11-25').title, 'وافقتَ على الموعد الجديد');
      final ScheduleRound ref = ScheduleRound.tryParse(_row(3, 'refused', 'contractor', more: <String, dynamic>{'note': 'ضيق الوقت'}))!;
      expect(scheduleStepWords(ref, viewerIsCustomer: true, today: '2026-11-25').title, 'رفض المقاول موعدك الجديد');
      expect(scheduleStepWords(ref, viewerIsCustomer: false, today: '2026-11-25').title, 'رفضتَ الموعد الجديد');
      expect(scheduleStepWords(ref, viewerIsCustomer: true, today: '2026-11-25').note, 'ضيق الوقت');
    });
  });
}

String quoteDayPlusForTest(String day, int n) {
  final DateTime d = DateTime.utc(int.parse(day.substring(0, 4)), int.parse(day.substring(5, 7)), int.parse(day.substring(8, 10))).add(Duration(days: n));
  return '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}
