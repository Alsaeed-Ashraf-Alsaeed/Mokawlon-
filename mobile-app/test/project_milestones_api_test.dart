// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT'S MILESTONES, THE CLIENT (api/src/milestone-routes.ts; migrations 0481 and 0482; the owner, 18 Nov 2026: design D).
// The page read as sent — every name exactly, the server's order kept, anything this build cannot draw left out and never read as
// a neighbour — the seven calls as the routes take them, and every refusal in its own sentence, by CODE and, for a conflict, by
// REASON: `ask_settled` is the milestones' own, never D13's `not_open`. Every word expected is written out here, never read from
// the code.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/milestones_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/project_milestones.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _chat = '01a0c1d2-0000-7000-8000-00000000c481';
const String _request = '01a0c1d2-0000-7000-8000-00000000a481';
const String _m1 = '01a0c1d2-0000-7000-8000-00000000b001';
const String _m2 = '01a0c1d2-0000-7000-8000-00000000b002';
const String _m3 = '01a0c1d2-0000-7000-8000-00000000b003';
const String _ask = '01a0c1d2-0000-7000-8000-00000000d001';

/// A milestone as the server sends it (MILESTONE in milestone-routes.ts), every field it requires.
Map<String, dynamic> _milestone(String id,
        {String state = 'active',
        String starts = '2026-12-10',
        String ends = '2026-12-20',
        bool mine = false,
        bool fromOffer = false,
        Map<String, dynamic>? ask}) =>
    <String, dynamic>{
      'id': id, 'title': 'التبليط', 'details': 'بلاط أرضيات الدور الأرضي', 'startsOn': starts, 'endsOn': ends, 'amount': 12000,
      'state': state, 'mine': mine, 'fromOffer': fromOffer, 'createdAt': '2026-11-18T09:00:00.000Z', 'ask': ask,
    };

Map<String, dynamic> _openAsk(String kind, {bool mine = false, Map<String, dynamic>? change}) => <String, dynamic>{
      'id': _ask, 'kind': kind, 'mine': mine, 'askedAt': '2026-11-18T10:00:00.000Z', 'change': change,
    };

Map<String, dynamic> _page({
  String role = 'customer',
  String hire = 'hired',
  bool otherGone = false,
  Map<String, dynamic>? closing,
  bool canReview = false,
  List<Map<String, dynamic>>? milestones,
}) =>
    <String, dynamic>{
      'requestId': _request, 'role': role, 'hire': hire, 'otherGone': otherGone, 'closing': closing, 'canReview': canReview,
      'milestones': milestones ?? <Map<String, dynamic>>[_milestone(_m1)],
    };

http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _no(int status, String code, {String? reason, String? field}) => http.Response(
    jsonEncode(<String, dynamic>{
      'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason, if (field != null) 'field': field},
    }),
    status,
    headers: _json);

class _Wire {
  _Wire(this.answer);

  http.Response Function(http.Request) answer;
  final List<http.Request> requests = <http.Request>[];

  late final MilestonesApi api = MilestonesApi(ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1',
    build: '34',
    platform: 'android',
    tokens: MemoryTokenStore(Tokens(
      accountId: 'me',
      accessToken: 'acc',
      accessExpiresAt: DateTime.utc(2030, 12, 31),
      refreshToken: 'ref',
      refreshValidUntil: DateTime.utc(2027),
    )),
    client: MockClient((http.Request req) async {
      requests.add(req);
      return answer(req);
    }),
  ));
}

final MilestoneValues _values = MilestoneValues(
  title: 'السباكة',
  details: 'تمديدات المطبخ',
  startsOn: DateTime(2027, 1, 3),
  endsOn: DateTime(2027, 1, 9),
  amount: 4500.5,
);

