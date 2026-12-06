// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مسار العرض» for a moderator (offrw B2, push 4a; plan §13.1 B4 item 10, B2+B5 item 15, case 4.1; the API's
// `GET /admin/applications/:appId`, 0513): opened from the report card of an OFFER, read only, in the third person; it draws what
// the parties are never shown (a step a change and a change back left empty, what each field was before) and every message the
// contractor wrote. A report against anything else carries no such button. A refusal says its sentence; a push or a return reads
// it again quietly and a failed quiet read keeps what was shown. Every word expected is written out here.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/report_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/moderator_offer.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/moderator_offer_page.dart';
import 'package:real_state/ui/pages/report_queue_api_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _offer = '01a0c1d2-0000-7000-8000-00000000f001';
const String _report = '01a0c1d2-0000-7000-8000-00000000e001';

/// What the wire answers (quote-read-routes.ts's moderator read), every field the moderator's page reads.
Map<String, dynamic> _answer({List<Map<String, dynamic>>? changes, List<Map<String, dynamic>>? messages, bool deleted = false}) => <String, dynamic>{
      'quote': <String, dynamic>{
        'id': _offer, 'status': 'pending', 'price': 38000, 'filedAt': '2026-11-10T08:00:00.000Z',
        'contractor': <String, dynamic>{'id': 'c1', 'name': 'مقاول التجربة'},
      },
      'rounds': <Map<String, dynamic>>[
        <String, dynamic>{'ordinal': 1, 'byRole': 'customer', 'kind': 'counter', 'price': 35000, 'durationDays': 0, 'note': 'أقل قليلًا', 'at': '2026-11-11T08:00:00.000Z'},
        <String, dynamic>{'ordinal': 2, 'byRole': 'contractor', 'kind': 'counter', 'price': 38000, 'durationDays': 0, 'note': 'سعر جديد', 'at': '2026-11-12T08:00:00.000Z'},
        <String, dynamic>{'ordinal': 3, 'byRole': 'customer', 'kind': 'declined', 'price': 0, 'durationDays': 0, 'note': '', 'at': '2026-11-13T08:00:00.000Z'},
      ],
      'changes': changes ??
          <Map<String, dynamic>>[
            <String, dynamic>{
              'ordinal': 1, 'kind': 'details', 'changed': <String>['message'], 'price': null, 'startsOn': null, 'endsOn': null,
              'message': 'رسالة عرض محدثة وأوضح للعميل', 'warranty': null, 'at': '2026-11-11T12:00:00.000Z', 'before': <String, dynamic>{'message': 'رسالة أولى'}, 'void': false,
            },
            <String, dynamic>{
              'ordinal': 2, 'kind': 'details', 'changed': <String>['warranty'], 'price': null, 'startsOn': null, 'endsOn': null,
              'message': null, 'warranty': null, 'at': '2026-11-12T12:00:00.000Z', 'before': <String, dynamic>{'warranty': 'سنة'}, 'void': true,
            },
          ],
      'schedule': <dynamic>[],
      'messages': messages ??
          <Map<String, dynamic>>[
            <String, dynamic>{'ordinal': 1, 'message': 'رسالة عرض محدثة وأوضح للعميل', 'at': '2026-11-11T12:00:00.000Z'},
            <String, dynamic>{'ordinal': 2, 'message': 'رسالة ثالثة كانت ثم عادت', 'at': '2026-11-12T12:00:00.000Z'},
          ],
      'request': <String, dynamic>{'id': 'r1', 'slug': 'kitchen', 'status': 'open', 'deleted': deleted, 'customerId': 'u1', 'customerName': 'خالد القحطاني'},
    };

Map<String, dynamic> _reportRow({String kind = 'offer', String? contentId = _offer}) => <String, dynamic>{
      'id': _report, 'kind': kind, 'kindLabel': kind == 'offer' ? 'عرض سعر' : 'محادثة', 'reason': 'scam', 'reasonLabel': 'محاولة نصب أو احتيال',
      'details': 'يطلب خارج المنصة', 'contentId': contentId, 'contentKey': null, 'contentSummary': 'عرض مريب', 'filedAt': '2026-11-14T10:00:00.000Z',
      'status': 'pending', 'resolvedBy': null, 'resolvedAt': null, 'resolutionNote': '', 'tookDown': false, 'tookDownAt': null,
      'reporterId': null, 'reporterName': null, 'reportedId': null, 'reportedName': null,
      'openAgainstReported': 1, 'takedownAvailable': false, 'heldPhotos': <String>[], 'routed': false,
    };

