// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The payment schedule over the API (E-1): E1 read by the project's address, E2 drafted by each
// milestone's KEY, E3 accepted at the VERSION shown, E4 a milestone moved by its OWN id — each
// signed, each refusal in the plan's own words (a `too_many_stages` here is the plan's thirty, not
// an offer's twelve), and E2's caps said before anything is sent. The cubit sends no notice, records
// no job and predicts no completion — the doors tell the other party, the database completes the
// project, and the schedule is read back after a move to say whether it did (finder, E-1 M1).
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/plan_store.dart';
import 'package:real_state/data/api/plans_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_cubit.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_states.dart';
import 'package:real_state/data/api/project_reviews.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee81';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc81';
const String _st1 = '01a0c1d2-0000-7000-8000-00000000aa81', _st2 = '01a0c1d2-0000-7000-8000-00000000aa82';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _date = '2026-09-01 10:00:00.000';

/// E1's schedule: two milestones, the second with a date; [role] is the caller's side as E1 names it.
Map<String, dynamic> _wirePlan({bool accepted = false, bool completed = false, String version = '7', String role = 'customer', List<String> statuses = const <String>['pending', 'pending']}) =>
    <String, dynamic>{
      'requestId': _p1, 'contractorId': _c1, 'contractorName': 'مقاول', 'structureVersion': version,
      'acceptedAt': accepted ? '2026-09-02T10:00:00.000Z' : null, 'acceptedTotal': accepted ? 300000 : null,
      'totalAmount': 300000, 'paidAmount': 0, 'completedAt': completed ? '2026-09-20T10:00:00.000Z' : null,
      'createdAt': '2026-09-01T10:00:00.000Z', 'updatedAt': '2026-09-01T10:00:00.000Z', 'myRole': role,
      'stages': <dynamic>[
        <String, dynamic>{'id': _st1, 'key': 's1', 'ordinal': 1, 'title': 'الأساسات', 'amount': 100000, 'status': statuses[0],
          'note': '', 'dueAt': null, 'updatedAt': '2026-09-01T10:00:00.000Z', 'photos': <String>[]},
        <String, dynamic>{'id': _st2, 'key': 's2', 'ordinal': 2, 'title': 'العظم', 'amount': 200000, 'status': statuses[1],
          'note': 'تم الصب', 'dueAt': '2027-03-01', 'updatedAt': '2026-09-01T10:00:00.000Z', 'photos': <String>[]},
      ],
    };

class _Server {
  _Server({this.answer});
  final http.Response Function(http.Request req)? answer;
  final List<http.Request> requests = <http.Request>[];
  ApiPlanStore store() => ApiPlanStore(
      ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31),
            refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
        client: MockClient((http.Request req) async {
          requests.add(req);
          return answer?.call(req) ?? http.Response(jsonEncode(_wirePlan()), 200, headers: _json);
        }),
      ),
      requestId: _p1);
}

http.Response _refusal(int status, String code, {String? reason}) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status, headers: _json);

Future<String> _sentence(Future<Object?> call) async {
  try {
    await call;
  } on StateError catch (e) {
    return e.message;
  }
  return 'no refusal';
}

/// The schedule as the cubit holds it: its milestones' keys and ids, statuses, and the rest.
String _shape(ProjectPlan p) =>
    '${p.apiRequestId} v${p.structureVersion} ${p.myRole} ${p.contractorId} phone="${p.contractorPhone}" accepted=${p.acceptedByContractor} '
    'recorded=${p.jobRecorded} | ${p.stages.map((ProjectStage s) => '${s.id}/${s.apiId}/${s.status.name}/${s.amount}/${s.dueAt}/${s.note}').join(' ')}';