void main() {
  group('the page, read as sent', () {
    test('every field of the page and of a milestone, the days as local dates', () {
      final ProjectMilestones? p = ProjectMilestones.tryParse(_page(
        role: 'contractor',
        canReview: true,
        milestones: <Map<String, dynamic>>[
          _milestone(_m1, mine: true, fromOffer: true, ask: _openAsk('done', mine: true)),
        ],
      ));
      expect(p, isNotNull);
      expect(p!.requestId, _request);
      expect(p.role, ProjectRole.contractor);
      expect(p.hire, ProjectHire.hired);
      expect(p.otherGone, isFalse);
      expect(p.canReview, isTrue);
      expect(p.closing, isNull);
      final ProjectMilestone m = p.milestones.single;
      expect(m.id, _m1);
      expect(m.title, 'التبليط');
      expect(m.values.details, 'بلاط أرضيات الدور الأرضي');
      expect(m.values.startsOn, DateTime(2026, 12, 10));
      expect(m.values.endsOn, DateTime(2026, 12, 20));
      expect(m.values.amount, 12000);
      expect(m.state, MilestoneState.active);
      expect(m.mine, isTrue);
      expect(m.fromOffer, isTrue);
      expect(m.createdAt.isAtSameMomentAs(DateTime.utc(2026, 11, 18, 9)), isTrue);
      expect(m.ask!.id, _ask);
      expect(m.ask!.kind, ProjectAskKind.done);
      expect(m.ask!.mine, isTrue);
      expect(m.ask!.askedAt.isAtSameMomentAs(DateTime.utc(2026, 11, 18, 10)), isTrue);
      expect(m.ask!.change, isNull);
    });

    test('an open request carries the version it was read at (0487): a whole number from 1, anything else none', () {
      OpenAsk? read(Object? revision) => ProjectMilestones.tryParse(_page(milestones: <Map<String, dynamic>>[
            _milestone(_m1, ask: <String, dynamic>{..._openAsk('done'), 'revision': revision}),
          ]))!
              .milestones
              .single
              .ask;
      expect(read(2)!.revision, 2);
      expect(read(1)!.revision, 1);
      for (final Object? none in <Object?>[null, 0, -1, '2', 2.5]) {
        expect(read(none)!.revision, isNull, reason: '$none');
      }
      final ProjectMilestones before = ProjectMilestones.tryParse(_page(
          milestones: <Map<String, dynamic>>[_milestone(_m1, ask: _openAsk('done'))]))!;
      expect(before.milestones.single.ask!.revision, isNull, reason: 'a server before 0487 sends none');
      final ProjectMilestones closing =
          ProjectMilestones.tryParse(_page(closing: <String, dynamic>{..._openAsk('close'), 'revision': 5}))!;
      expect(closing.closing!.revision, 5, reason: 'the close carries its own');
    });

    test('THE ORDER is the work\'s (the owner, 22 Nov 2026, «9-fix it»): by the start day, the earliest first, then the first '
        'made, then the id — whatever order the server sent', () {
      Map<String, dynamic> made(String id, String starts, String at) =>
          <String, dynamic>{..._milestone(id, starts: starts, ends: '2027-03-01'), 'createdAt': at};
      // The server's own order (latest first: the start day, then the newest made, then the id DESC), and a shuffle of it.
      final List<Map<String, dynamic>> latestFirst = <Map<String, dynamic>>[
        made(_m1, '2027-01-10', '2026-11-18T09:00:00.000Z'), // «الأسقف والجدران», January
        made(_m2, '2026-12-01', '2026-11-19T09:00:00.000Z'), // the same day as _m3, made later: by the moment, not the id
        made(_m3, '2026-12-01', '2026-11-18T09:00:00.000Z'),
        made('m-b', '2026-11-20', '2026-11-18T09:00:00.000Z'), // the same day and moment as m-a: by the id
        made('m-a', '2026-11-20', '2026-11-18T09:00:00.000Z'), // «الأساسات والقواعد», November
      ];
      const List<String> want = <String>['m-a', 'm-b', _m3, _m2, _m1];
      for (final List<Map<String, dynamic>> sent in <List<Map<String, dynamic>>>[
        latestFirst,
        latestFirst.reversed.toList(),
        <Map<String, dynamic>>[latestFirst[2], latestFirst[0], latestFirst[4], latestFirst[1], latestFirst[3]],
      ]) {
        final ProjectMilestones p = ProjectMilestones.tryParse(_page(milestones: sent))!;
        expect(p.milestones.map((ProjectMilestone m) => m.id), want, reason: 'sent ${sent.map((Map<String, dynamic> m) => m['id'])}');
      }
    });

    test('every state and every kind by its exact name; one this build does not know is no milestone and no ask', () {
      for (final (String wire, MilestoneState state) in <(String, MilestoneState)>[
        ('proposed', MilestoneState.proposed),
        ('active', MilestoneState.active),
        ('done', MilestoneState.done),
      ]) {
        expect(ProjectMilestone.tryParse(_milestone(_m1, state: wire))!.state, state, reason: wire);
      }
      for (final String wire in <String>['dropped', 'Active', 'accepted', '', 'null']) {
        expect(ProjectMilestone.tryParse(_milestone(_m1, state: wire)), isNull, reason: wire);
      }
      final ProjectMilestones p = ProjectMilestones.tryParse(_page(milestones: <Map<String, dynamic>>[
        _milestone(_m1, state: 'dropped'),
        _milestone(_m2),
      ]))!;
      expect(p.milestones.map((ProjectMilestone m) => m.id), <String>[_m2], reason: 'the one left out, never the page');
      for (final (String wire, ProjectAskKind kind) in <(String, ProjectAskKind)>[
        ('add', ProjectAskKind.add),
        ('remove', ProjectAskKind.remove),
        ('done', ProjectAskKind.done),
      ]) {
        expect(ProjectMilestone.tryParse(_milestone(_m1, ask: _openAsk(wire)))!.ask!.kind, kind, reason: wire);
      }
      for (final String wire in <String>['edit', 'Done', '', 'closed']) {
        final ProjectMilestone? m = ProjectMilestone.tryParse(_milestone(_m1, ask: _openAsk(wire)));
        expect(m, isNotNull, reason: '$wire: the milestone still draws');
        expect(m!.ask, isNull, reason: '$wire: no ask, no question asked');
      }
      expect(ProjectMilestone.tryParse(_milestone(_m1, ask: _openAsk('close'))), isNotNull);
      expect(ProjectMilestone.tryParse(_milestone(_m1, ask: _openAsk('close')))!.ask, isNull,
          reason: 'the close is the project\'s, never a milestone\'s');
    });

    test('a change says what it changes to, or it is no ask', () {
      final ProjectMilestone m = ProjectMilestone.tryParse(_milestone(_m1,
          ask: _openAsk('change', change: <String, dynamic>{
            'title': 'التبليط والوزرة', 'details': '', 'startsOn': '2026-12-12', 'endsOn': '2026-12-24', 'amount': 13500,
          })))!;
      expect(m.ask!.kind, ProjectAskKind.change);
      expect(m.ask!.change!.title, 'التبليط والوزرة');
      expect(m.ask!.change!.startsOn, DateTime(2026, 12, 12));
      expect(m.ask!.change!.amount, 13500);
      expect(ProjectMilestone.tryParse(_milestone(_m1, ask: _openAsk('change')))!.ask, isNull, reason: 'no values');
    });

    test('a page is a project and a side: no request, or a role this build does not know, is no page', () {
      expect(ProjectMilestones.tryParse(null), isNull);
      expect(ProjectMilestones.tryParse(<String>['x']), isNull);
      expect(ProjectMilestones.tryParse(_page()..remove('requestId')), isNull);
      expect(ProjectMilestones.tryParse(_page(role: 'moderator')), isNull);
      expect(ProjectMilestones.tryParse(_page(role: 'customer')), isNotNull, reason: 'CONTROL');
    });

    test('LIVE is a hire under way with the other person still here; a close waiting holds the asking, not the answers', () {
      expect(ProjectMilestones.tryParse(_page())!.live, isTrue);
      expect(ProjectMilestones.tryParse(_page())!.canAsk, isTrue);
      for (final String hire in <String>['done', 'cancelled', 'paused', '']) {
        final ProjectMilestones p = ProjectMilestones.tryParse(_page(hire: hire))!;
        expect(p.live, isFalse, reason: hire);
        expect(p.canAsk, isFalse, reason: hire);
      }
      expect(ProjectMilestones.tryParse(_page(hire: 'paused'))!.hire, isNull, reason: 'a word not known is no hire');
      expect(ProjectMilestones.tryParse(_page(otherGone: true))!.live, isFalse);
      final ProjectMilestones closing = ProjectMilestones.tryParse(_page(closing: _openAsk('close')))!;
      expect(closing.closing!.id, _ask);
      expect(closing.live, isTrue);
      expect(closing.canAsk, isFalse);
      expect(ProjectMilestones.tryParse(_page(closing: _openAsk('done')))!.closing, isNull, reason: 'only a close is the close');
    });

    test('a day is a calendar day, `YYYY-MM-DD`, or none; a milestone without its five values is none', () {
      expect(milestoneDay('2026-12-10'), DateTime(2026, 12, 10));
      expect(milestoneDay('2028-02-29'), DateTime(2028, 2, 29));
      for (final Object? wire in <Object?>['2026-02-30', '2027-02-29', '2026-1-5', '2026-12-10T00:00:00Z', '', null, 20261210]) {
        expect(milestoneDay(wire), isNull, reason: '$wire');
      }
      expect(ProjectMilestone.tryParse(_milestone(_m1, starts: '2026-02-30')), isNull);
      expect(ProjectMilestone.tryParse(_milestone(_m1)..['title'] = '  '), isNull);
      expect(ProjectMilestone.tryParse(_milestone(_m1)..['amount'] = '12000'), isNull);
      expect(milestoneDayWire(DateTime(2027, 1, 3)), '2027-01-03');
    });

    test('at most fifty milestones, the server\'s own bound', () {
      final ProjectMilestones p = ProjectMilestones.tryParse(_page(milestones: <Map<String, dynamic>>[
        for (int i = 0; i < 60; i++) _milestone('01a0c1d2-0000-7000-8000-0000000c${i.toString().padLeft(4, '0')}'),
      ]))!;
      expect(p.milestones, hasLength(50));
    });
  });

  group('the seven calls, as the routes take them', () {
    test('each path, verb and body; signed; every one answers the page', () async {
      final _Wire w = _Wire((http.Request req) => _ok(_page()));
      final List<ProjectMilestones> pages = <ProjectMilestones>[
        await w.api.page(_chat),
        await w.api.propose(_chat, _values),
        await w.api.change(_m1, _values),
        await w.api.askDone(_m1),
        await w.api.askRemove(_m1),
        await w.api.askClose(_chat),
        await w.api.answer(_ask, accept: true, reason: 'ignored with a yes'),
        await w.api.answer(_ask, accept: false, reason: '  ليست ضمن الاتفاق  '),
        await w.api.withdraw(_ask),
      ];
      expect(pages.every((ProjectMilestones p) => p.requestId == _request), isTrue);
      expect(w.requests.map((http.Request r) => '${r.method} ${r.url.path}'), <String>[
        'GET /api/v1/chats/$_chat/milestones',
        'POST /api/v1/chats/$_chat/milestones',
        'PATCH /api/v1/milestones/$_m1',
        'POST /api/v1/milestones/$_m1/asks',
        'POST /api/v1/milestones/$_m1/asks',
        'POST /api/v1/chats/$_chat/close',
        'POST /api/v1/project-asks/$_ask/answer',
        'POST /api/v1/project-asks/$_ask/answer',
        'POST /api/v1/project-asks/$_ask/withdraw',
      ]);
      for (final http.Request r in w.requests) {
        expect(r.headers['Authorization'], 'Bearer acc', reason: r.url.path);
      }
      final Map<String, dynamic> fields = <String, dynamic>{
        'title': 'السباكة', 'details': 'تمديدات المطبخ', 'startsOn': '2027-01-03', 'endsOn': '2027-01-09', 'amount': 4500.5,
      };
      expect(jsonDecode(w.requests[1].body), fields);
      expect(jsonDecode(w.requests[2].body), fields, reason: 'an edit sends the same five');
      expect(jsonDecode(w.requests[3].body), <String, dynamic>{'kind': 'done'});
      expect(jsonDecode(w.requests[4].body), <String, dynamic>{'kind': 'remove'});
      expect(jsonDecode(w.requests[5].body), <String, dynamic>{});
      expect(jsonDecode(w.requests[6].body), <String, dynamic>{'accept': true}, reason: 'a yes carries no reason');
      expect(jsonDecode(w.requests[7].body), <String, dynamic>{'accept': false, 'reason': 'ليست ضمن الاتفاق'});
      expect(jsonDecode(w.requests[8].body), <String, dynamic>{});
    });

    test('an answer names the version of the request it was given (0487), and none when there is none', () async {
      final _Wire w = _Wire((http.Request req) => _ok(_page()));
      await w.api.answer(_ask, accept: true, revision: 3);
      await w.api.answer(_ask, accept: false, reason: ' لا ', revision: 1);
      await w.api.answer(_ask, accept: true);
      expect(jsonDecode(w.requests[0].body), <String, dynamic>{'accept': true, 'revision': 3});
      expect(jsonDecode(w.requests[1].body), <String, dynamic>{'accept': false, 'reason': 'لا', 'revision': 1});
      expect(jsonDecode(w.requests[2].body), <String, dynamic>{'accept': true},
          reason: 'a server before 0487 refuses a field it does not know');
    });

    test('a 200 that is not a page is not an answer: thrown as the network', () async {
      final _Wire w = _Wire((http.Request req) => _ok(<String, dynamic>{'ok': true}));
      await expectLater(w.api.page(_chat), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'network')));
      await expectLater(w.api.askDone(_m1), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'network')));
    });
  });

  group('every refusal in its own sentence', () {
    Future<Object> refused(http.Response response) async {
      final _Wire w = _Wire((http.Request req) => response);
      try {
        await w.api.answer(_ask, accept: false, reason: 'لا');
      } catch (error) {
        return error;
      }
      fail('not refused');
    }

    test('a conflict by its reason, the door\'s own names', () async {
      const Map<String, String> said = <String, String>{
        'not_live': 'انتهى العمل على هذا المشروع، فلا تُرسل عليه طلبات ولا ردود',
        'other_gone': 'حساب الطرف الآخر لم يعد متاحًا، فلا يمكن إرسال طلبات إليه',
        'closing': 'طُلب إغلاق المشروع، فلا تُضاف مراحل ولا تُعدّل حتى يُرد على الطلب',
        'too_many': 'بلغ المشروع الحد الأقصى من المراحل',
        'not_yours': 'هذه المرحلة اقترحها الطرف الآخر، فردّ على اقتراحه بدل تعديله',
        'open_ask': 'على هذه المرحلة طلب لم يُرد عليه بعد، ردّ عليه أو انتظر الرد أولًا',
        'not_active': 'لا يمكن ذلك: هذه المرحلة لم يُتفق عليها بعد، أو اكتملت',
        'unchanged': 'لم تغيّر شيئًا في المرحلة',
        'yours': 'لا يمكنك الرد على طلب أرسلته بنفسك',
        'ask_settled': 'سبق الرد على هذا الطلب، أو سُحب',
        'stale': 'تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ',
      };
      for (final MapEntry<String, String> e in said.entries) {
        expect(milestoneFailureText(await refused(_no(409, 'conflict', reason: e.key))), e.value, reason: e.key);
      }
      expect(kMilestoneReasonMessages.keys.toSet(), said.keys.toSet(), reason: 'no reason unsaid, none extra');
      // D13's word is not the milestones': the server never sends it for an ask, and the app's own table keeps its sentence.
      expect(milestoneFailureText(await refused(_no(409, 'conflict', reason: 'not_open'))), 'لم يعد هذا الطلب يستقبل عروضًا');
    });

    test('a refused field by the door\'s reason, and which input it is about', () async {
      const Map<String, (String, String)> said = <String, (String, String)>{
        'bad_title': ('title', 'اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر'),
        'bad_details': ('details', 'التفاصيل أطول من المسموح (500 حرف)'),
        'bad_dates': ('dates', 'اختر تاريخ البداية وتاريخ النهاية، في حدود عشر سنوات من اليوم'),
        'dates_reversed': ('endsOn', 'تاريخ النهاية قبل تاريخ البداية'),
        'bad_amount': ('amount', 'اكتب مبلغًا من 0 إلى 100,000,000 ريال'),
        'reason_required': ('reason', 'اكتب سبب الرفض'),
        'reason_too_long': ('reason', 'السبب أطول من المسموح (280 حرفًا)'),
      };
      for (final MapEntry<String, (String, String)> e in said.entries) {
        final Object error = await refused(_no(400, 'validation_failed', reason: e.key, field: e.value.$1));
        expect(milestoneFailureText(error), e.value.$2, reason: e.key);
        expect(milestoneFieldOf(error), e.value.$1, reason: e.key);
      }
      expect(kMilestoneFieldMessages.keys.toSet(), said.keys.toSet());
      // The wire's own refusal (a body the schema refuses) names no reason of the door's: the plain sentence, no input.
      final Object schema = await refused(_no(400, 'validation_failed'));
      expect(milestoneFailureText(schema), 'أحد الحقول غير صحيح');
      expect(milestoneFieldOf(schema), isNull);
      // A field named with a reason this build does not know: said plainly, and put under no input.
      final Object unknown = await refused(_no(400, 'validation_failed', reason: 'bad_colour', field: 'title'));
      expect(milestoneFailureText(unknown), 'أحد الحقول غير صحيح');
      expect(milestoneFieldOf(unknown), isNull);
    });

    test('not there, a block, the meter, and the rest by the API\'s own table', () async {
      expect(milestoneFailureText(await refused(_no(404, 'not_found'))), 'تعذّر إتمام هذا الإجراء، أعد فتح المحادثة وحاول مرة أخرى');
      expect(milestoneFailureText(await refused(_no(403, 'blocked'))), 'لا يمكن التواصل مع هذا الحساب');
      expect(milestoneFailureText(await refused(_no(429, 'rate_limited'))), 'أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا');
      expect(milestoneFailureText(const ApiException(0, 'network')), 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت');
      expect(milestoneFailureText(StateError('x')), 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى');
      expect(milestoneFieldOf(await refused(_no(409, 'conflict', reason: 'closing'))), isNull);
    });
  });
}
