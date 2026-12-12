// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// COMPLAINTS-INTAKE: the complainant's side of the register on the API — Q1 file, Q2 track,
// Q3 respond, Q4 appeal, Q5 withdraw, Q6 evidence (backend/api/src/complaint-routes.ts) — where
// the app posted to the Cloud Functions on every build.
import 'dart:async';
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
import 'package:real_state/data/riyadh_time.dart';
import 'package:real_state/ui/pages/complaints_page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _base = 'http://api.test/api/v1';
const String _phone = '0552160053';
const String _other = '0559020008';
const String _caseNo = 'MK-2026-000201';
const String _filed = 'MK-2026-000202';
const String _registered = '2026-11-01T10:05:00.000Z';
const String _due = '2026-11-08T10:05:00.000Z';

const String _rateLimited = 'تجاوزت الحد المسموح من الطلبات. برجاء المحاولة لاحقًا أو الاتصال بنا.';
const String _uploadFailed = 'تعذر رفع المستند. برجاء المحاولة مرة أخرى.';
const String _evidenceDown = 'تعذر رفع المرفقات حاليًا. شكواك مقيدة، ويمكنك إرفاق المستند لاحقًا من متابعة الشكوى.';
const String _generic = 'تعذر إتمام الطلب، برجاء المحاولة مرة أخرى';
const String _offline = 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت';
/// Q3 and Q5's case_closed: the register's own sentence, which offers the appeal.
const String _closedRegister = 'هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.';
/// Q6a's case_closed: the evidence door refuses only a case that cannot be appealed (0278), so it
/// offers none (rev11's words on the site, relayed by main2).
const String _takesNoFiles = 'هذه الشكوى مغلقة ولم تعد تقبل مستندات.';
const String _notFound = 'لا توجد شكوى بهذا الرقم مقيدة على هذا الجوال. تأكد من رقم '
    'القيد ومن أنك تستخدم نفس الجوال الذي قدمت به الشكوى.';

