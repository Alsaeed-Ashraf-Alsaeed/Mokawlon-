// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEALS THAT WAIT ON THE CALLER (S-H; owner, 12 Nov 2026), over `GET /me/deal-tasks`: how the two lists are read (a row that is not
// a row is dropped, never the answer), what the banner is about, that a read is never put over a newer one or over an answer given,
// that an answer or a rating goes to the deal it was meant for and to none else, and which pushes make the list be read again.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/notification_model.dart' show NotificationType, NotificationTypeWire;

import 'deal_tasks_support.dart';

void main() {
  group('how the two lists are read (DealTasksData.fromJson)', () {
    test('both lists, every row as the server sent it', () {
      final DealTasksData d = DealTasksData.fromJson(<String, dynamic>{
        'toAnswer': <Object>[rowJson('d-1', title: '  شقة للبيع  ', thread: 't-9', at: '2026-11-12T09:30:00Z')],
        'toRate': <Object>[rowJson('d-2', kind: 'good', title: 'ثلاجة')],
      });
      expect(d.toAnswer.single.dealId, 'd-1');
      expect(d.toAnswer.single.thing, DealThing.property);
      expect(d.toAnswer.single.title, 'شقة للبيع', reason: 'trimmed');
      expect(d.toAnswer.single.threadId, 't-9');
      expect(d.toAnswer.single.at, DateTime.utc(2026, 11, 12, 9, 30));
      expect(d.toRate.single.dealId, 'd-2');
      expect(d.toRate.single.thing, DealThing.good);
      expect(d.toRate.single.title, 'ثلاجة');
      expect(d.isEmpty, isFalse);
      expect(d.total, 2);
    });

    test('goods PT1c-c: a good\'s task says how much its deal takes and in which unit; the whole good, a property, and nonsense say none', () {
      final DealTasksData d = DealTasksData.fromJson(<String, dynamic>{
        'toAnswer': <Object>[
          <String, dynamic>{...rowJson('d-1', kind: 'good'), 'goodQuantity': 120, 'goodUnitKey': 'كيس', 'goodUnitRaw': null},
          <String, dynamic>{...rowJson('d-2', kind: 'good'), 'goodQuantity': 2.5, 'goodUnitKey': null, 'goodUnitRaw': ' شوال '},
          <String, dynamic>{...rowJson('d-3', kind: 'good'), 'goodQuantity': null, 'goodUnitKey': null, 'goodUnitRaw': null},
          rowJson('d-4', kind: 'good'),
          <String, dynamic>{...rowJson('d-5', kind: 'good'), 'goodQuantity': 0, 'goodUnitKey': ' ', 'goodUnitRaw': 3},
          <String, dynamic>{...rowJson('d-6'), 'goodQuantity': 7, 'goodUnitKey': 'كيس'},
        ],
      });
      expect(<String>[for (final DealTask t in d.toAnswer) '${t.dealId} ${t.quantity} ${t.unitKey} ${t.unitRaw}'], <String>[
        'd-1 120.0 كيس null',
        'd-2 2.5 null شوال',
        'd-3 null null null',
        'd-4 null null null',
        'd-5 null null null',
        'd-6 null null null',
      ]);
    });

    test('a list that is missing, null or not a list is an empty one, and an empty answer is empty', () {
      expect(DealTasksData.fromJson(<String, dynamic>{}).isEmpty, isTrue);
      expect(DealTasksData.fromJson(<String, dynamic>{'toAnswer': null, 'toRate': 'x'}).isEmpty, isTrue);
      expect(DealTasksData.fromJson(<String, dynamic>{'toAnswer': <Object>[], 'toRate': <Object>[]}).isEmpty, isTrue);
      final DealTasksData onlyRate = DealTasksData.fromJson(<String, dynamic>{'toRate': <Object>[rowJson('d-2')]});
      expect(onlyRate.toAnswer, isEmpty);
      expect(onlyRate.toRate.length, 1);
    });

    test('a row that is not a row to act on is dropped, and the rows around it are kept', () {
      final DealTasksData d = DealTasksData.fromJson(<String, dynamic>{
        'toAnswer': <Object?>[
          rowJson('d-1'),
          rowJson(''), // no deal id
          rowJson('d-3', thread: ''), // no chat to open
          rowJson('d-4', thread: null),
          rowJson('d-5', kind: 'service'), // a kind this build cannot name
          rowJson('d-6', kind: null),
          'a string',
          null,
          <String, dynamic>{'kind': 'property', 'threadId': 't-1'}, // no deal id at all
          rowJson('d-7'),
        ],
      });
      expect(<String>[for (final DealTask t in d.toAnswer) t.dealId], <String>['d-1', 'd-7']);
    });

    test('a title that is not text is empty, and a time that is not a time does not drop the row', () {
      final DealTasksData d = DealTasksData.fromJson(<String, dynamic>{
        'toAnswer': <Object?>[rowJson('d-1', title: 5, at: 'yesterday'), rowJson('d-2', title: null, at: null)],
      });
      expect(d.toAnswer.length, 2);
      expect(d.toAnswer.first.title, isEmpty);
      expect(d.toAnswer.last.title, isEmpty);
    });

    test('the same deal twice is one row, the first', () {
      final DealTasksData d = DealTasksData.fromJson(<String, dynamic>{
        'toAnswer': <Object?>[rowJson('d-1', title: 'الأول'), rowJson('d-1', title: 'الثاني'), rowJson('d-2')],
      });
      expect(<String>[for (final DealTask t in d.toAnswer) t.dealId], <String>['d-1', 'd-2']);
      expect(d.toAnswer.first.title, 'الأول');
    });

    test('at most ten of each list, the newest (the first sent) kept', () {
      final DealTasksData d = DealTasksData.fromJson(<String, dynamic>{
        'toAnswer': <Object?>[for (int i = 1; i <= 14; i++) rowJson('d-$i')],
        'toRate': <Object?>[for (int i = 1; i <= 11; i++) rowJson('r-$i')],
      });
      expect(d.toAnswer.length, 10);
      expect(d.toAnswer.first.dealId, 'd-1');
      expect(d.toAnswer.last.dealId, 'd-10');
      expect(d.toRate.length, 10);
      expect(d.toRate.last.dealId, 'r-10');
      expect(DealTasksData.maxPerList, 10);
    });
  });

  group('what the banner is about', () {
    test('a question comes before a rating, and the first of each list is the one drawn', () {
      final DealTasksData both = dataOf(ask: <String>['a-1', 'a-2'], rate: <String>['r-1']);
      expect(both.first!.dealId, 'a-1');
      expect(both.firstIsQuestion, isTrue);
      expect(both.total, 3);
      final DealTasksData onlyRate = dataOf(rate: <String>['r-1', 'r-2']);
      expect(onlyRate.first!.dealId, 'r-1');
      expect(onlyRate.firstIsQuestion, isFalse);
      expect(onlyRate.total, 2);
    });

    test('nothing waiting is nothing drawn', () {
      expect(const DealTasksData().first, isNull);
      expect(const DealTasksData().isEmpty, isTrue);
      expect(const DealTasksData().total, 0);
    });

    test('without takes the deal out of whichever list holds it, and no other', () {
      final DealTasksData d = dataOf(ask: <String>['a-1', 'a-2'], rate: <String>['r-1', 'r-2']);
      expect(<String>[for (final DealTask t in d.without('a-1').toAnswer) t.dealId], <String>['a-2']);
      expect(<String>[for (final DealTask t in d.without('a-1').toRate) t.dealId], <String>['r-1', 'r-2']);
      expect(<String>[for (final DealTask t in d.without('r-2').toRate) t.dealId], <String>['r-1']);
      expect(d.without('x').total, 4);
    });
  });

  group('the pushes that make the list be read again (pushChangesDealTasks)', () {
    test('a proposal made to this account, the answer to theirs, a rating of theirs, and `system` (a proposal withdrawn or '
        'voided, 0396/0413, 0434, 0435): and nothing else', () {
      const Set<NotificationType> yes = <NotificationType>{
        NotificationType.dealProposed,
        NotificationType.dealConfirmed,
        NotificationType.dealDeclined,
        NotificationType.propertyRated,
        NotificationType.system,
      };
      for (final NotificationType t in NotificationType.values) {
        expect(pushChangesDealTasks(t.wire), yes.contains(t), reason: '$t');
      }
      expect(yes.length, 5);
      // Matched as sent: a push with no type, or one this build does not know, is drawn as `system` but is not one.
      for (final Object? wire in <Object?>[null, '', 'a type this build has never heard of', 'System']) {
        expect(pushChangesDealTasks(wire), isFalse, reason: '$wire');
      }
    });
  });

  group('the list the app keeps (DealTasks)', () {
    late FakeTaskReads reads;
    late FakeDealStore store;
    late DealTasks tasks;
    late int heard;

    setUp(() {
      reads = FakeTaskReads();
      store = FakeDealStore();
      tasks = DealTasks(reads.read, store);
      heard = 0;
      tasks.addListener(() => heard++);
    });

    test('a read fills it, and says so', () async {
      reads.next = dataOf(ask: <String>['d-1']);
      await tasks.refresh();
      expect(tasks.data.toAnswer.single.dealId, 'd-1');
      expect(heard, 1);
    });

    test('a read that fails keeps what was drawn and says nothing', () async {
      reads.next = dataOf(ask: <String>['d-1']);
      await tasks.refresh();
      reads.fails = const ApiException(0, 'network');
      await tasks.refresh();
      expect(tasks.data.toAnswer.single.dealId, 'd-1');
      expect(heard, 1, reason: 'nothing to tell');
    });

    test('a slow read never lands over a newer one', () async {
      reads.gated = true;
      final Future<void> slow = tasks.refresh();
      final Future<void> fast = tasks.refresh();
      reads.gates[1].complete(dataOf(ask: <String>['new']));
      await fast;
      reads.gates[0].complete(dataOf(ask: <String>['old']));
      await slow;
      expect(tasks.data.toAnswer.single.dealId, 'new');
    });

    test('a read that comes back after a sign-out is dropped: the next account never inherits the deals', () async {
      reads.gated = true;
      final Future<void> inFlight = tasks.refresh();
      tasks.clear();
      reads.gates.single.complete(dataOf(ask: <String>['d-1']));
      await inFlight;
      expect(tasks.data.isEmpty, isTrue);
    });

    test('clear empties it at once', () async {
      reads.next = dataOf(ask: <String>['d-1'], rate: <String>['d-2']);
      await tasks.refresh();
      tasks.clear();
      expect(tasks.data.isEmpty, isTrue);
      expect(tasks.busy, isNull);
    });

    group('«نعم» and «لا»', () {
      setUp(() async {
        reads.next = dataOf(ask: <String>['d-1', 'd-2']);
        await tasks.refresh();
        reads.asked = 0;
      });

      test('yes goes to the deal asked about, leaves the banner at once, and the lists are read again', () async {
        reads.gated = true;
        final String? said = await tasks.answer('d-1', accept: true);
        expect(said, isNull);
        expect(store.calls, <String>['answer d-1 true']);
        expect(<String>[for (final DealTask t in tasks.data.toAnswer) t.dealId], <String>['d-2'], reason: 'gone before the read comes back');
        expect(reads.asked, 1, reason: 'one read after the call');
        expect(tasks.busy, isNull);
      });

      test('a read that was out before the call began never puts the row back over the answer', () async {
        reads.gated = true;
        final Future<void> older = tasks.refresh(); // sent while the row was still there
        expect(await tasks.answer('d-1', accept: true), isNull);
        reads.gates[0].complete(dataOf(ask: <String>['d-1', 'd-2'])); // lands late
        await older;
        expect(<String>[for (final DealTask t in tasks.data.toAnswer) t.dealId], <String>['d-2'], reason: 'the answer outranks a read that left before it');
        reads.gates[1].complete(dataOf(ask: <String>['d-2'])); // the read after the call
        await settle();
        expect(<String>[for (final DealTask t in tasks.data.toAnswer) t.dealId], <String>['d-2']);
      });

      test('no goes as a refusal', () async {
        expect(await tasks.answer('d-2', accept: false), isNull);
        expect(store.calls, <String>['answer d-2 false']);
      });

      test('accepting brings the deal back in the other list, to be rated: the read after the call says so', () async {
        reads.next = dataOf(ask: <String>['d-2'], rate: <String>['d-1']);
        await tasks.answer('d-1', accept: true);
        await settle();
        expect(<String>[for (final DealTask t in tasks.data.toAnswer) t.dealId], <String>['d-2']);
        expect(<String>[for (final DealTask t in tasks.data.toRate) t.dealId], <String>['d-1']);
      });

      test('while a call is on its way the buttons wait (busy) and a second tap sends nothing', () async {
        store.gate = Completer<Deal>();
        final Future<String?> first = tasks.answer('d-1', accept: true);
        expect(tasks.busy, 'd-1');
        expect(await tasks.answer('d-2', accept: true), isNull);
        expect(await tasks.rate('d-1', 5, ''), isNull);
        expect(store.calls, <String>['answer d-1 true'], reason: 'one call only');
        store.gate!.complete(dealOf('d-1'));
        expect(await first, isNull);
        expect(tasks.busy, isNull);
      });

      test('a refusal is said in the strip\'s own words; the row stays until the server says otherwise, and the lists are read again', () async {
        store.fails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'deal_settled'});
        reads.next = dataOf(ask: <String>['d-2']); // what the server holds now: d-1 was settled elsewhere
        final String? said = await tasks.answer('d-1', accept: true);
        expect(said, 'سبق الرد على هذا الطلب');
        expect(tasks.busy, isNull);
        expect(reads.asked, 1);
        expect(<String>[for (final DealTask t in tasks.data.toAnswer) t.dealId], <String>['d-1', 'd-2'], reason: 'not taken out on a refusal');
        await settle();
        expect(<String>[for (final DealTask t in tasks.data.toAnswer) t.dealId], <String>['d-2'], reason: 'the read after it follows the server');
      });

      test('a deal the list no longer holds is not answered: nothing is sent, the person is told, and the lists are read again', () async {
        final String? said = await tasks.answer('d-9', accept: true);
        expect(said, kDealTaskGone);
        expect(store.calls, isEmpty);
        expect(reads.asked, 1);
      });

      test('a deal that is a rating, not a question, is not answered', () async {
        reads.next = dataOf(ask: <String>['d-1'], rate: <String>['r-1']);
        await tasks.refresh();
        expect(await tasks.answer('r-1', accept: true), kDealTaskGone);
        expect(store.calls, isEmpty);
      });
    });

    group('«قيّم»', () {
      setUp(() async {
        reads.next = dataOf(ask: <String>['d-1'], rate: <String>['r-1', 'r-2']);
        await tasks.refresh();
        reads.asked = 0;
      });

      test('the rating goes to the deal the sheet was opened for, with the stars and the words, and the row leaves the banner', () async {
        reads.next = dataOf(ask: <String>['d-1'], rate: <String>['r-2']);
        expect(await tasks.rate('r-1', 4, 'تعامل راقٍ'), isNull);
        expect(store.calls, <String>['review r-1 4.0 تعامل راقٍ']);
        expect(<String>[for (final DealTask t in tasks.data.toRate) t.dealId], <String>['r-2']);
        expect(reads.asked, 1);
      });

      test('a deal the banner no longer lists is not rated, even if another is first now: nothing is sent and the person is told', () async {
        reads.next = dataOf(rate: <String>['r-2']);
        await tasks.refresh();
        reads.asked = 0;
        expect(await tasks.rate('r-1', 5, ''), kDealTaskGone);
        expect(store.calls, isEmpty, reason: 'not to r-1, and not to r-2 either');
        expect(reads.asked, 1, reason: 'the lists are read again, so a closed sheet never ends in silence with a stale row');
      });

      test('a question is not a rating', () async {
        expect(await tasks.rate('d-1', 5, ''), kDealTaskGone);
        expect(store.calls, isEmpty);
      });

      test('a refusal is said and the lists are read again', () async {
        store.fails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_rated'});
        expect(await tasks.rate('r-1', 5, ''), 'سبق تقييم هذا العقار، ولا يمكن تقييمه مرة أخرى');
        expect(reads.asked, 1);
      });

      test('a refusal about a GOOD is said in the good\'s words (S-G2), and about a property in the property\'s', () async {
        reads.next = DealTasksData(toRate: <DealTask>[
          DealTask(dealId: 'g-1', thing: DealThing.good, title: 'خلاطة', threadId: 'c-1', at: DateTime.utc(2026, 11, 12)),
          taskOf('r-1'),
        ]);
        await tasks.refresh();
        store.fails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_rated'});
        expect(await tasks.rate('g-1', 5, ''), 'سبق تقييم هذه السلعة، ولا يمكن تقييمها مرة أخرى');
        expect(await tasks.rate('r-1', 5, ''), 'سبق تقييم هذا العقار، ولا يمكن تقييمه مرة أخرى');
      });
    });

    group('the shared one, for the places that must never fail', () {
      tearDown(() => DealTasks.shared = null);

      test('refreshShared and clearShared reach the replaced list and never throw', () async {
        DealTasks.shared = tasks;
        reads.next = dataOf(ask: <String>['d-1']);
        DealTasks.refreshShared();
        await settle();
        expect(tasks.data.toAnswer.single.dealId, 'd-1');
        DealTasks.clearShared();
        expect(tasks.data.isEmpty, isTrue);
      });

      test('a list whose read throws, or one that cannot be built, is survived', () async {
        DealTasks.shared = DealTasks(() => throw StateError('no secure storage'), store);
        DealTasks.refreshShared();
        await settle();
        DealTasks.clearShared();
      });
    });
  });

  group('over the API (DealTasks.api)', () {
    test('it reads GET /me/deal-tasks signed, and answers and rates through the strip\'s own routes', () async {
      final List<http.Request> seen = <http.Request>[];
      final ApiClient client = ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1',
        build: '34',
        platform: 'android',
        tokens: MemoryTokenStore(Tokens(
            accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
        client: MockClient((http.Request r) async {
          seen.add(r);
          if (r.url.path.endsWith('/me/deal-tasks')) {
            return http.Response('{"toAnswer":[{"dealId":"d-1","kind":"property","title":"شقة","threadId":"t-1","at":"2026-11-12T10:00:00Z"}],"toRate":[]}', 200,
                headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
          }
          return http.Response(
              '{"deal":{"id":"d-1","propertyId":"a-1","propertyTitle":"شقة","state":"confirmed","mine":"taker","proposedAt":"2026-11-12T10:00:00Z"}}', 200,
              headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
        }),
      );
      final DealTasks tasks = DealTasks.api(client);
      await tasks.refresh();
      expect(seen.first.method, 'GET');
      expect(seen.first.url.path, '/api/v1/me/deal-tasks');
      expect(seen.first.headers['authorization'], 'Bearer acc');
      expect(tasks.data.toAnswer.single.dealId, 'd-1');
      expect(await tasks.answer('d-1', accept: true), isNull);
      final http.Request answer = seen.firstWhere((http.Request r) => r.url.path.endsWith('/deals/d-1/answer'));
      expect(answer.method, 'POST');
      expect(answer.body, '{"accept":true}');
    });
  });
}
