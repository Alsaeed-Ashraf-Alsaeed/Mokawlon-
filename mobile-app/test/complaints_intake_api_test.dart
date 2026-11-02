// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// COMPLAINTS-INTAKE: the complainant's side of the register on the API — Q1 file, Q2 track,
// Q3 respond, Q4 appeal, Q5 withdraw, Q6 evidence (backend/api/src/complaint-routes.ts) — where
// the app posted to the Cloud Functions on every build.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image_picker/image_picker.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/complaints_api.dart';
import 'package:real_state/data/models/complaint.dart';
import 'package:real_state/ui/pages/complaints_page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _base = 'http://api.test/api/v1';
const String _phone = '0552160053';
const String _caseNo = 'MK-2026-000201';
const String _registered = '2026-11-01T10:05:00.000Z';
const String _due = '2026-11-08T10:05:00.000Z';

const String _rateLimited = 'تجاوزت الحد المسموح من الطلبات. برجاء المحاولة لاحقاً أو الاتصال بنا.';
const String _uploadFailed = 'تعذر رفع المستند. برجاء المحاولة مرة أخرى.';
const String _evidenceDown = 'تعذر رفع المرفقات حالياً. شكواك مقيدة، ويمكنك إرفاق المستند لاحقاً من متابعة الشكوى.';
const String _generic = 'تعذر إتمام الطلب، برجاء المحاولة مرة أخرى';
const String _offline = 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت';
const String _notFound = 'لا توجد شكوى بهذا الرقم مقيدة على هذا الجوال. تأكد من رقم '
    'القيد ومن أنك تستخدم نفس الجوال الذي قدمت به الشكوى.';

http.Response _ok(Map<String, dynamic> body) => http.Response(jsonEncode(body), 200, headers: _json);

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// A case as Q2–Q5 and Q6b answer it (core's `TrackedComplaint`).
Map<String, dynamic> _tracked({int evidence = 0}) => <String, dynamic>{
      'caseNumber': _caseNo, 'registeredAt': _registered, 'dueAt': _due, 'closedAt': null, 'status': 'received',
      'statusLabel': 'x', 'category': 'ad', 'categoryLabel': 'x', 'subject': 'إعلان بسعر غير صحيح',
      'details': 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن', 'reference': '', 'lastAction': 'none',
      'actionLabel': 'x', 'resolutionNote': '', 'resolvedAt': null, 'appealCount': 0, 'processingLabel': 'يومان',
      'processingMinutes': 0, 'overdue': false, 'paused': false, 'metSla': null, 'canRespond': false,
      'canWithdraw': true, 'canAppeal': false,
      'timeline': <Map<String, dynamic>>[
        <String, dynamic>{'status': 'received', 'statusLabel': 'x', 'action': 'none', 'actionLabel': 'x', 'actor': 'platform', 'at': _registered, 'note': ''},
      ],
      'evidence': <Map<String, dynamic>>[
        for (int i = 1; i <= evidence; i++) <String, dynamic>{'name': 'مستند-$i.jpg', 'at': _registered},
      ],
    };

/// The API and the object store, each answering by path and recording every request.
class _Server {
  _Server(this.routes, {http.Response Function(http.Request)? store}) : _store = store ?? ((_) => http.Response('', 200));

  final Map<String, http.Response Function(http.Request)> routes;
  final http.Response Function(http.Request) _store;
  final List<http.Request> api = <http.Request>[];
  final List<http.Request> store = <http.Request>[];

  /// The routes asked, without the prefix, in order.
  List<String> get paths => api.map((http.Request r) => r.url.path.replaceFirst('/api/v1', '')).toList();

  Map<String, dynamic> body(int i) => jsonDecode(api[i].body) as Map<String, dynamic>;

  ComplaintsApi client() => ComplaintsApi(
        ApiClient(
          baseUrl: _base,
          client: MockClient((http.Request r) async {
            api.add(r);
            final http.Response Function(http.Request)? answer = routes[r.url.path.replaceFirst('/api/v1', '')];
            return answer == null ? _refusal(404, 'not_found') : answer(r);
          }),
        ),
        store: MockClient((http.Request r) async {
          store.add(r);
          return _store(r);
        }),
      );
}