http.Response _ok(Map<String, dynamic> body) => http.Response(jsonEncode(body), 200, headers: _json);

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// A case as Q2–Q5 and Q6b answer it (core's `TrackedComplaint`). [slots] is the register's own
/// remainder (`slotsLeft`, 0353): five less the files listed unless a test holds a place a dead PUT kept.
Map<String, dynamic> _tracked({
  int evidence = 0,
  int? slots,
  String caseNumber = _caseNo,
  String registered = _registered,
  String due = _due,
  String status = 'received',
  bool canRespond = false,
  bool canWithdraw = true,
}) =>
    <String, dynamic>{
      'caseNumber': caseNumber, 'registeredAt': registered, 'dueAt': due, 'closedAt': null, 'status': status,
      'statusLabel': 'x', 'category': 'ad', 'categoryLabel': 'x', 'subject': 'إعلان بسعر غير صحيح',
      'details': 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن', 'reference': '', 'lastAction': 'none',
      'actionLabel': 'x', 'resolutionNote': '', 'resolvedAt': null, 'appealCount': 0, 'processingLabel': 'يومان',
      'processingMinutes': 0, 'overdue': false, 'paused': false, 'metSla': null, 'canRespond': canRespond,
      'canWithdraw': canWithdraw, 'canAppeal': false,
      'timeline': <Map<String, dynamic>>[
        <String, dynamic>{'status': 'received', 'statusLabel': 'x', 'action': 'none', 'actionLabel': 'x', 'actor': 'platform', 'at': registered, 'note': ''},
      ],
      'evidence': <Map<String, dynamic>>[
        for (int i = 1; i <= evidence; i++) <String, dynamic>{'name': 'مستند-$i.jpg', 'at': registered},
      ],
      'slotsLeft': slots ?? ComplaintLimits.maxEvidenceFiles - evidence,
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

/// Bytes that begin as each type does: the page reads the type from them (INTAKE F-4).
final Uint8List _png = Uint8List.fromList(<int>[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...List<int>.filled(56, 7)]);
/// The pick as it is: a widget test has no platform plugin to re-encode with, and what these tests hold is what
/// happens to the bytes the cleaner answers. The cleaning itself is held by «THE CAMERA'S METADATA NEVER GOES».
Future<Uint8List?> _asPicked(Uint8List bytes) async => bytes;

final Uint8List _jpeg = Uint8List.fromList(<int>[0xFF, 0xD8, 0xFF, 0xE1, ...List<int>.filled(60, 7)]);
final Uint8List _webp = Uint8List.fromList(<int>[...'RIFF'.codeUnits, 56, 0, 0, 0, ...'WEBP'.codeUnits, ...List<int>.filled(52, 7)]);
final Uint8List _gif = Uint8List.fromList(<int>[...'GIF89a'.codeUnits, ...List<int>.filled(58, 7)]);
/// A RIFF file that is not WebP (a WAVE sound): the four bytes at 8 decide, not the RIFF in front.
final Uint8List _wave = Uint8List.fromList(<int>[...'RIFF'.codeUnits, 56, 0, 0, 0, ...'WAVE'.codeUnits, ...List<int>.filled(52, 7)]);

Future<ComplaintApiResult> _file(ComplaintsApi api, {String email = '', String againstPhone = '', String reference = ''}) =>
    api.submit(
      name: 'مشتكي التجربة',
      phone: _phone,
      email: email,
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

/// The type is chosen by a tap, as a person chooses it: the form starts with none (item 45), and this file used to file on
/// the one it started with, which is how a tap that never arrived went unseen (test/complaints_category_pick_test.dart taps each).
Future<void> _fillAndFile(WidgetTester tester, {ComplaintCategory category = ComplaintCategory.ad}) async {
  await tester.enterText(_fieldUnder('الاسم'), 'مشتكي التجربة');
  // After the name: tapping the card scrolls it to the top of the page, and a lazy list unbuilds what is far above it.
  await _tap(tester, find.byKey(ValueKey<String>('complaint-category-${category.key}')));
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
        // No `nationalId` at all (legal issue 34): the form asks for none, and the body does not carry the key.
        'name': 'مشتكي التجربة', 'phone': _phone, 'email': null, 'category': 'ad',
        'subject': 'إعلان بسعر غير صحيح', 'details': 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن',
        'againstPhone': null, 'reference': null, 'source': 'app',
      });

      await _file(api, email: 'a@b.sa', againstPhone: '0559020008', reference: 'رقم الترخيص 7');
      expect(<Object?>[s.body(1)['email'], s.body(1)['againstPhone'], s.body(1)['reference'], s.body(1).containsKey('nationalId')],
          <Object?>['a@b.sa', '0559020008', 'رقم الترخيص 7', false]);
    });

    test('Q1 refusals are said by their code, and a refusal the form should have stopped in the generic words', () async {
      final List<(int, String, String?, String)> cases = <(int, String, String?, String)>[
        (400, 'invalid_phone', null, 'رقم الجوال غير صحيح'),
        (400, 'invalid_category', null, 'برجاء اختيار نوع الشكوى'),
        // The two national-id refusals are gone with the field (legal issue 34): the server sends neither, and a code the app
        // has no sentence for is said in the generic words.
        (400, 'invalid_national_id', null, _generic),
        (503, 'not_configured', 'national_id', _generic),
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
        ('/complaints/respond', 409, 'case_closed', _closedRegister),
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

    test('Q6: a PUT the store refuses or cannot be reached on is said as the upload failing — never the complainant\'s own '
        'network (INTAKE F-5: Q6a has just answered) — and Q6b is never asked', () async {
      for (final (http.Response Function(http.Request) store, String words) in <(http.Response Function(http.Request), String)>[
        ((_) => http.Response('denied', 403), _uploadFailed),
        ((_) => throw http.ClientException('down'), _uploadFailed),
      ]) {
        final _Server s = _Server(<String, http.Response Function(http.Request)>{'/complaints/evidence': _signed}, store: store);
        final ComplaintApiResult r = await s.client().attach(
            caseNumber: _caseNo, phone: _phone, evidence: ComplaintEvidence(name: 'عقد.png', contentType: 'image/png', bytes: _png));
        expect(<Object?>[r.success, r.message, s.paths], <Object?>[false, words, <String>['/complaints/evidence']]);
      }
    });

    test('Q6: a PUT that never ends is given up at the signature\'s own life, and said as the upload failing', () async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints/evidence': (http.Request r) {
          final Map<String, dynamic> answer = jsonDecode(_signed(r).body) as Map<String, dynamic>;
          (answer['upload'] as Map<String, dynamic>)['expiresInSeconds'] = 1;
          return _ok(answer);
        },
      });
      final ComplaintsApi api = ComplaintsApi(
        ApiClient(baseUrl: _base, client: MockClient((http.Request r) async {
          s.api.add(r);
          return s.routes[r.url.path.replaceFirst('/api/v1', '')]!(r);
        })),
        store: MockClient((_) => Completer<http.Response>().future),
      );
      final Stopwatch clock = Stopwatch()..start();
      final ComplaintApiResult r = await api.attach(
          caseNumber: _caseNo, phone: _phone, evidence: ComplaintEvidence(name: 'عقد.png', contentType: 'image/png', bytes: _png));
      expect(<Object?>[r.success, r.message, s.paths], <Object?>[false, _uploadFailed, <String>['/complaints/evidence']]);
      expect(clock.elapsed, lessThan(const Duration(seconds: 30)),
          reason: 'bounded by expiresInSeconds (1 s), not by the sixty-second upload timeout');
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
        ('/complaints/evidence', _refusal(409, 'case_closed'), _takesNoFiles),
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

  test('THE TYPE a picked image is signed for is read from its BYTES, not its name (INTAKE F-4: the picker re-encodes and '
      'keeps the name), and the name sent says the same type', () {
    expect(<Uint8List>[_jpeg, _png, _webp, _gif, _wave, Uint8List(2)].map(ComplaintsPage.imageTypeOf).toList(),
        <String?>['image/jpeg', 'image/png', 'image/webp', null, null, null]);
    expect(<String>[
      ComplaintsPage.evidenceName('scaled_29.png', 'image/jpeg'),
      ComplaintsPage.evidenceName('scaled_3.webp', 'image/jpeg'),
      ComplaintsPage.evidenceName('عقد.JPEG', 'image/jpeg'),
      ComplaintsPage.evidenceName('عقد.PNG', 'image/png'),
      ComplaintsPage.evidenceName('عقد.jpg', 'image/webp'),
      ComplaintsPage.evidenceName('عقد', 'image/png'),
      ComplaintsPage.evidenceName('.png', 'image/jpeg'),
    ], <String>['scaled_29.jpg', 'scaled_3.jpg', 'عقد.JPEG', 'عقد.PNG', 'عقد.webp', 'عقد.png', '.png.jpg']);
  });

  test('THE COUNT a case takes is the register\'s own remainder, slotsLeft (INTAKE F-5; 0353): a whole number from 0 to 5 '
      'is taken as said, whatever the list holds; anything else falls back to five less the files listed', () {
    TrackedComplaint withSlots(Object? slots, {int evidence = 1}) {
      final Map<String, dynamic> raw = _tracked(evidence: evidence)..remove('slotsLeft');
      if (slots != #absent) raw['slotsLeft'] = slots;
      return TrackedComplaint.fromJson(raw);
    }

    expect(<Object?>[withSlots(2).slotsLeft, withSlots(2).evidenceLeft], <Object?>[2, 2],
        reason: 'one listed and two held by uploads still able to finish');
    expect(withSlots(0).evidenceLeft, 0);
    expect(withSlots(5, evidence: 0).evidenceLeft, 5);
    for (final Object? bad in <Object?>[#absent, null, -1, 6, 2.5, '2']) {
      expect(<Object?>[withSlots(bad).slotsLeft, withSlots(bad).evidenceLeft], <Object?>[null, 4], reason: '$bad');
    }
    expect(withSlots(#absent, evidence: 7).evidenceLeft, 0, reason: 'never below nothing');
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
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_jpeg, path: '/picked/عقد.jpg')));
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
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_png, path: '/picked/عقد.png')));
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

    // INTAKE F-3. The page can hold two cases: the receipt of the case just filed, and a case looked up by
    // number. Each attach button sends ITS case's number and phone, and Q6b's answer goes only into the
    // case it names. The red arm: both on the page, under different phones, attaching on the one not set last.
    Map<String, http.Response Function(http.Request)> twoCases() => <String, http.Response Function(http.Request)>{
          '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _filed, 'registeredAt': _registered, 'dueAt': _due}),
          '/complaints/track': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1)}),
          '/complaints/evidence': _signed,
          '/complaints/evidence/complete': (http.Request r) {
            final String which = (jsonDecode(r.body) as Map<String, dynamic>)['caseNumber'] as String;
            return _ok(<String, dynamic>{
              'complaint': which == _caseNo
                  ? _tracked(evidence: ComplaintLimits.maxEvidenceFiles)
                  : _tracked(caseNumber: _filed, evidence: 1),
            });
          },
        };

    Future<void> fileThenTrackUnderAnother(WidgetTester tester) async {
      await _fillAndFile(tester);
      await _toastsOut(tester);
      await _tap(tester, find.text('متابعة شكوى'));
      await tester.enterText(_fieldUnder('رقم قيد الشكوى'), _caseNo);
      await tester.enterText(_fieldUnder('رقم الجوال'), _other);
      await _tap(tester, find.text('عرض حالة الشكوى'));
    }

    testWidgets('A TRACKED CASE under another phone, with a receipt on the page: attach sends the tracked case\'s number and '
        'the phone it was FOUND under, and the receipt\'s count is untouched', (WidgetTester tester) async {
      final _Server s = _Server(twoCases());
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_png, path: '/picked/عقد.png')));
      await fileThenTrackUnderAnother(tester);
      // The phone field edited after the lookup: the case on screen is still the one found under _other.
      await tester.enterText(_fieldUnder('رقم الجوال'), '0552160054');
      await tester.pumpAndSettle();

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(s.paths, <String>['/complaints', '/complaints/track', '/complaints/evidence', '/complaints/evidence/complete']);
      expect(<Object?>[s.body(2)['caseNumber'], s.body(2)['phone'], s.body(3)['caseNumber'], s.body(3)['phone']],
          <Object?>[_caseNo, _other, _caseNo, _other],
          reason: 'sent with the receipt\'s phone, the register answers not_found for the case on screen');
      expect(find.text('بلغت الحد الأقصى للمرفقات (${ComplaintLimits.maxEvidenceFiles}).'), findsOneWidget,
          reason: 'the tracked case took its own answer');
      await _toastsOut(tester);

      await _tap(tester, find.text('تقديم شكوى'));
      expect(find.text(_filed), findsOneWidget);
      expect(find.text('صور حتى 4 ميجابايت · ${ComplaintLimits.maxEvidenceFiles} متبقية'), findsOneWidget,
          reason: 'the receipt counted another case\'s files: the database holds none for it');
    });

    testWidgets('THE RECEIPT, with a case tracked under another phone on the page: attach sends the receipt\'s number and the '
        'phone it was FILED under, and the tracked case stays the one looked up', (WidgetTester tester) async {
      final _Server s = _Server(twoCases());
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_png, path: '/picked/عقد.png')));
      await fileThenTrackUnderAnother(tester);
      await _tap(tester, find.text('تقديم شكوى'));

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(<Object?>[s.body(2)['caseNumber'], s.body(2)['phone'], s.body(3)['phone']], <Object?>[_filed, _phone, _phone]);
      expect(find.text('صور حتى 4 ميجابايت · ${ComplaintLimits.maxEvidenceFiles - 1} متبقية'), findsOneWidget);
      await _toastsOut(tester);

      await _tap(tester, find.text('متابعة شكوى'));
      expect(find.text(_filed), findsNothing, reason: 'the receipt\'s case was drawn over the case looked up');
      expect(find.text('مستند-1.jpg'), findsOneWidget);
    });

    testWidgets('THE COUNT on a tracked case is the register\'s (INTAKE F-5): «متبقية» from slotsLeft, where a dead PUT holds '
        'a place no list shows; a refused upload asks Q2 ONCE with the case\'s own number and phone, and draws its count',
        (WidgetTester tester) async {
      final List<int> slots = <int>[2, 1, 0];
      bool full = false;
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints/track': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1, slots: slots.removeAt(0))}),
        '/complaints/evidence': (http.Request r) => full ? _refusal(400, 'too_many_files') : _signed(r),
      }, store: (_) => http.Response('denied', 403));
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_png, path: '/picked/عقد.png')));
      await _tap(tester, find.text('متابعة شكوى'));
      await tester.enterText(_fieldUnder('رقم قيد الشكوى'), _caseNo);
      await tester.enterText(_fieldUnder('رقم الجوال'), _other);
      await _tap(tester, find.text('عرض حالة الشكوى'));
      await tester.enterText(_fieldUnder('رقم الجوال'), '0552160054');
      await tester.pumpAndSettle();
      expect(find.text('صور حتى 4 ميجابايت · 2 متبقية'), findsOneWidget, reason: 'one listed: five less the list says 4');

      // The store refuses the PUT: the place is held, and the register says so.
      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(find.text(_uploadFailed), findsOneWidget);
      expect(s.paths, <String>['/complaints/track', '/complaints/evidence', '/complaints/track']);
      expect(<Object?>[s.body(2)['caseNumber'], s.body(2)['phone']], <Object?>[_caseNo, _other]);
      expect(find.text('صور حتى 4 ميجابايت · 1 متبقية'), findsOneWidget);
      await _toastsOut(tester);

      // The door refuses: no place left, and the button goes.
      full = true;
      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(s.paths, <String>['/complaints/track', '/complaints/evidence', '/complaints/track', '/complaints/evidence', '/complaints/track']);
      expect(find.text('بلغت الحد الأقصى للمرفقات (${ComplaintLimits.maxEvidenceFiles}).'), findsOneWidget);
      expect(find.text('إرفاق صورة مستند'), findsNothing);
      await _toastsOut(tester);
    });

    testWidgets('THE COUNT on the receipt is the register\'s too: a refused upload asks Q2 with the receipt\'s number and the '
        'phone it was filed under; a Q2 that fails leaves the count and says only the refusal', (WidgetTester tester) async {
      final List<http.Response> again = <http.Response>[
        _refusal(429, 'rate_limited'),
        _ok(<String, dynamic>{'complaint': _tracked(caseNumber: _filed, slots: 3)}),
      ];
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _filed, 'registeredAt': _registered, 'dueAt': _due}),
        '/complaints/track': (_) => again.removeAt(0),
        '/complaints/evidence': _signed,
      }, store: (_) => throw http.ClientException('down'));
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_jpeg, path: '/picked/عقد.jpg')));
      await _fillAndFile(tester);
      await _toastsOut(tester);
      expect(find.text('صور حتى 4 ميجابايت · ${ComplaintLimits.maxEvidenceFiles} متبقية'), findsOneWidget);

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(find.text(_uploadFailed), findsOneWidget);
      expect(find.text(_rateLimited), findsNothing, reason: 'the second question is not the complainant\'s to read');
      expect(find.text('صور حتى 4 ميجابايت · ${ComplaintLimits.maxEvidenceFiles} متبقية'), findsOneWidget);
      await _toastsOut(tester);

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(s.paths, <String>['/complaints', '/complaints/evidence', '/complaints/track', '/complaints/evidence', '/complaints/track']);
      expect(<Object?>[s.body(4)['caseNumber'], s.body(4)['phone']], <Object?>[_filed, _phone]);
      expect(find.text('صور حتى 4 ميجابايت · 3 متبقية'), findsOneWidget);
      await _toastsOut(tester);
    });

    testWidgets('A CLOSED CASE the evidence door refuses (Q6a 409 case_closed: withdrawn, or past its appeal window) keeps '
        'the door\'s own sentence where its uploader stood, after Q2 redraws it closed; the sentence offers no appeal',
        (WidgetTester tester) async {
      final List<Map<String, dynamic>> answers = <Map<String, dynamic>>[
        _tracked(),
        _tracked(status: 'withdrawn', canWithdraw: false),
      ];
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints/track': (_) => _ok(<String, dynamic>{'complaint': answers.removeAt(0)}),
        '/complaints/evidence': (_) => _refusal(409, 'case_closed'),
      });
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_png, path: '/picked/عقد.png')));
      await _tap(tester, find.text('متابعة شكوى'));
      await tester.enterText(_fieldUnder('رقم قيد الشكوى'), _caseNo);
      await tester.enterText(_fieldUnder('رقم الجوال'), _phone);
      await _tap(tester, find.text('عرض حالة الشكوى'));
      expect(find.text('إرفاق صورة مستند'), findsOneWidget, reason: 'drawn while the case was open');

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(s.paths, <String>['/complaints/track', '/complaints/evidence', '/complaints/track']);
      await _toastsOut(tester);
      expect(find.text(_takesNoFiles), findsOneWidget, reason: 'where the uploader stood, after the toast is gone');
      expect(find.text('إرفاق صورة مستند'), findsNothing);
      expect(find.textContaining('يمكنك التظلم'), findsNothing);
      expect(find.textContaining('سُحبت هذه الشكوى بطلبك وأُغلقت.'), findsOneWidget, reason: 'Q2 redrew the case closed');
    });

    testWidgets('THE RECEIPT of a case the evidence door refuses as closed: the sentence replaces its uploader, though Q2\'s '
        'slotsLeft still counts five places', (WidgetTester tester) async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _filed, 'registeredAt': _registered, 'dueAt': _due}),
        '/complaints/track': (_) => _ok(<String, dynamic>{
              'complaint': _tracked(caseNumber: _filed, status: 'withdrawn', canWithdraw: false),
            }),
        '/complaints/evidence': (_) => _refusal(409, 'case_closed'),
      });
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(_jpeg, path: '/picked/عقد.jpg')));
      await _fillAndFile(tester);
      await _toastsOut(tester);

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(s.paths, <String>['/complaints', '/complaints/evidence', '/complaints/track']);
      await _toastsOut(tester);
      expect(find.text(_takesNoFiles), findsOneWidget);
      expect(find.text('إرفاق صورة مستند'), findsNothing);
      expect(find.text('صور حتى 4 ميجابايت · ${ComplaintLimits.maxEvidenceFiles} متبقية'), findsNothing);
      expect(find.textContaining('يمكنك التظلم'), findsNothing);
    });

    testWidgets('A RE-ENCODED PICK (JPEG bytes under the picker\'s .png name) is signed and listed as JPEG; bytes that are none '
        'of the register\'s images are refused here, and nothing is signed', (WidgetTester tester) async {
      Uint8List picked = _jpeg;
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _caseNo, 'registeredAt': _registered, 'dueAt': _due}),
        '/complaints/evidence': _signed,
        '/complaints/evidence/complete': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1)}),
      });
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client(), cleanImage: _asPicked, pickImage: () async => XFile.fromData(picked, path: '/picked/scaled_29.png')));
      await _fillAndFile(tester);
      await _toastsOut(tester);

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(<Object?>[s.body(1)['contentType'], s.body(1)['name']], <Object?>['image/jpeg', 'scaled_29.jpg']);
      expect(s.store.single.headers['content-type'], 'image/png',
          reason: 'the store is sent the headers Q6a signed; this fake signs image/png whatever it is asked');
      await _toastsOut(tester);

      picked = _gif;
      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(find.text('نوع الملف غير مدعوم — استخدم صورة أو ملف PDF'), findsOneWidget);
      expect(s.paths, <String>['/complaints', '/complaints/evidence', '/complaints/evidence/complete'], reason: 'nothing signed for it');
      await _toastsOut(tester);
    });

    testWidgets('THE CAMERA\'S METADATA NEVER GOES (privacy lane, 7 Dec 2026): what is signed and PUT is what the cleaner made '
        'of the pick, and a pick it cannot clean is refused with nothing signed', (WidgetTester tester) async {
      Uint8List? cleaned = _png;
      final List<Uint8List> asked = <Uint8List>[];
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _caseNo, 'registeredAt': _registered, 'dueAt': _due}),
        '/complaints/evidence': _signed,
        '/complaints/evidence/complete': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1)}),
      });
      await _pump(
          tester,
          ComplaintsPage(
              phone: _phone,
              api: s.client(),
              pickImage: () async => XFile.fromData(_jpeg, path: '/picked/عقد.jpg'),
              cleanImage: (Uint8List b) async {
                asked.add(b);
                return cleaned;
              }));
      await _fillAndFile(tester);
      await _toastsOut(tester);

      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(asked, <Uint8List>[_jpeg], reason: 'the cleaner is handed the picked bytes');
      expect(<Object?>[s.body(1)['contentType'], s.body(1)['bytes']], <Object?>['image/png', _png.length],
          reason: 'the type and the size signed are the cleaned bytes\', not the pick\'s');
      expect(s.store.single.bodyBytes, _png, reason: 'the bytes PUT are the cleaned ones');
      await _toastsOut(tester);

      cleaned = null;
      await _tap(tester, find.text('إرفاق صورة مستند'));
      expect(find.text('نوع الملف غير مدعوم — استخدم صورة أو ملف PDF'), findsOneWidget);
      expect(s.paths, <String>['/complaints', '/complaints/evidence', '/complaints/evidence/complete'], reason: 'nothing signed for it');
      expect(s.store.length, 1, reason: 'and nothing PUT');
      await _toastsOut(tester);
    });

    testWidgets('EVERY DATE is Riyadh\'s wall clock (INTAKE F-1): a stamp at 22:30Z is 01:30 the NEXT day, on the receipt and '
        'on the tracked case — its date, its documents and its timeline', (WidgetTester tester) async {
      const String late = '2026-11-01T22:30:00.000Z';
      const String dueLate = '2026-11-08T21:30:00.000Z';
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _caseNo, 'registeredAt': late, 'dueAt': dueLate}),
        '/complaints/track': (_) => _ok(<String, dynamic>{'complaint': _tracked(evidence: 1, registered: late, due: dueLate)}),
      });
      expect(<String>[riyadhMinute(late), riyadhDay(dueLate)], <String>['2026-11-02 01:30', '2026-11-09']);
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client()));
      await _fillAndFile(tester);
      expect(find.text('2026-11-02 01:30'), findsOneWidget);
      expect(find.text('2026-11-09'), findsOneWidget);
      await _toastsOut(tester);

      await _tap(tester, find.text('متابعة الشكوى'));
      expect(find.text('2026-11-02 01:30'), findsNWidgets(3), reason: 'تاريخ القيد, the document, the timeline stage');
      expect(find.text('2026-11-09'), findsOneWidget);
      expect(find.textContaining('2026-11-01'), findsNothing, reason: 'the UTC day, cut by position');
      expect(find.textContaining('T22'), findsNothing);
    });

    testWidgets('A GUEST\'s form and lookup start empty (INTAKE O-1): the home page hands the word guest as the phone',
        (WidgetTester tester) async {
      await _pump(tester, ComplaintsPage(phone: 'guest', api: _Server(<String, http.Response Function(http.Request)>{}).client()));
      expect(tester.widget<TextField>(_fieldUnder('رقم الجوال')).controller!.text, '');
      await _tap(tester, find.text('متابعة شكوى'));
      expect(tester.widget<TextField>(_fieldUnder('رقم الجوال')).controller!.text, '');
    });

    testWidgets('A REPLY says the clock resumed only where it had stopped; a WITHDRAWN case is never told its appeal window '
        'ran out (INTAKE O-2)', (WidgetTester tester) async {
      String status = 'inReview';
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints/track': (_) => _ok(<String, dynamic>{
              'complaint': _tracked(status: status, canRespond: status != 'withdrawn', canWithdraw: status != 'withdrawn'),
            }),
        '/complaints/respond': (_) => _ok(<String, dynamic>{'complaint': _tracked(status: 'inReview', canRespond: true)}),
      });
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client()));
      await _tap(tester, find.text('متابعة شكوى'));
      await tester.enterText(_fieldUnder('رقم قيد الشكوى'), _caseNo);

      for (final (String from, String said) in <(String, String)>[
        ('inReview', 'وصلنا ردك وسُجل في سجل الشكوى.'),
        ('awaitingComplainant', 'وصلنا ردك وسُجل في سجل الشكوى، واستؤنفت مدة المعالجة.'),
      ]) {
        status = from;
        await tester.enterText(_fieldUnder('رقم الجوال'), _phone);
        await _tap(tester, find.text('عرض حالة الشكوى'));
        // The phone field edited after the lookup: the reply goes under the phone the case was FOUND under (INTAKE F-3).
        await tester.enterText(_fieldUnder('رقم الجوال'), '0552160054');
        await tester.pumpAndSettle();
        if (from == 'inReview') await _tap(tester, find.text('إضافة إيضاح'));
        await tester.enterText(_fieldUnder('ردك أو الإيضاح المطلوب'), 'هذا ردي على طلب الإيضاح');
        await _tap(tester, find.text('إرسال'));
        expect(find.text(said), findsOneWidget, reason: from);
        expect(s.body(s.paths.lastIndexOf('/complaints/respond'))['phone'], _phone,
            reason: 'sent under the edited field, the register answers not_found for the case on screen');
      }

      status = 'withdrawn';
      await _tap(tester, find.text('عرض حالة الشكوى'));
      expect(find.textContaining('سُحبت هذه الشكوى بطلبك وأُغلقت.'), findsOneWidget);
      expect(find.textContaining('انتهت مهلة التظلم'), findsNothing);
    });

    testWidgets('NO SMS IS PROMISED anywhere a complainant or a moderator reads (owner, 5 Nov: the new backend sends none)',
        (WidgetTester tester) async {
      final _Server s = _Server(<String, http.Response Function(http.Request)>{
        '/complaints': (_) => _ok(<String, dynamic>{'caseNumber': _caseNo, 'registeredAt': _registered, 'dueAt': _due}),
      });
      // Every spelling the copy used: «تصلك رسالة بهما على جوالك», «في رسالة على جوالك», «ويصله في رسالة على جواله».
      final RegExp sms = RegExp('رسالة[^.،]{0,20}جوال');
      await _pump(tester, ComplaintsPage(phone: _phone, api: s.client()));
      expect(find.textContaining(sms), findsNothing, reason: 'the form and the procedure');
      await _fillAndFile(tester);
      expect(find.textContaining(sms), findsNothing, reason: 'the receipt');
      expect(find.textContaining('انسخه أو احفظ صورة لهذه الشاشة، فلا نرسله في رسالة.'), findsOneWidget);
      await _toastsOut(tester);

      final List<String> published = <String>[
        for (final ComplaintProcedureStep step in complaintProcedure) step.body,
        for (final ComplaintPolicySection section in complaintPolicy) ...section.body,
        File('lib/ui/pages/complaint_queue_api_page.dart').readAsStringSync(),
      ];
      expect(published.where(sms.hasMatch), isEmpty);
      expect(<String>['تصلك رسالة بهما على جوالك', 'في رسالة على جوالك', 'ويصله في رسالة على جواله'].where(sms.hasMatch).length, 3,
          reason: 'the pattern finds each sentence the copy carried');
    });
  });
}