void main() {
  group('E1 — the schedule, read by the project\'s address', () {
    test('SIGNED; each milestone keeps its KEY as its id and its own id beside it; no phone; an acceptance and a completion on record read as the model\'s flags', () async {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(_wirePlan(accepted: true, completed: true, statuses: <String>['paid', 'paid'])), 200, headers: _json));
      final ProjectPlan plan = (await s.store().fetch())!;
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['GET', '/api/v1/requests/$_p1/plan', 'Bearer acc']);
      expect(_shape(plan), '$_p1 v7 customer $_c1 phone="" accepted=true recorded=true | s1/$_st1/paid/100000// s2/$_st2/paid/200000/2027-03-01/تم الصب');
      expect(<bool>[plan.allPaid, plan.isComplete], <bool>[true, true]);
    });

    test('ALL PAID IS NOT COMPLETE on the API: the server\'s `completedAt` decides, and a schedule every milestone of which is paid can still be open (0306\'s agreed-or-floor clause) (API)', () async {
      final ProjectPlan open = planFromApi(_wirePlan(statuses: <String>['paid', 'paid']));
      expect(<bool>[open.allPaid, open.isComplete, open.jobRecorded], <bool>[true, false, false]);
      expect(open.shouldRequestRatingFrom(asCustomer: true), isFalse, reason: 'no stars on a job the database holds open');
    });

    test('G6: E1\'s afterHandover says which milestones came after the handover; only a true is one, and E2\'s body never sends it', () {
      final Map<String, dynamic> wire = _wirePlan();
      final List<dynamic> stages = wire['stages'] as List<dynamic>;
      (stages[0] as Map<String, dynamic>)['afterHandover'] = false;
      (stages[1] as Map<String, dynamic>)['afterHandover'] = true;
      final ProjectPlan plan = planFromApi(wire);
      expect(<bool>[for (final ProjectStage s in plan.stages) s.afterHandover], <bool>[false, true]);
      expect(plan.stages[1].copyWith(title: 'x').afterHandover, isTrue, reason: 'an edit keeps the phase');
      (stages[1] as Map<String, dynamic>)['afterHandover'] = 'true';
      expect(planFromApi(wire).stages[1].afterHandover, isFalse, reason: 'CONTROL: a string is not a true');
      expect(stagesToApi(plan.stages).every((Map<String, dynamic> m) => !m.containsKey('afterHandover')), isTrue);
    });

    test('EVERY PHOTOGRAPH E1 names is kept — five here, past the three the app itself attaches — private and legacy alike', () {
      final Map<String, dynamic> wire = _wirePlan();
      final List<String> five = <String>[
        for (int n = 1; n <= 4; n++) '/api/v1/requests/$_p1/plan/stages/$_st1/photos/$n',
        'https://files.mokawlon.test/public/images/t2_a.webp',
      ];
      ((wire['stages'] as List<dynamic>).first as Map<String, dynamic>)['photos'] = five;
      expect(planFromApi(wire).stages.first.photos, five);
      expect(ProjectStage.maxStagePhotos, 3, reason: 'CONTROL: the constructor would have cut this to three');
    });

    test('NONE DRAFTED — the one 404 a party gets — is no schedule; any other refusal is its sentence', () async {
      expect(await _Server(answer: (_) => _refusal(404, 'not_found')).store().fetch(), isNull);
      expect(await _sentence(_Server(answer: (_) => _refusal(400, 'validation_failed')).store().fetch()), 'أحد الحقول غير صحيح');
      expect(apiMessage(const ApiException(400, 'validation_failed')), isNot(kApiGenericMessage), reason: 'CONTROL: the sentence is the code\'s own');
    });
  });

  group('E2 — the customer\'s draft', () {
    test('by each milestone\'s KEY, its trimmed title, its amount and its day; the answer is the SERVER\'s schedule, with the ids a move needs', () async {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(_wirePlan(version: '8')), 200, headers: _json));
      final ProjectPlan draft = ProjectPlan(contractorPhone: '', contractorName: 'مقاول', stages: <ProjectStage>[
        ProjectStage(id: 's1', title: ' الأساسات ', amount: 100000),
        ProjectStage(id: 's2', title: 'العظم', amount: 200000, dueAt: '2027-03-01 00:00:00.000'),
      ]);
      final ProjectPlan saved = await s.store().save(draft, resetAcceptance: true);
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['PUT', '/api/v1/requests/$_p1/plan', 'Bearer acc']);
      expect(jsonDecode(req.body), <String, dynamic>{'stages': <dynamic>[
        <String, dynamic>{'id': 's1', 'title': 'الأساسات', 'amount': 100000},
        <String, dynamic>{'id': 's2', 'title': 'العظم', 'amount': 200000, 'dueAt': '2027-03-01'},
      ]});
      expect(<String>[saved.structureVersion, saved.stages.map((ProjectStage x) => x.apiId).join(',')], <String>['8', '$_st1,$_st2']);
    });

    test('REFUSED in the plan\'s words — a started milestone kept, frozen; no hire; finished — and IF the door\'s own 422 ever reaches the app (E2\'s validator answers thirty-one with a 400 today) it is the plan\'s thirty, not an offer\'s twelve', () async {
      Future<String> saying(http.Response r) => _sentence(_Server(answer: (_) => r).store()
          .save(ProjectPlan(contractorPhone: '', contractorName: 'م', stages: <ProjectStage>[ProjectStage(id: 's1', title: 't', amount: 1)]), resetAcceptance: false));
      expect(await saying(_refusal(409, 'conflict', reason: 'stage_started_kept')), 'لا يمكن حذف مرحلة بدأ تنفيذها');
      expect(await saying(_refusal(409, 'conflict', reason: 'stage_started_frozen')), 'لا يمكن تغيير مبلغ أو اسم أو موعد مرحلة بدأ تنفيذها');
      expect(await saying(_refusal(409, 'conflict', reason: 'no_hire')), 'خطة المراحل متاحة لمشروع قيد التنفيذ مع مقاول');
      expect(await saying(_refusal(409, 'conflict', reason: 'finished')), 'اكتملت خطة هذا المشروع ولم يعد تعديلها ممكنًا');
      // G6 (owner, 7 Nov: "Additions as own phase"; server 85d459e6): a completed project's handed-over milestones came back changed.
      expect(await saying(_refusal(409, 'conflict', reason: 'handover_kept')), 'لا يمكن تغيير مراحل ما قبل التسليم، تُضاف الأعمال الإضافية بعدها');
      final String thirty = await saying(_refusal(422, 'too_many_stages', reason: 'max 30'));
      expect(thirty, 'يمكن تقسيم الخطة إلى 30 مرحلة كحد أقصى');
      expect(thirty, isNot(kApiMessages['too_many_stages']), reason: 'the offer\'s sentence names twelve');
      expect(await saying(_refusal(403, 'forbidden', reason: 'not_the_customer')), 'لا تملك صلاحية هذا الإجراء');
    });
  });

  group('E2\'s caps, said before anything is sent (finder, E-1 L3)', () {
    List<ProjectStage> stages(int n, {num amount = 1000}) =>
        <ProjectStage>[for (int i = 1; i <= n; i++) ProjectStage(id: 's$i', title: 'مرحلة $i', amount: amount)];

    test('THIRTY-ONE milestones, or one over 100,000,000, are refused in the plan\'s words and NOTHING is sent — E2\'s validator would answer the generic «أحد الحقول غير صحيح»', () async {
      final _Server s = _Server();
      ProjectPlan draft(List<ProjectStage> st) => ProjectPlan(contractorPhone: '', contractorName: 'م', stages: st);
      expect(await _sentence(s.store().save(draft(stages(31)), resetAcceptance: false)), kPlanTooManyStages);
      expect(await _sentence(s.store().save(draft(stages(2, amount: 100000001)), resetAcceptance: false)), kPlanStageAmountTooLarge);
      expect(s.requests, isEmpty);
      await s.store().save(draft(stages(30, amount: 100000000)), resetAcceptance: false);
      expect(s.requests.single.method, 'PUT', reason: 'CONTROL: thirty milestones at exactly 100,000,000 go');
      expect(kPlanTooManyStages, isNot(kApiMessages['too_many_stages']), reason: 'the offer\'s sentence names twelve');
    });
  });

  group('E3 and E4 — acceptance at a version, a move by a milestone\'s own id', () {
    test('E3 names the version the contractor was SHOWN; a redraft in between is its own sentence', () async {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'acceptedAt': '2026-09-03T10:00:00.000Z'}), 200, headers: _json));
      final ProjectPlan shown = planFromApi(_wirePlan(version: '12'));
      expect(await s.store().accept(shown), '2026-09-03T10:00:00.000Z');
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, jsonDecode(req.body)], <Object?>['POST', '/api/v1/requests/$_p1/plan/accept', <String, dynamic>{'structureVersion': '12'}]);
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'changed')).store().accept(shown)), 'تغيّرت الخطة منذ فتحتها، راجعها ثم وافق عليها');
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'empty')).store().accept(shown)), 'لا توجد مراحل في الخطة للموافقة عليها');
    });

    test('E4 is addressed to the milestone\'s OWN id, with the move and the note; a milestone with no id sends nothing', () async {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'status': 'submitted'}), 200, headers: _json));
      final ProjectStage second = planFromApi(_wirePlan()).stages[1];
      await s.store().move(second, StageStatus.submitted, note: '  أنجزت الصب  ');
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, jsonDecode(req.body)],
          <Object?>['POST', '/api/v1/requests/$_p1/plan/stages/$_st2/move', <String, dynamic>{'next': 'submitted', 'note': 'أنجزت الصب'}]);
      await s.store().move(second, StageStatus.inProgress);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'next': 'inProgress', 'note': ''},
          reason: 'a move with no note CLEARS the one before, as Firestore\'s store does — E4 keeps it only when sent none (finder, E-1 L2)');

      final _Server none = _Server();
      expect(await _sentence(none.store().move(ProjectStage(id: 's9', title: 't', amount: 1), StageStatus.inProgress)), 'لم تعد هذه المرحلة موجودة');
      expect(none.requests, isEmpty);
    });

    test('E5 THEN E4: a submission\'s photographs go first, by their UPLOAD IDS to the milestone\'s own id, and the move after — a photograph with no upload behind it sends nothing', () async {
      final _Server s = _Server(answer: (http.Request req) => http.Response(
          jsonEncode(req.url.path.endsWith('/photos') ? <String, dynamic>{'photos': 2} : <String, dynamic>{'status': 'submitted'}), 200, headers: _json));
      final ProjectStage second = planFromApi(_wirePlan()).stages[1];
      await s.store().move(second, StageStatus.submitted, note: 'تم', photos: const <PickedPhoto>[
        PickedPhoto(url: '', uploadId: 'u-1', preview: '/p/1.jpg'),
        PickedPhoto(url: '', uploadId: 'u-2', preview: '/p/2.jpg'),
      ]);
      expect(s.requests.map((http.Request r) => '${r.method} ${r.url.path} ${r.body}').toList(), <String>[
        'PUT /api/v1/requests/$_p1/plan/stages/$_st2/photos {"uploadIds":["u-1","u-2"]}',
        'POST /api/v1/requests/$_p1/plan/stages/$_st2/move {"next":"submitted","note":"تم"}',
      ]);
      expect(s.requests.first.headers['authorization'], 'Bearer acc');

      final _Server none = _Server();
      expect(await _sentence(none.store().move(second, StageStatus.submitted, photos: const <PickedPhoto>[
        PickedPhoto(url: '', uploadId: 'u-1'), PickedPhoto(url: 'https://x/old.webp'),
      ])), 'تعذر إرفاق إحدى الصور، أعد رفعها');
      expect(none.requests, isEmpty);
    });

    test('E5 REFUSED in the plan\'s words, and the move is not made', () async {
      final ProjectStage first = planFromApi(_wirePlan()).stages.first;
      const List<PickedPhoto> one = <PickedPhoto>[PickedPhoto(url: '', uploadId: 'u-1')];
      for (final MapEntry<String, String> e in <String, String>{
        'unknown_photo': 'تعذر إرفاق إحدى الصور، أعد رفعها',
        'duplicate_photo': 'أُرفقت الصورة نفسها مرتين',
        'too_many_photos': 'يمكن إرفاق ست صور بالمرحلة كحد أقصى',
        // A milestone approved or paid keeps the photographs it was accepted on (0314).
        'evidence_frozen': 'لا يمكن تغيير صور مرحلة بعد اعتمادها',
      }.entries) {
        final _Server s = _Server(answer: (_) => _refusal(409, 'conflict', reason: e.key));
        expect(await _sentence(s.store().move(first, StageStatus.submitted, photos: one)), e.value);
        expect(s.requests.map((http.Request r) => r.url.path.split('/').last).toList(), <String>['photos'], reason: 'no move after a refused attachment');
      }
    });

    test('E4 REFUSED in the plan\'s words: a move the role may not make; a schedule not yet accepted', () async {
      final ProjectStage first = planFromApi(_wirePlan()).stages.first;
      expect(await _sentence(_Server(answer: (_) => _refusal(403, 'move_not_allowed', reason: 'paid')).store().move(first, StageStatus.paid)),
          'لا يمكنك نقل هذه المرحلة إلى هذه الحالة');
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'unaccepted')).store().move(first, StageStatus.inProgress)),
          'لم يوافق المقاول على الخطة بعد');
    });

    test('E6: E1\'s acceptedTotal is read, and a schedule the contractor ever agreed to is not closable, though a redraft cleared its acceptedAt (found on the phones, 8 Nov); never agreed, with every milestone pending, it is', () {
      final Map<String, dynamic> redrafted = _wirePlan(statuses: const <String>['pending', 'pending'])
        ..['acceptedAt'] = null
        ..['acceptedTotal'] = 300000;
      final ProjectPlan agreed = planFromApi(redrafted);
      expect(<Object?>[agreed.acceptedByContractor, agreed.acceptedTotal, agreed.closable], <Object?>[false, 300000, false]);
      final ProjectPlan never = planFromApi(_wirePlan(statuses: const <String>['pending', 'pending']));
      expect(<Object?>[never.acceptedTotal, never.closable], <Object?>[null, true]);
    });

    test('E6 «حذف الخطة» is a signed DELETE at the project\'s own address; its two refusals are the plan\'s words; anyone but the customer is the forbidden line; a schedule already gone is no refusal', () async {
      final _Server server = _Server(answer: (_) => http.Response('', 204));
      await server.store().close();
      final http.Request req = server.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['DELETE', '/api/v1/requests/$_p1/plan', 'Bearer acc']);
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'accepted')).store().close()),
          'وافق المقاول على الخطة، فلا تُحذف إلا بموافقته', reason: 'E7: an agreed schedule is deleted only with the contractor\'s agreement');
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'stage_started')).store().close()),
          'بدأ تنفيذ مرحلة من الخطة، فلم يعد حذفها ممكنًا');
      expect(await _sentence(_Server(answer: (_) => _refusal(403, 'forbidden', reason: 'not_the_customer')).store().close()),
          'لا تملك صلاحية هذا الإجراء');
      expect(await _sentence(_Server(answer: (_) => _refusal(404, 'not_found')).store().close()), 'no refusal');
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'finished')).store().close()),
          'اكتملت خطة هذا المشروع ولم يعد تعديلها ممكنًا', reason: 'CONTROL: any other refusal is still said');
    });

    test('E7: E1\'s closeAskedAt is read; an agreed schedule with every milestone pending may be ASKED to close while no ask stands, never closed directly; an ask standing is closeAsked; a started milestone allows neither', () {
      final ProjectPlan agreed = planFromApi(_wirePlan(accepted: true));
      expect(<Object?>[agreed.closeAskedAt, agreed.closable, agreed.closeAskable, agreed.closeAsked], <Object?>[null, false, true, false]);
      final ProjectPlan redrafted = planFromApi(_wirePlan()..['acceptedTotal'] = 300000);
      expect(<bool>[redrafted.closable, redrafted.closeAskable], <bool>[false, true], reason: 'agreed once, then redrafted: still the contractor\'s say');
      final ProjectPlan asked = planFromApi(_wirePlan(accepted: true)..['closeAskedAt'] = '2026-11-08T10:00:00.000Z');
      expect(<Object?>[asked.closeAskedAt, asked.closeAskable, asked.closeAsked], <Object?>['2026-11-08T10:00:00.000Z', false, true]);
      final ProjectPlan started = planFromApi(_wirePlan(accepted: true, statuses: const <String>['inProgress', 'pending']));
      expect(<bool>[started.closable, started.closeAskable], <bool>[false, false]);
      final ProjectPlan never = planFromApi(_wirePlan());
      expect(<bool>[never.closable, never.closeAskable], <bool>[true, false], reason: 'CONTROL: never agreed is E6\'s direct delete');
    });

    test('E7: the ask is a signed POST to …/plan/closing, its withdrawal a signed DELETE there, the contractor\'s answer a signed POST to …/closing/answer with {agree}; each refusal is the plan\'s words; a withdrawal from a schedule already gone is no refusal', () async {
      final _Server ask = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'closeAskedAt': '2026-11-08T10:00:00.000Z'}), 200, headers: _json));
      await ask.store().askToClose();
      final _Server withdraw = _Server(answer: (_) => http.Response('', 204));
      await withdraw.store().withdrawCloseAsk();
      final _Server agree = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'closed': true}), 200, headers: _json));
      await agree.store().answerCloseAsk(agree: true);
      final _Server refuse = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'closed': false}), 200, headers: _json));
      await refuse.store().answerCloseAsk(agree: false);
      String sent(_Server s) {
        final http.Request r = s.requests.single;
        return '${r.method} ${r.url.path} ${r.headers['authorization']} ${r.body}';
      }

      expect(<String>[sent(ask), sent(withdraw), sent(agree), sent(refuse)], <String>[
        'POST /api/v1/requests/$_p1/plan/closing Bearer acc {}',
        'DELETE /api/v1/requests/$_p1/plan/closing Bearer acc ',
        'POST /api/v1/requests/$_p1/plan/closing/answer Bearer acc {"agree":true}',
        'POST /api/v1/requests/$_p1/plan/closing/answer Bearer acc {"agree":false}',
      ]);

      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'never_accepted')).store().askToClose()),
          'لم يوافق المقاول على الخطة بعد، فيمكنك حذفها مباشرة');
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'stage_started')).store().askToClose()),
          'بدأ تنفيذ مرحلة من الخطة، فلم يعد حذفها ممكنًا');
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'not_asked')).store().answerCloseAsk(agree: true)),
          'لم يعد هناك طلب لحذف الخطة');
      expect(await _sentence(_Server(answer: (_) => _refusal(403, 'forbidden', reason: 'not_the_contractor')).store().answerCloseAsk(agree: false)),
          'لا تملك صلاحية هذا الإجراء');
      expect(await _sentence(_Server(answer: (_) => _refusal(404, 'not_found')).store().withdrawCloseAsk()), 'no refusal',
          reason: 'the contractor agreed meanwhile: what the customer is shown next is the read-back');
      expect(await _sentence(_Server(answer: (_) => _refusal(404, 'not_found')).store().askToClose()), isNot('no refusal'),
          reason: 'an ask on a schedule gone is said, never taken for done');
      expect(await _sentence(_Server(answer: (_) => _refusal(409, 'conflict', reason: 'close_asked')).store().move(
              ProjectStage(id: 's1', apiId: _st1, title: 'الأساسات', amount: 1), StageStatus.inProgress)),
          'طلب العميل حذف الخطة، فوافق على الحذف أو ارفضه أولًا', reason: 'E4 while an ask stands');
    });

    test('THE CAPS\' SENTENCES say the constants: thirty from `maxStages` itself; «مئة مليون» in words, so `maxAmount` is held to it here', () {
      expect(kPlanTooManyStages, contains('${ProjectPlan.maxStages}'));
      expect(ProjectStage.maxAmount, 100000000, reason: 'kPlanStageAmountTooLarge says «مئة مليون»: change both or neither');
    });

    test('E2 CAPS A MILESTONE\'S AMOUNT, and the store says so: the editor checks `maxAmount` (finder, E-1 NEW-2)', () {
      expect(_Server().store().maxStageAmount, ProjectStage.maxAmount);
    });
  });

  group('F4 from the schedule, and whose say is on record', () {
    test('the other party is RATED THROUGH THE PROJECT — signed, the stars and the text and each criterion by the API\'s name, and nobody named; "already" is the exception the cubit knows', () async {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'id': 'v-1'}), 200, headers: _json));
      await s.store().rate(RateModel(rateAdderPhone: _contractor, date: 'x', rate: 4.5, body: '  متعاون  ',
          criteria: <ReviewCriterion, double>{ReviewCriterion.punctuality: 5}));
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization'], jsonDecode(req.body)], <Object?>[
        'POST', '/api/v1/requests/$_p1/reviews', 'Bearer acc',
        <String, dynamic>{'rate': 4.5, 'body': 'متعاون', 'criteria': <String, dynamic>{'punctuality': 5.0}},
      ]);
      await expectLater(_Server(answer: (_) => _refusal(409, 'already_reviewed')).store().rate(RateModel(rateAdderPhone: '', date: 'x', rate: 5)),
          throwsA(isA<AlreadyReviewedException>()));
      // A refusal by name says the same again: it is the page's to say once the box closes (F6), never a retry.
      await expectLater(_Server(answer: (_) => _refusal(403, 'not_hired')).store().rate(RateModel(rateAdderPhone: '', date: 'x', rate: 5)),
          throwsA(isA<RatingRefusedException>().having((RatingRefusedException e) => e.say, 'say', apiMessage(const ApiException(403, 'not_hired')))));
    });

    test('A REFUSAL BY NAME closes the box (F6): a 403, a 409 other than «already reviewed», any 4xx; no network, the server\'s fault and a meter are worth another try', () async {
      Future<Object?> sent(http.Response r) async {
        try {
          await _Server(answer: (_) => r).store().rate(RateModel(rateAdderPhone: '', date: 'x', rate: 5));
        } catch (e) {
          return e;
        }
        return null;
      }

      expect(await sent(_refusal(403, 'forbidden')), isA<RatingRefusedException>().having((RatingRefusedException e) => e.say, 'say', 'لا تملك صلاحية هذا الإجراء'));
      expect(await sent(_refusal(409, 'conflict', reason: 'finished')), isA<RatingRefusedException>());
      expect(await sent(_refusal(404, 'not_found')), isA<RatingRefusedException>());
      expect(await sent(_refusal(400, 'validation_failed')), isA<RatingRefusedException>());
      // CONTROL: the failures that are not the server's answer, or that it may answer differently next time, stay a StateError with
      // the plan's sentence (the box keeps everything and says it).
      expect(await sent(_refusal(500, 'internal')), isA<StateError>());
      expect(await sent(_refusal(503, 'unavailable')), isA<StateError>());
      expect(await sent(_refusal(429, 'rate_limited')), isA<StateError>());
      expect(await sent(_refusal(409, 'already_reviewed')), isA<AlreadyReviewedException>());
    });

    test('E1\'s canReview is the caller\'s OWN say: once they cannot review, theirs is on record; the other side\'s is not the caller\'s to know', () {
      Map<String, dynamic> wire(String role, bool canReview) => _wirePlan(role: role)..['canReview'] = canReview;
      String flags(ProjectPlan p) => 'customer=${p.ratedByCustomer} contractor=${p.ratedByContractor}';
      expect(<String>[flags(planFromApi(wire('customer', false))), flags(planFromApi(wire('contractor', false))), flags(planFromApi(wire('customer', true)))],
          <String>['customer=true contractor=false', 'customer=false contractor=true', 'customer=false contractor=false']);
    });
  });

  group('the cubit asks the store what it does itself', () {
    ProjectPlanCubit cubit(PlanStore store, {String viewer = _customer}) {
      return ProjectPlanCubit(
        customerPhone: _customer, serviceDate: _date, contractorPhone: _contractor, contractorName: 'مقاول', viewerPhone: viewer,
        store: store,
      );
    }

    test('OVER THE API: a saved draft is the SERVER\'s schedule on screen', () async {
      final _Server s = _Server(answer: (http.Request req) =>
          http.Response(jsonEncode(req.method == 'PUT' ? _wirePlan(version: '9') : _wirePlan()), 200, headers: _json));
      final ProjectPlanCubit c = cubit(s.store());
      await c.load();
      expect(await c.savePlan(<ProjectStage>[ProjectStage(id: 's1', title: 'الأساسات', amount: 100000), ProjectStage(id: 's2', title: 'العظم', amount: 200000)]), isTrue);
      final ProjectPlan shown = (c.state as ProjectPlanReady).plan!;
      expect(<String>[shown.structureVersion, shown.stages.first.apiId], <String>['9', _st1]);
    });

    /// A server whose E1 answers [before] until a move has been made, then [after] — or refuses with
    /// [afterStatus] when that is set.
    _Server moving({required Map<String, dynamic> before, required Map<String, dynamic> after, int? afterStatus}) {
      bool moved = false;
      return _Server(answer: (http.Request req) {
        if (req.method == 'POST') {
          moved = true;
          return http.Response(jsonEncode(<String, dynamic>{'status': 'paid'}), 200, headers: _json);
        }
        if (moved && afterStatus != null) return _refusal(afterStatus, 'internal');
        return http.Response(jsonEncode(moved ? after : before), 200, headers: _json);
      });
    }

    List<String> calls(_Server s) => <String>[for (final http.Request r in s.requests) '${r.method} ${r.url.path.replaceFirst('/api/v1/requests/$_p1', '')}'];

    test('OVER THE API: paying the last milestone is READ BACK, and the completion shown is the one the database made — no count, no request write, no notice from the phone', () async {
      final _Server s = moving(
          before: _wirePlan(accepted: true, statuses: <String>['paid', 'approved']),
          after: _wirePlan(accepted: true, completed: true, statuses: <String>['paid', 'paid']));
      final ProjectPlanCubit c = cubit(s.store());
      await c.load();
      expect(await c.advanceStage((c.state as ProjectPlanReady).plan!.stages[1], StageStatus.paid), isTrue);
      final ProjectPlan shown = (c.state as ProjectPlanReady).plan!;
      expect(<Object>[shown.isComplete, shown.jobRecorded], <Object>[true, true]);
      expect(calls(s), <String>['GET /plan', 'POST /plan/stages/$_st2/move', 'GET /plan']);
    });

    test('OVER THE API a payment the database does NOT complete on — a redraft dropped the unstarted milestones, below what the contractor agreed — is shown open: every milestone paid, no «اكتمل», no stars (the finder\'s live run, E-1 M1)', () async {
      final _Server s = moving(
          before: _wirePlan(statuses: <String>['paid', 'approved']),
          after: _wirePlan(statuses: <String>['paid', 'paid']));
      final ProjectPlanCubit c = cubit(s.store());
      await c.load();
      expect(await c.advanceStage((c.state as ProjectPlanReady).plan!.stages[1], StageStatus.paid), isTrue);
      final ProjectPlan shown = (c.state as ProjectPlanReady).plan!;
      expect(<Object>[shown.allPaid, shown.isComplete, shown.jobRecorded, shown.shouldRequestRatingFrom(asCustomer: true)],
          <Object>[true, false, false, false]);
      expect(calls(s).last, 'GET /plan', reason: 'CONTROL: the answer shown is the one read back');
    });

    test('OVER THE API a read-back that FAILS leaves the move on screen and claims no completion — the move committed, so it is not reported as failed', () async {
      final _Server s = moving(before: _wirePlan(accepted: true, statuses: <String>['paid', 'approved']), after: const <String, dynamic>{}, afterStatus: 500);
      final ProjectPlanCubit c = cubit(s.store());
      await c.load();
      expect(await c.advanceStage((c.state as ProjectPlanReady).plan!.stages[1], StageStatus.paid), isTrue);
      final ProjectPlan shown = (c.state as ProjectPlanReady).plan!;
      expect(<Object>[shown.stages[1].status, shown.allPaid, shown.isComplete], <Object>[StageStatus.paid, true, false]);
      expect(calls(s), <String>['GET /plan', 'POST /plan/stages/$_st2/move', 'GET /plan']);
    });

    /// A server whose E3 accepts, and whose E1 answers [before] until then and [after] once accepted.
    _Server accepting({required Map<String, dynamic> before, required Map<String, dynamic> after}) {
      bool accepted = false;
      return _Server(answer: (http.Request req) {
        if (req.method == 'POST') {
          accepted = true;
          return http.Response(jsonEncode(<String, dynamic>{'acceptedAt': '2026-09-03T10:00:00.000Z'}), 200, headers: _json);
        }
        return http.Response(jsonEncode(accepted ? after : before), 200, headers: _json);
      });
    }
    test('OVER THE API a submission\'s private photographs are READ BACK: evidence, move, then the schedule again — the milestone shows them by the API\'s own addresses', () async {
      final List<String> named = <String>['/api/v1/requests/$_p1/plan/stages/$_st2/photos/1', '/api/v1/requests/$_p1/plan/stages/$_st2/photos/2'];
      int reads = 0;
      final _Server s = _Server(answer: (http.Request req) {
        if (req.method == 'GET') {
          final Map<String, dynamic> wire = _wirePlan(accepted: true, role: 'contractor', statuses: <String>['approved', ++reads == 1 ? 'inProgress' : 'submitted']);
          if (reads > 1) ((wire['stages'] as List<dynamic>)[1] as Map<String, dynamic>)['photos'] = named;
          return http.Response(jsonEncode(wire), 200, headers: _json);
        }
        return http.Response(jsonEncode(req.url.path.endsWith('/photos') ? <String, dynamic>{'photos': 2} : <String, dynamic>{'status': 'submitted'}), 200, headers: _json);
      });
      final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
      await c.load();
      final ProjectStage second = (c.state as ProjectPlanReady).plan!.stages[1];
      expect(await c.advanceStage(second, StageStatus.submitted, photos: const <PickedPhoto>[
        PickedPhoto(url: '', uploadId: 'u-1', preview: '/p/1.jpg'), PickedPhoto(url: '', uploadId: 'u-2', preview: '/p/2.jpg'),
      ]), isTrue);
      expect(s.requests.map((http.Request r) => '${r.method} ${r.url.path.split('/plan').last}').toList(),
          <String>['GET ', 'PUT /stages/$_st2/photos', 'POST /stages/$_st2/move', 'GET ']);
      expect((c.state as ProjectPlanReady).plan!.stages[1].photos, named);
    });

    test('OVER THE API private photographs whose read-back FAILS are not drawn from blank addresses — the milestone keeps what it had, and they appear on the next open', () async {
      bool moved = false;
      final _Server s = _Server(answer: (http.Request req) {
        if (req.method == 'GET') {
          if (moved) return _refusal(500, 'internal');
          return http.Response(jsonEncode(_wirePlan(accepted: true, role: 'contractor', statuses: <String>['approved', 'inProgress'])), 200, headers: _json);
        }
        if (req.url.path.endsWith('/move')) moved = true;
        return http.Response(jsonEncode(req.url.path.endsWith('/photos') ? <String, dynamic>{'photos': 1} : <String, dynamic>{'status': 'submitted'}), 200, headers: _json);
      });
      final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
      await c.load();
      final ProjectStage second = (c.state as ProjectPlanReady).plan!.stages[1];
      expect(await c.advanceStage(second, StageStatus.submitted,
          photos: const <PickedPhoto>[PickedPhoto(url: '', uploadId: 'u-1', preview: '/p/1.jpg')]), isTrue);
      final ProjectStage shown = (c.state as ProjectPlanReady).plan!.stages[1];
      expect(<Object>[shown.status, shown.photos], <Object>[StageStatus.submitted, <String>[]],
          reason: 'an upload the store has not named has no address to draw');
      expect(s.requests.last.method, 'GET', reason: 'CONTROL: the read-back was asked, and failed');
    });

    test('OVER THE API the contractor rates the customer THROUGH THE PROJECT, holding no phone of theirs', () async {
      final _Server s = _Server(answer: (http.Request req) => req.method == 'GET'
          ? http.Response(jsonEncode(_wirePlan(accepted: true, completed: true, role: 'contractor', statuses: <String>['paid', 'paid'])..['canReview'] = true), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'id': 'v-1'}), 200, headers: _json));
      final ProjectPlanCubit c = ProjectPlanCubit(
        customerPhone: '', serviceDate: _date, contractorPhone: '', contractorName: 'مقاول', viewerPhone: _contractor,
        store: s.store(),
      );
      await c.load();
      expect(await c.submitRating(5), isTrue);
      expect(s.requests.last.url.path, '/api/v1/requests/$_p1/reviews');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'rate': 5.0});
      expect((c.state as ProjectPlanReady).plan!.ratedByContractor, isTrue);
    });

    test('E7 R2 OVER THE API: a refusal carries its reason, trimmed; an empty one and an agreement send none', () async {
      Future<Map<String, dynamic>> answered(bool agree, String reason) async {
        final _Server s = _Server(answer: (http.Request req) => req.method == 'GET'
            ? http.Response(jsonEncode(_wirePlan(accepted: true, role: 'contractor')..['closeAskedAt'] = '2026-11-08T10:00:00Z'), 200, headers: _json)
            : http.Response(jsonEncode(<String, dynamic>{'ok': true}), 200, headers: _json));
        final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
        await c.load();
        expect(await c.answerCloseAsk(agree: agree, reason: reason), isTrue);
        final http.Request post = s.requests.firstWhere((http.Request r) => r.method == 'POST');
        expect(post.url.path, '/api/v1/requests/$_p1/plan/closing/answer');
        return jsonDecode(post.body) as Map<String, dynamic>;
      }

      expect(await answered(false, '  بدأنا التجهيز  '), <String, dynamic>{'agree': false, 'reason': 'بدأنا التجهيز'});
      expect(await answered(false, '   '), <String, dynamic>{'agree': false});
      expect(await answered(true, 'لا يُرسل'), <String, dynamic>{'agree': true}, reason: 'a reason with an agreement is 0386\'s 400');
    });

    test('E7 R2 THE STORE on its own (each layer holds without the cubit): trims, sends no empty reason, never one with an agreement', () async {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'ok': true}), 200, headers: _json));
      final ApiPlanStore store = s.store();
      await store.answerCloseAsk(agree: false, reason: '  سبب  ');
      await store.answerCloseAsk(agree: false, reason: ' ');
      await store.answerCloseAsk(agree: true, reason: 'سبب');
      expect(<Object?>[for (final http.Request r in s.requests) jsonDecode(r.body)], <Object?>[
        <String, dynamic>{'agree': false, 'reason': 'سبب'},
        <String, dynamic>{'agree': false},
        <String, dynamic>{'agree': true},
      ]);
    });

    test('E7 R2: a reason past 300 is refused before the wire, and 300 exactly is sent', () async {
      final _Server s = _Server(answer: (http.Request req) => req.method == 'GET'
          ? http.Response(jsonEncode(_wirePlan(accepted: true, role: 'contractor')..['closeAskedAt'] = '2026-11-08T10:00:00Z'), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'ok': true}), 200, headers: _json));
      final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
      await c.load();
      expect(await c.answerCloseAsk(agree: false, reason: 'س' * (kCloseRefusalReasonMax + 1)), isFalse);
      expect(s.requests.where((http.Request r) => r.method == 'POST'), isEmpty);
      expect(await c.answerCloseAsk(agree: false, reason: 'س' * kCloseRefusalReasonMax), isTrue);
      expect((jsonDecode(s.requests.firstWhere((http.Request r) => r.method == 'POST').body) as Map<String, dynamic>)['reason'], hasLength(kCloseRefusalReasonMax));
    });

    test('OVER THE API the rating\'s words go as F4\'s body, trimmed (R1)', () async {
      final _Server s = _Server(answer: (http.Request req) => req.method == 'GET'
          ? http.Response(jsonEncode(_wirePlan(accepted: true, completed: true, role: 'contractor', statuses: <String>['paid', 'paid'])..['canReview'] = true), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'id': 'v-1'}), 200, headers: _json));
      final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
      await c.load();
      expect(await c.submitRating(4, body: ' دفع في الموعد '), isTrue);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'rate': 4.0, 'body': 'دفع في الموعد'});
    });

    test('OVER THE API each side\'s four scores go as F4\'s `criteria`, by the names the API enumerates — the customer\'s of the contractor, the contractor\'s of the customer', () async {
      http.Response answer(http.Request req, String role) => req.method == 'GET'
          ? http.Response(jsonEncode(_wirePlan(accepted: true, completed: true, role: role, statuses: <String>['paid', 'paid'])..['canReview'] = true), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'id': 'v-1'}), 200, headers: _json);

      final _Server forCustomer = _Server(answer: (http.Request req) => answer(req, 'customer'));
      final ProjectPlanCubit asCustomer = cubit(forCustomer.store(), viewer: _customer);
      await asCustomer.load();
      expect(
          await asCustomer.submitRating(4, body: ' نفّذ في الموعد ', criteria: <ReviewCriterion, double>{
            ReviewCriterion.workmanship: 5,
            ReviewCriterion.punctuality: 4,
            ReviewCriterion.cleanliness: 3,
            ReviewCriterion.priceAccuracy: 2,
          }),
          isTrue);
      expect(forCustomer.requests.last.url.path, '/api/v1/requests/$_p1/reviews');
      expect(jsonDecode(forCustomer.requests.last.body), <String, dynamic>{
        'rate': 4.0,
        'body': 'نفّذ في الموعد',
        'criteria': <String, dynamic>{'workmanship': 5.0, 'punctuality': 4.0, 'cleanliness': 3.0, 'priceAccuracy': 2.0},
      });

      final _Server forContractor = _Server(answer: (http.Request req) => answer(req, 'contractor'));
      final ProjectPlanCubit asContractor = cubit(forContractor.store(), viewer: _contractor);
      await asContractor.load();
      expect(
          await asContractor.submitRating(5, criteria: <ReviewCriterion, double>{
            ReviewCriterion.requirementsClarity: 5,
            ReviewCriterion.paymentCommitment: 4,
            ReviewCriterion.responsiveness: 3,
            ReviewCriterion.agreementCommitment: 2.5,
          }),
          isTrue);
      expect(jsonDecode(forContractor.requests.last.body), <String, dynamic>{
        'rate': 5.0,
        'criteria': <String, dynamic>{
          'requirementsClarity': 5.0,
          'paymentCommitment': 4.0,
          'responsiveness': 3.0,
          'agreementCommitment': 2.5,
        },
      });
    });

    test('OVER THE API a rating comes to what the box needs (F6): a refusal by name is said by the page and closes the box, a server fault is the box\'s to say and try again, and neither marks the side or raises the page\'s alert', () async {
      Future<(RatingSend, ProjectPlanReady)> sendWith(int status, String code) async {
        final _Server s = _Server(answer: (http.Request req) => req.method == 'GET'
            ? http.Response(jsonEncode(_wirePlan(accepted: true, completed: true, role: 'customer', statuses: <String>['paid', 'paid'])..['canReview'] = true), 200, headers: _json)
            : _refusal(status, code));
        final ProjectPlanCubit c = cubit(s.store(), viewer: _customer);
        await c.load();
        final RatingSend out = await c.sendRating(4);
        return (out, c.state as ProjectPlanReady);
      }

      final (RatingSend refused, ProjectPlanReady after403) = await sendWith(403, 'not_hired');
      expect(<Object?>[refused.taken, refused.refused, refused.retry], <Object?>[false, apiMessage(const ApiException(403, 'not_hired')), null]);
      expect(<Object?>[after403.plan!.ratedByCustomer, after403.actionError, after403.saving], <Object?>[false, null, false]);

      final (RatingSend fault, ProjectPlanReady after500) = await sendWith(500, 'internal');
      expect(<Object?>[fault.taken, fault.refused, fault.retry != null], <Object?>[false, null, true]);
      expect(<Object?>[after500.plan!.ratedByCustomer, after500.actionError, after500.saving], <Object?>[false, null, false]);
    });

    test('OVER THE API a contractor who HOLDS the customer\'s phone still rates through the project — the review\'s door tells the rated party itself', () async {
      final _Server s = _Server(answer: (http.Request req) => req.method == 'GET'
          ? http.Response(jsonEncode(_wirePlan(accepted: true, completed: true, role: 'contractor', statuses: <String>['paid', 'paid'])..['canReview'] = true), 200, headers: _json)
          : http.Response(jsonEncode(<String, dynamic>{'id': 'v-1'}), 200, headers: _json));
      // Both phones known to the page: the stars still go by the project's address.
      final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
      await c.load();
      expect(await c.submitRating(5), isTrue);
      expect(s.requests.last.url.path, '/api/v1/requests/$_p1/reviews');
    });

    test('OVER THE API the contractor\'s acceptance names the version on screen', () async {
      final _Server s = accepting(before: _wirePlan(version: '21', role: 'contractor'), after: _wirePlan(version: '21', accepted: true, role: 'contractor'));
      final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
      await c.load();
      expect(await c.acceptPlan(), isTrue);
      expect(jsonDecode(s.requests.firstWhere((http.Request r) => r.method == 'POST').body), <String, dynamic>{'structureVersion': '21'});
      expect((c.state as ProjectPlanReady).plan!.acceptedByContractor, isTrue);
    });

    test('OVER THE API an ACCEPTANCE is READ BACK — the database recounts on acceptance too, so accepting a paid-up schedule redrafted below what was agreed completes the project, and the screen says so (finder, E-1 NEW-1)', () async {
      final _Server s = accepting(
          before: _wirePlan(role: 'contractor', statuses: <String>['paid', 'paid']),
          after: _wirePlan(role: 'contractor', accepted: true, completed: true, statuses: <String>['paid', 'paid']));
      final ProjectPlanCubit c = cubit(s.store(), viewer: _contractor);
      await c.load();
      expect((c.state as ProjectPlanReady).plan!.isComplete, isFalse, reason: 'CONTROL: paid up, and held open before the acceptance');
      expect(await c.acceptPlan(), isTrue);
      final ProjectPlan shown = (c.state as ProjectPlanReady).plan!;
      expect(<bool>[shown.acceptedByContractor, shown.isComplete, shown.jobRecorded], <bool>[true, true, true]);
      expect(calls(s), <String>['GET /plan', 'POST /plan/accept', 'GET /plan']);
    });
  });
}