/// Q6a's answer: an ordinal and a PUT signed for the store.
http.Response _signed(http.Request _) => _ok(<String, dynamic>{
      'ordinal': 3,
      'upload': <String, dynamic>{
        'url': 'https://store.test/complaints/$_caseNo/3.png?sig=abc',
        'headers': <String, String>{'Content-Type': 'image/png', 'x-amz-meta-case': _caseNo},
        'expiresInSeconds': 300,
      },
    });

final Uint8List _png = Uint8List.fromList(List<int>.generate(64, (int i) => i));

Future<ComplaintApiResult> _file(ComplaintsApi api, {String email = '', String nationalId = '', String againstPhone = '', String reference = ''}) =>
    api.submit(
      name: 'مشتكي التجربة',
      phone: _phone,
      email: email,
      nationalId: nationalId,
      category: ComplaintCategory.ad,
      subject: 'إعلان بسعر غير صحيح',
      details: 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن',
      againstPhone: againstPhone,
      reference: reference,
    );

/// The app's Arabic font, as complaints_goldens_test.dart loads it: the test font draws every glyph
/// a full square, and a case number beside its status overflows in squares where Arabic fits.
Future<void> _loadArabicFont() async {
  final ByteData data = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync().buffer.asUint8List());
  for (final String family in <String>['font', 'Roboto']) {
    final FontLoader loader = FontLoader(family)..addFont(Future<ByteData>.value(data));
    await loader.load();
  }
}

/// Tall enough that the whole form and the whole case are built: the page is one long lazy scroll.
Future<void> _pump(WidgetTester tester, Widget child) async {
  await _loadArabicFont();
  tester.view.physicalSize = const Size(400 * 3, 15000);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: child),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

/// The text field under [label] (a required field's label carries ` *`).
Finder _fieldUnder(String label) {
  final Finder text = find.byWidgetPredicate((Widget w) => w is Text && (w.data == label || w.data == '$label *'));
  return find.descendant(of: find.ancestor(of: text, matching: find.byType(Column)).first, matching: find.byType(TextField));
}

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pumpAndSettle();
  await tester.tap(f);
  await tester.pumpAndSettle();
}