class _Server {
  FutureOr<http.Response> Function() offerAnswer = () => http.Response(jsonEncode(_answer()), 200, headers: _json);
  List<Map<String, dynamic>> reports = <Map<String, dynamic>>[];
  final List<String> said = <String>[];
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      said.add('${req.method} $path');
      if (path.startsWith('/admin/applications/')) return offerAnswer();
      return http.Response(jsonEncode(<String, dynamic>{'items': reports, 'nextCursor': null}), 200, headers: _json);
    }),
  );
  late final ReportQueueApi api = ReportQueueApi(client);
}

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status, headers: _json);

Future<void> _settle(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

class _Moderator extends UsersCubit {
  _Moderator() : super();
}

Future<void> _pump(WidgetTester tester, Widget home, {double width = 400, double text = 1}) async {
  tester.view
    ..physicalSize = Size(width * 3, 2600 * 3)
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final _Moderator users = _Moderator();
  addTearDown(users.close);
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        builder: (BuildContext c, Widget? child) => MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(text)), child: child!),
        home: Directionality(textDirection: TextDirection.rtl, child: BlocProvider<UsersCubit>.value(value: users, child: home)),
      ),
    ),
  ));
  await _settle(tester);
}

Finder _k(String key) => find.byKey(ValueKey<String>(key));

