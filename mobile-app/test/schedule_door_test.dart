// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The schedule talk's door (offrw B2c, push 4b; 0514's `POST …/applications/:appId/schedule`): the body each move builds (keys, days, the
// message trimmed, the fit only where there is one, `seenRounds` the server's count), the cubit's one method over a store of its own, and
// the refusals it keeps for the sheets (a 409 names its reason; a 429 is a meter and is never remembered).
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/api/quotes_api.dart';
import 'package:real_state/data/api/schedule_moves.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

const List<StageDate> _fit = <StageDate>[StageDate('k1', '2026-12-10'), StageDate('k2', '2026-12-25')];

class _Moves implements ScheduleMoves {
  final List<ScheduleDraft> sent = <ScheduleDraft>[];
  ApiException? failWith;
  List<ScheduleRound> answer = const <ScheduleRound>[];
  @override
  Future<List<ScheduleRound>> moveSchedule(AskedService project, ServiceApplication quote, ScheduleDraft draft) async {
    if (failWith != null) throw failWith!;
    sent.add(draft);
    return answer;
  }
}

class _Cubit extends UsersCubit {
  _Cubit(_Moves moves, String phone) : super() {
    scheduleMoves = moves;
    currentUserModel = UserModel(
      name: 'م', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: phone,
      stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
}

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';

AskedService _project({String customer = '+966552160052'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p1', 'customerPhone': customer, 'status': 'open', 'serviceDetails': 'مشروع', 'date': '2026-11-01 10:00:00.000',
    });

ServiceApplication _offer({String status = 'pending'}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': _me, 'status': status, 'price': 40000, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
    });

void main() {
  group('the body each move builds (held to the route\'s schema by offrw-plan/b2c/check_bodies.mjs)', () {
    test('a CONTRACTOR\'s proposal: both days, every milestone\'s end, the message trimmed, seenRounds', () {
      expect(
        scheduleDraftToApi(const ScheduleDraft(
            kind: ScheduleKind.proposed, startsOn: '2026-12-05', endsOn: '2026-12-25', stageDates: _fit, note: '  نبدأ بعد الإجازة  ', seenRounds: 2)),
        <String, dynamic>{
          'kind': 'proposed', 'startsOn': '2026-12-05', 'endsOn': '2026-12-25',
          'stageDates': <Map<String, dynamic>>[
            <String, dynamic>{'stageKey': 'k1', 'endsOn': '2026-12-10'},
            <String, dynamic>{'stageKey': 'k2', 'endsOn': '2026-12-25'},
          ],
          'note': 'نبدأ بعد الإجازة', 'seenRounds': 2,
        },
      );
    });

    test('a CUSTOMER\'s proposal carries no milestone list (an offer with none sends an empty list as none)', () {
      final Map<String, dynamic> body = scheduleDraftToApi(const ScheduleDraft(
          kind: ScheduleKind.proposed, startsOn: '2026-12-05', endsOn: '2026-12-25', stageDates: <StageDate>[], note: 'أبكر', seenRounds: 0));
      expect(body.keys.toSet(), <String>{'kind', 'startsOn', 'endsOn', 'note', 'seenRounds'});
    });

    test('«رفض» sends the kind, its optional note and seenRounds, never a day or a list; no note, no key', () {
      expect(scheduleDraftToApi(const ScheduleDraft(kind: ScheduleKind.refused, startsOn: '2026-12-05', endsOn: '2026-12-25', stageDates: _fit, note: 'بعيد', seenRounds: 3)),
          <String, dynamic>{'kind': 'refused', 'note': 'بعيد', 'seenRounds': 3});
      expect(scheduleDraftToApi(const ScheduleDraft(kind: ScheduleKind.refused, seenRounds: 3)), <String, dynamic>{'kind': 'refused', 'seenRounds': 3});
    });

    test('«قبول»: the customer\'s carries no days and no list; the contractor\'s carries the fit and no days', () {
      expect(scheduleDraftToApi(const ScheduleDraft(kind: ScheduleKind.accepted, startsOn: '2026-12-05', endsOn: '2026-12-25', seenRounds: 1)),
          <String, dynamic>{'kind': 'accepted', 'seenRounds': 1});
      final Map<String, dynamic> fitted = scheduleDraftToApi(const ScheduleDraft(kind: ScheduleKind.accepted, stageDates: _fit, note: 'تمام', seenRounds: 1));
      expect(fitted.keys.toSet(), <String>{'kind', 'stageDates', 'note', 'seenRounds'});
    });

    test('seenRounds is never above the ten the schema takes', () {
      expect(scheduleDraftToApi(const ScheduleDraft(kind: ScheduleKind.refused, seenRounds: 14))['seenRounds'], 10);
    });
  });

  group('the cubit\'s one door', () {
    test('a move goes to the store with the draft as it is, and the offer\'s rows become what the door answered', () async {
      final _Moves moves = _Moves()
        ..answer = <ScheduleRound>[
          const ScheduleRound(ordinal: 1, kind: ScheduleKind.proposed, by: RoundBy.contractor, at: '2026-11-25T09:00:00.000Z', startsOn: '2026-12-05', endsOn: '2026-12-25', note: 'ن'),
        ];
      final ServiceApplication offer = _offer();
      final List<ScheduleRound>? rows = await _Cubit(moves, _me).fileScheduleMove(
          askedService: _project(customer: '+966552160053'),
          application: offer,
          draft: const ScheduleDraft(kind: ScheduleKind.proposed, startsOn: '2026-12-05', endsOn: '2026-12-25', note: 'ن', seenRounds: 0));
      expect(rows, hasLength(1));
      expect(moves.sent.single.seenRounds, 0);
      expect(offer.schedule.map((ScheduleRound r) => r.ordinal), <int>[1]);
    });

    test('a closed offer, a stranger and nobody signed in send nothing', () async {
      final _Moves moves = _Moves();
      const ScheduleDraft draft = ScheduleDraft(kind: ScheduleKind.refused, seenRounds: 1);
      expect(await _Cubit(moves, _me).fileScheduleMove(askedService: _project(customer: '+966552160053'), application: _offer(status: 'rejected'), draft: draft), isNull);
      expect(await _Cubit(moves, '+966552160054').fileScheduleMove(askedService: _project(customer: '+966552160053'), application: _offer(), draft: draft), isNull);
      expect(moves.sent, isEmpty);
    });

    test('a 409 keeps its sentence and its reason; a 429 is a meter; no answer is status 0 (the page reads before it speaks)', () async {
      final _Moves moves = _Moves();
      final _Cubit cubit = _Cubit(moves, _me);
      const ScheduleDraft draft = ScheduleDraft(kind: ScheduleKind.refused, seenRounds: 1);
      moves.failWith = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'schedule_moved'});
      expect(await cubit.fileScheduleMove(askedService: _project(customer: '+966552160053'), application: _offer(), draft: draft), isNull);
      final QuoteFailure moved = cubit.lastQuoteFailureDetail!;
      expect((moved.status, moved.reason, moved.readsAgain, moved.isMeter), (409, 'schedule_moved', true, false));
      expect(moved.sentence, 'تغيّر التفاوض على الموعد قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى');
      moves.failWith = const ApiException(429, 'schedule_limit');
      await cubit.fileScheduleMove(askedService: _project(customer: '+966552160053'), application: _offer(), draft: draft);
      final QuoteFailure limit = cubit.lastQuoteFailureDetail!;
      expect((limit.isMeter, limit.readsAgain, limit.explainedByTheOffer), (true, false, false), reason: 'a meter: no read, never remembered');
      expect(limit.sentence, 'اقترحت مواعيد كثيرة. حاول مرة أخرى بعد قليل');
      moves.failWith = const ApiException(0, 'network');
      await cubit.fileScheduleMove(askedService: _project(customer: '+966552160053'), application: _offer(), draft: draft);
      expect(cubit.lastQuoteFailureDetail!.mayHaveLanded, isTrue);
    });
  });

  group('the stuck-send fingerprint is one per talk (review A, F4.3)', () {
    ServiceApplication withRow(ServiceApplication a) => ServiceApplication.fromJson(<String, dynamic>{
          ...a.toJson(),
          'schedule': <Map<String, dynamic>>[
            <String, dynamic>{'ordinal': 1, 'kind': 'refused', 'by': 'customer', 'at': '2026-11-25T09:00:00.000Z'},
          ],
        });
    ServiceApplication withRound(ServiceApplication a) => ServiceApplication.fromJson(<String, dynamic>{
          ...a.toJson(),
          'negotiation': 'countered',
          'rounds': <Map<String, dynamic>>[
            <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 36000, 'note': 'x', 'at': '2026-11-25T09:00:00.000Z'},
          ],
        });

    test('a new schedule row is another state for the SCHEDULE\'s memory and none for the price talk\'s', () {
      final ServiceApplication a = _offer();
      final ServiceApplication b = withRow(a);
      expect(scheduleStateFingerprint(a) == scheduleStateFingerprint(b), isFalse, reason: 'a refused «موعد جديد» may be tried again over the new talk');
      expect(scheduleStateFingerprint(a), scheduleStateFingerprint(_offer()));
      expect(offerStateFingerprint(a), offerStateFingerprint(b), reason: 'a price refusal is not offered again because a schedule row landed');
    });

    test('a new price round is another state for the PRICE talk\'s memory and none for the schedule\'s', () {
      final ServiceApplication a = _offer();
      final ServiceApplication b = withRound(a);
      expect(offerStateFingerprint(a) == offerStateFingerprint(b), isFalse);
      expect(scheduleStateFingerprint(a), scheduleStateFingerprint(b), reason: 'a schedule refusal is not offered again because a price round landed');
    });

    test('through the memory: a price refusal stays stuck over a schedule row, a schedule refusal over a price round', () {
      final OfferRefusalMemory memory = OfferRefusalMemory();
      final ServiceApplication a = _offer();
      memory.remember('accept', a.quoteKey, body: 'x', state: offerStateFingerprint(a));
      memory.remember('scheduleAccept', a.quoteKey, body: 'x', state: scheduleStateFingerprint(a));
      expect(memory.isStuck('accept', a.quoteKey, body: 'x', state: offerStateFingerprint(withRow(a))), isTrue);
      expect(memory.isStuck('scheduleAccept', a.quoteKey, body: 'x', state: scheduleStateFingerprint(withRound(a))), isTrue);
      expect(memory.isStuck('scheduleAccept', a.quoteKey, body: 'x', state: scheduleStateFingerprint(withRow(a))), isFalse);
      expect(memory.isStuck('accept', a.quoteKey, body: 'x', state: offerStateFingerprint(withRound(a))), isFalse);
    });

    test('the schedule\'s state moves with what its refusals depend on: the price, the dates, the life of the offer', () {
      final ServiceApplication a = _offer();
      ServiceApplication with_(Map<String, dynamic> change) => ServiceApplication.fromJson(<String, dynamic>{...a.toJson(), ...change});
      final String base = scheduleStateFingerprint(a);
      expect(scheduleStateFingerprint(with_(<String, dynamic>{'price': 41000})), isNot(base));
      expect(scheduleStateFingerprint(with_(<String, dynamic>{'startsOn': '2026-12-02'})), isNot(base));
      expect(scheduleStateFingerprint(with_(<String, dynamic>{'endsOn': '2026-12-30'})), isNot(base));
      expect(scheduleStateFingerprint(with_(<String, dynamic>{'status': 'withdrawn'})), isNot(base));
    });
  });
}