Future<void> _fillAndFile(WidgetTester tester) async {
  await tester.enterText(_fieldUnder('الاسم'), 'مشتكي التجربة');
  await tester.enterText(_fieldUnder('الموضوع'), 'إعلان بسعر غير صحيح');
  await tester.enterText(_fieldUnder('تفاصيل الشكوى'), 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن');
  await _tap(tester, find.text('إرسال الشكوى وقيدها'));
}

/// Lets the four-second toasts run out, so no timer outlives the test.
Future<void> _toastsOut(WidgetTester tester) async {
  await tester.pump(const Duration(seconds: 5));
  await tester.pumpAndSettle();
}

void main() {
  group('ComplaintsApi on the register (Q1–Q6)', () {
    test('Q1 files the form unsigned, an empty optional field as null, and answers the register\'s number and dates', () async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _caseNo, 'registeredAt': _registered, 'dueAt': _due}),
      });
      final ComplaintsApi api = s.client();

      final ComplaintApiResult r = await _file(api);
      expect(<Object?>[r.success, r.caseNumber, r.createdAt, r.dueAt], <Object?>[true, _caseNo, _registered, _due]);
      expect(s.api.single.method, 'POST');
      expect(s.paths, <String>['/complaints']);
      expect(s.api.single.headers.keys.map((String k) => k.toLowerCase()), isNot(contains('authorization')));
      expect(s.body(0), <String, dynamic>{
        'name': 'مشتكي التجربة', 'phone': _phone, 'email': null, 'nationalId': null, 'category': 'ad',
        'subject': 'إعلان بسعر غير صحيح', 'details': 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن',
        'againstPhone': null, 'reference': null, 'source': 'app',
      });

      await _file(api, email: 'a@b.sa', nationalId: '1000000001', againstPhone: '0559020008', reference: 'رقم الترخيص 7');
      expect(<Object?>[s.body(1)['email'], s.body(1)['nationalId'], s.body(1)['againstPhone'], s.body(1)['reference']],
          <Object?>['a@b.sa', '1000000001', '0559020008', 'رقم الترخيص 7']);
    });

    test('Q1 refusals are said by their code, and a refusal the form should have stopped in the generic words', () async {
      final List<(int, String, String?, String)> cases = <(int, String, String?, String)>[
        (400, 'invalid_phone', null, 'رقم الجوال غير صحيح'),
        (400, 'invalid_category', null, 'برجاء اختيار نوع الشكوى'),
        (400, 'invalid_national_id', null, 'رقم الهوية غير صحيح — عشرة أرقام تبدأ بـ 1 أو 2'),
        (503, 'not_configured', 'national_id', 'تعذر تسجيل رقم الهوية حالياً. يمكنك تقديم الشكوى بدونه، أو المحاولة لاحقاً.'),
        (503, 'not_configured', null, _generic),
        (429, 'rate_limited', null, _rateLimited),
        (400, 'bad_request', null, _generic),
      ];
      for (final (int status, String code, String? reason, String words) in cases) {
        final _Server s = _Server(<String, http.Response Function(http.Request)>{'/complaints': (_) => _refusal(status, code, reason)});
        final ComplaintApiResult r = await _file(s.client());
        expect(<Object?>[r.success, r.message], <Object?>[false, words], reason: '$status $code $reason');
      }

      final ComplaintsApi offline = ComplaintsApi(ApiClient(baseUrl: _base, client: MockClient((_) async => throw http.ClientException('down'))));
      expect((await _file(offline)).message, _offline);
    });

    test('Q2–Q5 post the pair to their own route, a withdrawal\'s empty reason as null, and answer the case', () async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        for (final String p in <String>['/complaints/track', '/complaints/respond', '/complaints/appeal', '/complaints/withdraw'])
          p: (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 2)}),
      });
      final ComplaintsApi api = s.client();

      final ComplaintApiResult found = await api.track(caseNumber: _caseNo, phone: _phone);
      expect(found.success, isTrue);
      final TrackedComplaint c = found.complaint!;
      expect(<Object?>[c.caseNumber, c.createdAt, c.dueAt, c.closedAt, c.status, c.evidence.length, c.timeline.length, c.canWithdraw],
          <Object?>[_caseNo, _registered, _due, '', ComplaintStatus.received, 2, 1, true]);

      await api.respond(caseNumber: _caseNo, phone: _phone, message: 'هذا ردي على طلب الإيضاح');
      await api.appeal(caseNumber: _caseNo, phone: _phone, reason: 'لم تُعالج الشكوى كما ينبغي');
      await api.withdraw(caseNumber: _caseNo, phone: _phone, reason: '');
      expect(s.paths, <String>['/complaints/track', '/complaints/respond', '/complaints/appeal', '/complaints/withdraw']);
      expect(s.body(0), <String, dynamic>{'caseNumber': _caseNo, 'phone': _phone});
      expect(s.body(1), <String, dynamic>{'caseNumber': _caseNo, 'phone': _phone, 'message': 'هذا ردي على طلب الإيضاح'});
      expect(s.body(2), <String, dynamic>{'caseNumber': _caseNo, 'phone': _phone, 'reason': 'لم تُعالج الشكوى كما ينبغي'});
      expect(s.body(3), <String, dynamic>{'caseNumber': _caseNo, 'phone': _phone, 'reason': null});
    });

    test('Q2–Q5 refusals are said by their code', () async {
      final List<(String, int, String, String)> cases = <(String, int, String, String)>[
        ('/complaints/track', 404, 'not_found', _notFound),
        ('/complaints/track', 429, 'rate_limited', _rateLimited),
        ('/complaints/respond', 409, 'case_closed', 'هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.'),
        ('/complaints/respond', 400, 'invalid_message', 'برجاء كتابة ردك'),
        ('/complaints/appeal', 409, 'appeal_closed',
            'انتهت مهلة التظلم على هذه الشكوى، أو أنها ليست في حالة تقبل التظلم. يمكنك تقديم شكوى جديدة.'),
      ];
      for (final (String path, int status, String code, String words) in cases) {
        final _Server s = _Server(<String, http.Response Function(http.Request)>{path: (_) => _refusal(status, code)});
        final ComplaintsApi api = s.client();
        final ComplaintApiResult r = switch (path) {
          '/complaints/respond' => await api.respond(caseNumber: _caseNo, phone: _phone, message: 'هذا ردي على طلب الإيضاح'),
          '/complaints/appeal' => await api.appeal(caseNumber: _caseNo, phone: _phone, reason: 'لم تُعالج الشكوى كما ينبغي'),
          _ => await api.track(caseNumber: _caseNo, phone: _phone),
        };
        expect(<Object?>[r.success, r.message], <Object?>[false, words], reason: '$path $code');
      }
    });

    test('Q6 signs, PUTs the bytes to the signed address with its headers, completes the ordinal, and answers the case', () async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints/evidence': _signed,
        '/complaints/evidence/complete': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1)}),
      });

      final ComplaintApiResult r = await s.client().attach(
          caseNumber: _caseNo, phone: _phone, evidence: ComplaintEvidence(name: 'عقد.png', contentType: 'image/png', bytes: _png));

      expect(<Object?>[r.success, r.complaint?.evidence.length], <Object?>[true, 1]);
      expect(s.paths, <String>['/complaints/evidence', '/complaints/evidence/complete']);
      expect(s.body(0), <String, dynamic>{'caseNumber': _caseNo, 'phone': _phone, 'name': 'عقد.png', 'contentType': 'image/png', 'bytes': 64});
      expect(s.body(1), <String, dynamic>{'caseNumber': _caseNo, 'phone': _phone, 'ordinal': 3});
      final http.Request put = s.store.single;
      expect(<Object?>[put.method, put.url.toString(), put.headers['content-type'], put.headers['x-amz-meta-case'], put.bodyBytes],
          <Object?>['PUT', 'https://store.test/complaints/$_caseNo/3.png?sig=abc', 'image/png', _caseNo, _png]);
    });

    test('Q6: a PUT the store refuses or never answers is said, and Q6b is never asked', () async {
      for (final (http.Response Function(http.Request) store, String words) in <(http.Response Function(http.Request), String)>[
        ((_) => http.Response('denied', 403), _uploadFailed),
        ((_) => throw http.ClientException('down'), _offline),
      ]) {
        final _Server s = _Server(<String, http.Response Function(http.Request)>{'/complaints/evidence': _signed}, store: store);
        final ComplaintApiResult r = await s.client().attach(
            caseNumber: _caseNo, phone: _phone, evidence: ComplaintEvidence(name: 'عقد.png', contentType: 'image/png', bytes: _png));
        expect(<Object?>[r.success, r.message, s.paths], <Object?>[false, words, <String>['/complaints/evidence']]);
      }
    });

    test('Q6: a Q6a answer whose ordinal is not a whole number is refused in the generic words, and nothing is PUT or completed', () async {
      for (final Object? ordinal in <Object?>['3', 3.5, null]) {
        final _Server s = _Server(<String, http.Response Function(http.Request)>{
          '/complaints/evidence': (http.Request r) {
            final Map<String, dynamic> answer = jsonDecode(_signed(r).body) as Map<String, dynamic>;
            return _ok(answer..['ordinal'] = ordinal);
          },
          '/complaints/evidence/complete': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1)}),
        });
        final ComplaintApiResult r = await s.client().attach(
            caseNumber: _caseNo, phone: _phone, evidence: ComplaintEvidence(name: 'عقد.png', contentType: 'image/png', bytes: _png));
        expect(<Object?>[r.success, r.errorCode, r.message, s.paths, s.store.length],
            <Object?>[false, 'bad_answer', _generic, <String>['/complaints/evidence'], 0],
            reason: 'ordinal $ordinal');
      }
    });

    test('Q6 refusals: at Q6a by their code or as the store\'s absence; at Q6b a file that never arrived, or the store\'s absence', () async {
      final List<(String, http.Response, String)> cases = <(String, http.Response, String)>[
        ('/complaints/evidence', _refusal(415, 'unsupported_type'), 'نوع الملف غير مدعوم — استخدم صورة أو ملف PDF'),
        ('/complaints/evidence', _refusal(409, 'too_many_files'), 'تجاوزت الحد المسموح من المرفقات'),
        ('/complaints/evidence', _refusal(409, 'case_closed'), 'هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.'),
        ('/complaints/evidence', _refusal(404, 'not_found'), _notFound),
        ('/complaints/evidence', _refusal(503, 'not_configured'), _evidenceDown),
        ('/complaints/evidence', _refusal(503, 'store_unavailable'), _evidenceDown),
        ('/complaints/evidence/complete', _refusal(409, 'conflict', 'nothing_uploaded'), _uploadFailed),
        ('/complaints/evidence/complete', _refusal(409, 'conflict', 'not_what_was_signed'), _uploadFailed),
        ('/complaints/evidence/complete', _refusal(503, 'store_unavailable'), _evidenceDown),
      ];
      for (final (String path, http.Response answer, String words) in cases) {
        final _Server s = _Server(<String, http.Response Function(http.Request)>{
          '/complaints/evidence': path == '/complaints/evidence' ? (_) => answer : _signed,
          '/complaints/evidence/complete': (_) => answer,
        });
        final ComplaintApiResult r = await s.client().attach(
            caseNumber: _caseNo, phone: _phone, evidence: ComplaintEvidence(name: 'عقد.png', contentType: 'image/png', bytes: _png));
        expect(<Object?>[r.success, r.message], <Object?>[false, words], reason: '$path ${answer.body}');
      }
    });
  });

  test('the type a picked image is signed for comes from the name the picker wrote', () {
    expect(<String>['عقد.PNG', 'عقد.webp', 'عقد.jpg', 'عقد'].map(ComplaintsPage.imageTypeOf).toList(),
        <String>['image/png', 'image/webp', 'image/jpeg', 'image/jpeg']);
  });

  group('ComplaintsPage on the register', () {
    testWidgets('filing draws the register\'s case number on the receipt', (WidgetTester tester) async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _caseNo, 'registeredAt': _registered, 'dueAt': _due}),
      });
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client()));
      await _fillAndFile(tester);

      expect(find.text(_caseNo), findsOneWidget);
      expect(s.paths, <String>['/complaints']);
      expect(s.body(0)['phone'], _phone);
      await _toastsOut(tester);
    });

    testWidgets('a refused filing says the register\'s sentence and draws no receipt', (WidgetTester tester) async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{'/complaints': (_) => _refusal(429, 'rate_limited')});
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client()));
      await _fillAndFile(tester);

      expect(find.text(_rateLimited), findsOneWidget);
      expect(find.text(_caseNo), findsNothing);
    });

    testWidgets('an attachment from the receipt counts toward the ceiling the register answers', (WidgetTester tester) async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _caseNo, 'registeredAt': _registered, 'dueAt': _due}),
        '/complaints/evidence': _signed,
        '/complaints/evidence/complete': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: ComplaintLimits.maxEvidenceFiles)}),
      });
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), pickImage: () async => XFile.fromData(_png, path: '/picked/عقد.jpg')));
      await _fillAndFile(tester);
      await _toastsOut(tester);
      expect(find.text('إرفاق صورة مستند'), findsOneWidget);

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(find.text('بلغت الحد الأقصى للمرفقات (${ComplaintLimits.maxEvidenceFiles}).'), findsOneWidget);
      expect(find.text('إرفاق صورة مستند'), findsNothing);
      expect(s.paths, <String>['/complaints', '/complaints/evidence', '/complaints/evidence/complete']);
      expect(<Object?>[s.body(1)['caseNumber'], s.body(1)['phone'], s.body(1)['contentType']], <Object?>[_caseNo, _phone, 'image/jpeg']);
      await _toastsOut(tester);

      // A second complaint is another case: its receipt counts from nothing.
      await _tap(tester, find.text('تقديم شكوى أخرى'));
      await _fillAndFile(tester);
      expect(find.text('إرفاق صورة مستند'), findsOneWidget);
      await _toastsOut(tester);
    });

    testWidgets('an attachment on a tracked case draws the case Q6b answers, with no second lookup', (WidgetTester tester) async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints/track': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1)}),
        '/complaints/evidence': _signed,
        '/complaints/evidence/complete': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 2)}),
      });
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), pickImage: () async => XFile.fromData(_png, path: '/picked/عقد.png')));
      await _tap(tester, find.text('متابعة شكوى'));
      // A different number from the filing form's: the case is tracked, and attached to, under the
      // phone typed HERE.
      await tester.enterText(_fieldUnder('رقم قيد الشكوى'), _caseNo);
      await tester.enterText(_fieldUnder('رقم الجوال'), '0559020008');
      await _tap(tester, find.text('عرض حالة الشكوى'));
      expect(find.text('مستند-1.jpg'), findsOneWidget);
      expect(find.text('مستند-2.jpg'), findsNothing);

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(find.text('مستند-2.jpg'), findsOneWidget);
      expect(s.paths, <String>['/complaints/track', '/complaints/evidence', '/complaints/evidence/complete']);
      expect(<Object?>[s.body(0)['phone'], s.body(1)['phone'], s.body(1)['contentType'], s.body(2)['phone']],
          <Object?>['0559020008', '0559020008', 'image/png', '0559020008']);
      await _toastsOut(tester);
    });
  });
}