String _words(WidgetTester tester, String key) =>
    tester.widgetList<Text>(find.descendant(of: _k(key), matching: find.byType(Text))).map((Text t) => t.data ?? '').join(' | ');

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('the client and the model', () {
    test('the read is GET /admin/applications/<id>, signed, and its answer is read whole', () async {
      final _Server s = _Server();
      final ModeratorOffer o = await s.api.offer(_offer);
      expect(s.said, <String>['GET /admin/applications/$_offer']);
      expect(<Object>[o.offerId, o.contractorName, o.customerName, o.projectStatus, o.projectDeleted, o.status, o.price, o.rounds.length, o.steps.length, o.messages.length],
          <Object>[_offer, 'مقاول التجربة', 'خالد القحطاني', 'open', false, 'pending', 38000, 3, 2, 2]);
      expect(o.steps[1].hidden, isTrue, reason: 'the void step is KEPT for a moderator');
      expect(o.steps[1].before, <String, dynamic>{'warranty': 'سنة'});
      expect(o.steps[0].message, 'رسالة عرض محدثة وأوضح للعميل');
    });

    test('a malformed answer is not an error: what cannot be read is left out', () {
      final ModeratorOffer o = ModeratorOffer.fromJson(<String, dynamic>{
        'quote': 'x', 'rounds': <Object?>[1, null, 'r'], 'changes': <Object?>[<String, dynamic>{'ordinal': 'a'}, 7, null],
        'messages': <Object?>[<String, dynamic>{'ordinal': 1}], 'request': 3,
      });
      expect(<Object>[o.rounds.length, o.steps.length, o.messages.length, o.contractorName, o.customerName], <Object>[0, 0, 0, '', '']);
    });

    test('a report row carries its kind and its content id; a row with none reads as empty', () {
      final QueuedReport r = QueuedReport.fromJson(_reportRow());
      expect(<String>[r.kind, r.contentId], <String>['offer', _offer]);
      final QueuedReport none = QueuedReport.fromJson(_reportRow(contentId: null));
      expect(none.contentId, '');
      expect(r.asRouted().contentId, _offer, reason: 'a copy of the row keeps both');
      expect(r.oneFewerOpen().kind, 'offer');
    });
  });

  group('the page', () {
    testWidgets('THE PATH, oldest first, in the third person: the sent offer, each round by who made it, each step, the hidden one flagged '
        'with what it was before', (WidgetTester tester) async {
      final _Server s = _Server();
      await _pump(tester, ModeratorOfferPage(offerId: _offer, queue: s.api));
      expect(find.text('مسار العرض'), findsOneWidget);
      expect(_words(tester, 'moderatorOfferHeader'), contains('المقاول: \u2068مقاول التجربة\u2069'));
      expect(_words(tester, 'moderatorOfferHeader'), contains('العميل: \u2068خالد القحطاني\u2069'));
      expect(_words(tester, 'moderatorOfferHeader'), contains('السعر الحالي 38,000 ريال'));
      expect(_words(tester, 'moderatorOfferHeader'), contains('بانتظار الرد'), reason: 'a pending offer waits for the customer');
      expect(_words(tester, 'moderatorOfferHeader'), isNot(contains('قيد المراجعة')),
          reason: '«قيد المراجعة» read, to a moderator, as «waiting for moderation» (B-L-6)');
      final List<String> order = <String>[
        'moderatorEvent-sent', 'moderatorEvent-round-1', 'moderatorEvent-step-1', 'moderatorEvent-round-2', 'moderatorEvent-step-2', 'moderatorEvent-round-3',
      ];
      final List<double> tops = <double>[for (final String k in order) tester.getTopLeft(_k(k)).dy];
      expect(<double>[...tops]..sort(), tops, reason: 'drawn in the order the moments say: $order');
      expect(_words(tester, 'moderatorEvent-sent'), contains('أُرسل العرض'));
      expect(_words(tester, 'moderatorEvent-round-1'), contains('اقترح العميل سعرًا: 35,000 ريال'));
      expect(_words(tester, 'moderatorEvent-round-1'), contains('الرسالة: أقل قليلًا'));
      expect(_words(tester, 'moderatorEvent-round-2'), contains('اقترح المقاول سعرًا: 38,000 ريال'));
      expect(_words(tester, 'moderatorEvent-round-3'), contains('رفض العميل السعر المقترح'));
      expect(_words(tester, 'moderatorEvent-step-1'), contains('حدّث المقاول التفاصيل: الرسالة'));
      expect(_words(tester, 'moderatorEvent-step-1'), contains('الرسالة: رسالة عرض محدثة وأوضح للعميل'));
      expect(_words(tester, 'moderatorEvent-step-1'), contains('كان الرسالة: رسالة أولى'));
      expect(_words(tester, 'moderatorEvent-step-2'), contains('خطوة مخفية عن الطرفين'));
      expect(_words(tester, 'moderatorEvent-step-2'), contains('تغيّر ثم عاد: الضمان'));
      expect(_words(tester, 'moderatorEvent-step-2'), contains('كان الضمان: سنة'));
    });

    testWidgets('EVERY MESSAGE the contractor wrote is listed in order, the one a change back hid too; none says so', (WidgetTester tester) async {
      final _Server s = _Server();
      await _pump(tester, ModeratorOfferPage(offerId: _offer, queue: s.api));
      expect(find.text('رسائل المقاول في العرض'), findsOneWidget);
      expect(_words(tester, 'moderatorMessage-1'), contains('رسالة عرض محدثة وأوضح للعميل'));
      expect(_words(tester, 'moderatorMessage-2'), contains('رسالة ثالثة كانت ثم عادت'));
      s.offerAnswer = () => http.Response(jsonEncode(_answer(messages: <Map<String, dynamic>>[], changes: <Map<String, dynamic>>[])), 200, headers: _json);
      await tester.pumpWidget(const SizedBox()); // the same tree pumped again would keep the first page's State
      await _pump(tester, ModeratorOfferPage(offerId: _offer, queue: s.api));
      expect(_k('moderatorNoMessages'), findsOneWidget);
      expect(find.text('لم يكتب المقاول رسالة جديدة بعد إرسال العرض'), findsOneWidget);
    });

    testWidgets('IT IS READ ONLY: no button of any kind over a loaded offer, and a deleted project is said', (WidgetTester tester) async {
      final _Server s = _Server();
      s.offerAnswer = () => http.Response(jsonEncode(_answer(deleted: true)), 200, headers: _json);
      await _pump(tester, ModeratorOfferPage(offerId: _offer, queue: s.api));
      for (final Type t in <Type>[ElevatedButton, OutlinedButton, TextButton, IconButton, InkWell, Checkbox, Switch, TextField]) {
        expect(find.descendant(of: _k('moderatorOfferList'), matching: find.byType(t)), findsNothing, reason: '$t');
      }
      expect(_words(tester, 'moderatorOfferHeader'), contains('المشروع محذوف'));
    });

    testWidgets('A REFUSAL says its sentence by code: 403 forbidden (not stepped up), 404, a server error the generic line; Retry reads again',
        (WidgetTester tester) async {
      final _Server s = _Server();
      s.offerAnswer = () => _refusal(403, 'forbidden', 'not_elevated');
      await _pump(tester, ModeratorOfferPage(offerId: _offer, queue: s.api));
      expect(_k('moderatorOfferError'), findsOneWidget);
      expect(tester.widget<Text>(_k('moderatorOfferError')).data, apiMessage(const ApiException(403, 'forbidden', extra: <String, dynamic>{'reason': 'not_elevated'})));
      s.offerAnswer = () => _refusal(404, 'not_found');
      await tester.tap(_k('moderatorOfferRetry'));
      await _settle(tester);
      expect(tester.widget<Text>(_k('moderatorOfferError')).data, kApiMessages['not_found']);
      s.offerAnswer = () => http.Response(jsonEncode(_answer()), 200, headers: _json);
      await tester.tap(_k('moderatorOfferRetry'));
      await _settle(tester);
      expect(_k('moderatorOfferError'), findsNothing);
      expect(_k('moderatorOfferHeader'), findsOneWidget);
    });

    testWidgets('A PUSH HEARD while it is shown reads it again, quietly: the page keeps what it showed if that read fails',
        (WidgetTester tester) async {
      final _Server s = _Server();
      await _pump(tester, ModeratorOfferPage(offerId: _offer, queue: s.api));
      expect(s.said.length, 1, reason: 'CONTROL: the first read');
      s.offerAnswer = () => http.Response(jsonEncode(_answer(messages: <Map<String, dynamic>>[
            <String, dynamic>{'ordinal': 1, 'message': 'رسالة واحدة فقط', 'at': '2026-11-11T12:00:00.000Z'},
          ])), 200, headers: _json);
      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(s.said.length, 2, reason: 'one more read');
      expect(_k('moderatorMessage-2'), findsNothing);
      expect(_words(tester, 'moderatorMessage-1'), contains('رسالة واحدة فقط'));
      s.offerAnswer = () => _refusal(500, 'internal');
      ShownPageNudge.pushHeard();
      await _settle(tester);
      expect(s.said.length, 3);
      expect(_k('moderatorOfferError'), findsNothing, reason: 'a quiet read that fails shows no error over what is there');
      expect(_words(tester, 'moderatorMessage-1'), contains('رسالة واحدة فقط'));
    });

    for (final double text in <double>[1.0, 1.3]) {
      for (final double width in <double>[320, 360]) {
        testWidgets('IT FITS at width ${width.toInt()} and text ×$text', (WidgetTester tester) async {
          final _Server s = _Server();
          await _pump(tester, ModeratorOfferPage(offerId: _offer, queue: s.api), width: width, text: text);
          expect(_k('moderatorEvent-step-2'), findsOneWidget);
          expect(tester.takeException(), isNull, reason: 'no overflow');
          for (final String k in <String>['moderatorOfferHeader', 'moderatorEvent-round-1', 'moderatorEvent-step-1', 'moderatorEvent-step-2', 'moderatorMessage-2']) {
            final Rect r = tester.getRect(_k(k));
            expect(r.left >= -0.5 && r.right <= width + 0.5, isTrue, reason: '$k inside the screen: $r');
          }
        });
      }
    }
  });

  group('the report card', () {
    Future<_Server> open(WidgetTester tester, Map<String, dynamic> row) async {
      final _Server s = _Server()..reports = <Map<String, dynamic>>[row];
      await _pump(tester, ReportQueueApiPage(queue: s.api));
      return s;
    }

    testWidgets('A REPORT AGAINST AN OFFER carries «عرض مسار العرض»; it opens the offer\'s path, read from the offer the report names',
        (WidgetTester tester) async {
      final _Server s = await open(tester, _reportRow());
      expect(find.text('عرض مسار العرض'), findsOneWidget);
      await tester.tap(_k('report-offer-$_report'));
      await _settle(tester);
      expect(find.byType(ModeratorOfferPage), findsOneWidget);
      expect(s.said.last, 'GET /admin/applications/$_offer');
      expect(_k('moderatorOfferHeader'), findsOneWidget);
    });

    testWidgets('a report against anything else, or an offer report with no address or one that is no id, carries none',
        (WidgetTester tester) async {
      for (final Map<String, dynamic> row in <Map<String, dynamic>>[
        _reportRow(kind: 'chatMessage'),
        _reportRow(contentId: null),
        _reportRow(contentId: 'not-an-id'),
        _reportRow(kind: 'chatMessage', contentId: _offer),
      ]) {
        await open(tester, row);
        expect(find.text('عرض الحساب'), findsNothing, reason: 'CONTROL: the card has no account, so it is the offer door alone that is absent');
        expect(find.text('عرض مسار العرض'), findsNothing, reason: '$row');
        await tester.pumpWidget(const SizedBox());
      }
    });
  });
}
