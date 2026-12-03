// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A contractor's verification (V1): the photograph goes up first as a PRIVATE upload — U1's
// `verification_doc`, one size — and P1 then files the ask naming it, so the photograph is
// required, as the site's form does. Each failure is said in its own words;
// the answer, not a guess, is what the card shows; and a rejection's note, which B1 does not
// carry, is read from P2 — only for a rejected contractor.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/uploads_api.dart';
import 'package:real_state/data/api/verification_api.dart';
import 'package:real_state/data/images/photo_ladder.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/verification_page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _id = '01a0c1d2-0000-7000-8000-00000000cd01';
const String _phone = '+966552160050';
const String _received = 'تم استلام طلبك وهو قيد المراجعة';

/// The full size the test decides, written to a real file; [asIs] hands back the pick itself.
class _Full implements PhotoCompressor {
  _Full(this.dir, {this.asIs = false});
  final Directory dir;
  final bool asIs;
  @override
  Future<CompressedImage> fullOnly(File source, {required String workTag}) async {
    if (asIs) return CompressedImage(source, 'jpeg', 'image/jpeg');
    return CompressedImage(File('${dir.path}/$workTag-full.webp')..writeAsBytesSync(Uint8List(40)..fillRange(0, 40, 0x5a)), 'webp', 'image/webp');
  }

  @override
  Future<LadderedPhoto> ladder(File source, {required String workTag}) => throw UnimplementedError('a document is one size');
}

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

http.Response _view(String status, String note) => http.Response(
    jsonEncode(<String, dynamic>{
      'status': status, 'note': note, 'document': 'commercialRegistration', 'documentNumber': '1010101010',
      'submittedAt': '2026-11-01T10:00:00.000Z', 'decidedAt': null, 'submissions': 1,
    }),
    200,
    headers: _json);

/// One API and one store, each answering what the test sets, and recording what was asked —
/// `METHOD path` for the API, the path for the store.
class _Rig {
  _Rig(Directory dir, {bool asIs = false}) : full = _Full(dir, asIs: asIs);
  final _Full full;
  final List<String> heard = <String>[];
  final List<http.Request> requests = <http.Request>[];
  http.Response Function()? sign;
  http.Response Function()? complete;
  http.Response Function() ask = () => _view('pending', _received);
  http.Response Function() mine = () => _view('rejected', 'رقم السجل التجاري يتكون من 10 أرقام');
  http.Response Function()? me;

  /// Holds the next `GET /me`'s answer, as it stood when the request came, until it completes: a read of «حسابي» out
  /// while the ask is answered. The GETs after it pass.
  Completer<void>? holdNextMe;

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      heard.add('${req.method} ${req.url.path.replaceFirst('/api/v1', '')}');
      requests.add(req);
      final String path = req.url.path;
      if (path.endsWith('/uploads/sign')) {
        if (sign != null) return sign!();
        final Map<String, dynamic> body = jsonDecode(req.body) as Map<String, dynamic>;
        return http.Response(jsonEncode(<String, dynamic>{
          'id': _id,
          'upload': <String, dynamic>{'url': 'https://store.test/private/verification/$_id?sig=x', 'headers': <String, dynamic>{'content-type': body['contentType']}},
        }), 200, headers: _json);
      }
      if (path.endsWith('/complete')) return complete?.call() ?? http.Response(jsonEncode(<String, dynamic>{'done': true, 'url': null}), 200, headers: _json);
      if (path.endsWith('/me/verification') && req.method == 'PUT') return ask();
      if (path.endsWith('/me/verification') && req.method == 'GET') return mine();
      if (path.endsWith('/me')) {
        final http.Response answer = me!();
        final Completer<void>? hold = holdNextMe;
        holdNextMe = null;
        if (hold != null) await hold.future;
        return answer;
      }
      return _refusal(404, 'not_found');
    }),
  );
  late final VerificationApi api = VerificationApi(
    client,
    ApiPhotoUploads(
      UploadsApi(client, store: MockClient((http.Request req) async {
        heard.add('STORE ${req.url.path}');
        return http.Response('', 200);
      })),
      compressor: full,
    ),
  );
}

UserModel _contractor({String status = 'unverified', bool customer = false}) => UserModel.fromJson(<String, dynamic>{
      'phone': _phone, 'name': 'مقاول', 'wasCustomer': customer, 'verificationStatus': status,
    });

void main() {
  late Directory dir;
  setUp(() => dir = Directory.systemTemp.createTempSync('verification_api_test'));
  tearDown(() => dir.deleteSync(recursive: true));
  File picked() => File('${dir.path}/picked.jpg')..writeAsBytesSync(Uint8List(100));

  ({UsersCubit cubit, List<UserStates> states}) cubitOn(_Rig r, {UserModel? me}) {
    final UsersCubit cubit = UsersCubit()
      ..verificationApi = r.api
      ..currentUserModel = me ?? _contractor();
    final List<UserStates> states = <UserStates>[];
    cubit.stream.listen(states.add);
    addTearDown(cubit.close);
    return (cubit: cubit, states: states);
  }

  group('VerificationApi', () {
    test('THE DOCUMENT IS PRIVATE, one size: U1 asked for verification_doc with the bytes and no sizes, one PUT, U2 — an upload id', () async {
      final _Rig r = _Rig(dir);
      expect(await r.api.uploadDocument(picked()), _id);
      expect(r.heard, <String>['POST /uploads/sign', 'STORE /private/verification/$_id', 'POST /uploads/$_id/complete']);
      expect(jsonDecode(r.requests.first.body), <String, dynamic>{'kind': 'verification_doc', 'contentType': 'image/webp', 'bytes': 40});
    });

    test('THE ORIGINAL NEVER GOES — a pick the platform could not re-encode still carries what the camera wrote; nothing is sent', () async {
      final _Rig r = _Rig(dir, asIs: true);
      await expectLater(r.api.uploadDocument(picked()), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'unsupported_type')));
      expect(r.heard, isEmpty);
    });

    test('P1 is a signed PUT naming the document, the number and the upload; the answer is where the request stands', () async {
      final _Rig r = _Rig(dir);
      final MyVerification v = await r.api.submit(document: VerificationDocument.freelanceCertificate, documentNumber: '123456', uploadId: _id);
      expect(r.heard, <String>['PUT /me/verification']);
      expect(r.requests.single.headers['authorization'], 'Bearer acc');
      expect(jsonDecode(r.requests.single.body), <String, dynamic>{'document': 'freelanceCertificate', 'documentNumber': '123456', 'uploadId': _id});
      expect(<Object>[v.status, v.note], <Object>[VerificationStatus.pending, _received]);
    });

    test('P2: the request; none (404 not_found) is null; any other failure is thrown, never read as none', () async {
      final _Rig r = _Rig(dir);
      final MyVerification? v = await r.api.mine();
      expect(<Object?>[v?.status, v?.note], <Object?>[VerificationStatus.rejected, 'رقم السجل التجاري يتكون من 10 أرقام']);
      r.mine = () => _refusal(404, 'not_found');
      expect(await r.api.mine(), isNull);
      r.mine = () => _refusal(500, 'internal');
      await expectLater(r.api.mine(), throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', 500)));
      expect(r.heard, <String>['GET /me/verification', 'GET /me/verification', 'GET /me/verification']);
    });
  });

  group('the ask, through the cubit', () {
    test('NO PHOTOGRAPH, NO ASK: the site\'s sentence, and nothing is sent to either backend', () async {
      final _Rig r = _Rig(dir);
      final c = cubitOn(r);
      expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010'),
          'برجاء إرفاق صورة الوثيقة');
      expect(<Object>[r.heard], <Object>[<String>[]]);
      expect(c.cubit.currentUserModel!.verificationStatus, VerificationStatus.unverified);
    });

    test('A NUMBER THE RULES REFUSE, or a customer, is refused before anything is sent', () async {
      final _Rig r = _Rig(dir);
      final c = cubitOn(r);
      expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '123', documentPhoto: picked()),
          contains('10'));
      final c2 = cubitOn(r, me: _contractor(customer: true));
      expect(await c2.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
          'التوثيق متاح للمقاولين فقط');
      expect(r.heard, isEmpty);
    });

    test('ASKED: the photograph up first, then P1 naming it with the number in digits; the card shows the ANSWER — pending with the server\'s note', () async {
      final _Rig r = _Rig(dir);
      r.ask = () => _view('pending', 'ملاحظة الخادم');
      final c = cubitOn(r);
      expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010-1010 10', documentPhoto: picked()),
          isNull);
      expect(r.heard, <String>['POST /uploads/sign', 'STORE /private/verification/$_id', 'POST /uploads/$_id/complete', 'PUT /me/verification']);
      expect(jsonDecode(r.requests.last.body), <String, dynamic>{'document': 'commercialRegistration', 'documentNumber': '1010101010', 'uploadId': _id});
      final UserModel me = c.cubit.currentUserModel!;
      expect(<Object>[me.verificationStatus, me.verificationNote], <Object>[VerificationStatus.pending, 'ملاحظة الخادم']);
      await Future<void>.delayed(Duration.zero);
      expect(c.states.whereType<UserDataStates>().map((UserDataStates s) => s.userModel.verificationStatus), <VerificationStatus>[VerificationStatus.pending]);
    });

    test('REFUSED AT ONCE: an answer of rejected is the form\'s to say — its note — and the card shows it too', () async {
      final _Rig r = _Rig(dir);
      r.ask = () => _view('rejected', 'رقم الوثيقة غير صحيح');
      final c = cubitOn(r);
      expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
          'رقم الوثيقة غير صحيح');
      final UserModel me = c.cubit.currentUserModel!;
      expect(<Object>[me.verificationStatus, me.verificationNote], <Object>[VerificationStatus.rejected, 'رقم الوثيقة غير صحيح']);
    });

    test('AN UPLOAD THAT FAILED is said in the API\'s words for it, and P1 is never asked', () async {
      final Map<String, http.Response Function()> signs = <String, http.Response Function()>{
        'وصلت إلى الحد اليومي لرفع الصور، حاول غدًا': () => _refusal(429, 'daily_limit'),
        'رفع الصور غير متاح حاليًا، برجاء المحاولة لاحقا': () => _refusal(503, 'store_unavailable'),
        'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت': () => throw http.ClientException('offline'),
      };
      for (final MapEntry<String, http.Response Function()> s in signs.entries) {
        final _Rig r = _Rig(dir)..sign = s.value;
        final c = cubitOn(r);
        expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
            s.key);
        expect(r.heard, isNot(contains('PUT /me/verification')), reason: s.key);
        expect(c.cubit.currentUserModel!.verificationStatus, VerificationStatus.unverified);
      }
      final _Rig r = _Rig(dir)..complete = () => http.Response(jsonEncode(<String, dynamic>{'done': false}), 200, headers: _json);
      expect(await cubitOn(r).cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
          'تعذر رفع الصورة، برجاء المحاولة مرة أخرى');
      expect(r.heard, isNot(contains('PUT /me/verification')));
    });

    test('P1\'S REFUSALS are each their own sentence — by reason, a 403 included — and the card is left as it was', () async {
      final Map<String, http.Response Function()> asks = <String, http.Response Function()>{
        'التوثيق متاح للمقاولين فقط': () => _refusal(403, 'forbidden', 'not_a_contractor'),
        'تعذر رفع الصورة، برجاء المحاولة مرة أخرى': () => _refusal(409, 'conflict', 'nothing_uploaded'),
        'سبق إرسال هذه الصورة، أرفقها من جديد ثم أرسل الطلب': () => _refusal(409, 'conflict', 'duplicate_document'),
        'بلغت الحد الأقصى لعدد الوثائق المرسلة. تواصل مع الدعم.': () => _refusal(409, 'conflict', 'too_many_documents'),
        'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت': () => throw http.ClientException('offline'),
      };
      for (final MapEntry<String, http.Response Function()> a in asks.entries) {
        final _Rig r = _Rig(dir)..ask = a.value;
        final c = cubitOn(r, me: _contractor(status: 'rejected'));
        expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
            a.key);
        expect(c.cubit.currentUserModel!.verificationStatus, VerificationStatus.rejected, reason: a.key);
        await Future<void>.delayed(Duration.zero);
        expect(c.states, isEmpty, reason: a.key);
      }
    });
  });

  group('verified meanwhile (rev11\'s FR23 F-1)', () {
    http.Response meAs(String status) => http.Response(
        jsonEncode(<String, dynamic>{'id': 'a', 'phone': _phone, 'name': 'مقاول', 'role': 'contractor', 'verificationStatus': status}), 200,
        headers: _json);
    const String said = 'حسابك موثق بالفعل، لا حاجة لإرسال طلب جديد';

    test('P1\'S already_verified is the site\'s sentence, and the card takes /me — verified, the old note gone — so the form is not offered again', () async {
      final _Rig r = _Rig(dir)
        ..ask = (() => _refusal(409, 'conflict', 'already_verified'))
        ..me = () => meAs('verified');
      final c = cubitOn(r, me: _contractor(status: 'rejected')..verificationNote = 'رقم السجل التجاري يتكون من 10 أرقام');
      c.cubit.meApi = MeApi(r.client);
      expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
          said);
      expect(r.heard, contains('GET /me'));
      expect(c.cubit.currentUserModel!.verificationStatus, VerificationStatus.verified);
      expect(c.cubit.currentUserModel!.verificationNote, '');
      await Future<void>.delayed(Duration.zero);
      expect(c.states, isNotEmpty);
    });

    test('A /me THAT FAILS, or that does not say verified, still leaves the card verified, on P1\'s word', () async {
      for (final http.Response Function() me in <http.Response Function()>[() => _refusal(500, 'internal'), () => meAs('rejected')]) {
        final _Rig r = _Rig(dir)
          ..ask = (() => _refusal(409, 'conflict', 'already_verified'))
          ..me = me;
        final c = cubitOn(r, me: _contractor(status: 'rejected')..verificationNote = 'ملاحظة');
        c.cubit.meApi = MeApi(r.client);
        expect(await c.cubit.submitVerificationFromCubit(document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
            said);
        expect(r.heard, contains('GET /me'));
        expect(c.cubit.currentUserModel!.verificationStatus, VerificationStatus.verified);
        expect(c.cubit.currentUserModel!.verificationNote, '');
        await Future<void>.delayed(Duration.zero);
        expect(c.states, isNotEmpty);
      }
    });
  });

  group('«حسابي» read again while the ask is out (readMeAgain)', () {
    http.Response meSays(String status) => http.Response(
        jsonEncode(<String, dynamic>{'id': 'a', 'phone': _phone, 'name': 'مقاول', 'role': 'contractor', 'verificationStatus': status}), 200,
        headers: _json);

    /// The read of «حسابي», asked and on its way: B1 answered with the account as it stood, held until [hold] completes.
    Future<({UsersCubit cubit, Future<void> read})> readOut(_Rig r) async {
      final c = cubitOn(r, me: _contractor());
      c.cubit
        ..meApi = MeApi(r.client)
        ..phone = 'p-me';
      isGuestUser = false;
      final Future<void> read = c.cubit.readMeAgain();
      for (int i = 0; i < 100 && !r.heard.contains('GET /me'); i++) {
        await Future<void>.delayed(Duration.zero);
      }
      expect(r.heard, contains('GET /me'));
      return (cubit: c.cubit, read: read);
    }

    test('THE ASK WINS: a read answered before P1 landed is dropped, so the card says what P1 answered', () async {
      final Completer<void> hold = Completer<void>();
      final _Rig r = _Rig(dir)
        ..me = (() => meSays('unverified'))
        ..holdNextMe = hold;
      final ({UsersCubit cubit, Future<void> read}) out = await readOut(r);
      expect(
          await out.cubit.submitVerificationFromCubit(
              document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked()),
          isNull);
      expect(out.cubit.currentUserModel!.verificationStatus, VerificationStatus.pending);
      hold.complete();
      await out.read;
      expect(out.cubit.currentUserModel!.verificationStatus, VerificationStatus.pending,
          reason: 'the read said «unverified» from before the ask, and is dropped');
    });

    test('P1\'S already_verified WITH A /me THAT FAILS: the card stays verified, though a read from before lands after', () async {
      final Completer<void> hold = Completer<void>();
      int asked = 0;
      final _Rig r = _Rig(dir)
        ..ask = (() => _refusal(409, 'conflict', 'already_verified'))
        ..me = (() => ++asked == 1 ? meSays('unverified') : _refusal(500, 'internal'))
        ..holdNextMe = hold;
      final ({UsersCubit cubit, Future<void> read}) out = await readOut(r);
      await out.cubit.submitVerificationFromCubit(
          document: VerificationDocument.commercialRegistration, documentNumber: '1010101010', documentPhoto: picked());
      expect(asked, greaterThanOrEqualTo(2), reason: 'the ask\'s own /me was asked, and failed');
      expect(out.cubit.currentUserModel!.verificationStatus, VerificationStatus.verified);
      hold.complete();
      await out.read;
      expect(out.cubit.currentUserModel!.verificationStatus, VerificationStatus.verified,
          reason: 'the read said «unverified» from before the ask, and is dropped');
    });
  });

  group('the note, at the profile\'s load', () {
    Future<UserModel> load(_Rig r, String status, {String role = 'contractor'}) async {
      r.me = () => http.Response(
          jsonEncode(<String, dynamic>{'id': 'a', 'phone': _phone, 'name': 'مقاول', 'role': role, 'verificationStatus': status}), 200,
          headers: _json);
      isGuestUser = false;
      final UsersCubit cubit = UsersCubit()
        ..meApi = MeApi(r.client)
        ..verificationApi = r.api;
      addTearDown(cubit.close);
      return (await cubit.getCurrentUserData(_phone))!;
    }

    test('A REJECTED CONTRACTOR: B1 says rejected and not why, so P2 is read — and its note is what the card shows', () async {
      final _Rig r = _Rig(dir);
      final UserModel me = await load(r, 'rejected');
      expect(r.heard, <String>['GET /me', 'GET /me/verification']);
      expect(<Object>[me.verificationStatus, me.verificationNote], <Object>[VerificationStatus.rejected, 'رقم السجل التجاري يتكون من 10 أرقام']);
    });

    test('ANY OTHER STATE, or a customer, reads nothing more — one request for a rejected contractor alone', () async {
      for (final String status in <String>['unverified', 'pending', 'verified']) {
        final _Rig r = _Rig(dir);
        await load(r, status);
        expect(r.heard, <String>['GET /me'], reason: status);
      }
      final _Rig r = _Rig(dir);
      await load(r, 'rejected', role: 'customer');
      expect(r.heard, <String>['GET /me']);
    });

    test('A P2 THAT FAILS leaves the card without the note — the profile still loads; one that moved on meanwhile is not read as a rejection\'s', () async {
      final _Rig r = _Rig(dir)..mine = () => _refusal(500, 'internal');
      final UserModel me = await load(r, 'rejected');
      expect(<Object>[me.verificationStatus, me.verificationNote], <Object>[VerificationStatus.rejected, '']);
      final _Rig moved = _Rig(dir)..mine = () => _view('pending', _received);
      expect((await load(moved, 'rejected')).verificationNote, '');
    });
  });

  group('the form', () {
    Future<void> pump(WidgetTester tester, UsersCubit cubit) async {
      tester.view.physicalSize = const Size(1200, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: BlocProvider<UsersCubit>.value(value: cubit, child: const VerificationPage()),
        ),
      ));
      await tester.pumpAndSettle();
    }

    testWidgets('ON THE API BUILD the photograph is asked for plainly, and an ask without one says so under the number — nothing sent', (WidgetTester tester) async {
      final _Rig r = _Rig(dir);
      final UsersCubit cubit = UsersCubit()
        ..verificationApi = r.api
        ..currentUserModel = _contractor();
      addTearDown(cubit.close);
      await pump(tester, cubit);
      expect(find.text('إرفاق صورة الوثيقة'), findsOneWidget);
      expect(find.text('إرفاق صورة الوثيقة (مستحسن)'), findsNothing);
      await tester.enterText(find.byType(TextField), '1010101010');
      await tester.ensureVisible(find.text('إرسال الطلب'));
      await tester.tap(find.text('إرسال الطلب'));
      await tester.pumpAndSettle();
      expect(find.text('برجاء إرفاق صورة الوثيقة'), findsOneWidget);
      expect(r.heard, isEmpty);
    });

    // rev11's FR23 F-1: the form was opened on a rejection and the account is verified since. The
    // form closes on the sentence, and the page under it is back; any other refusal keeps the form
    // open with the sentence under it — the CONTROL, through the same steps.
    for (final ({String reason, bool closes}) arm in <({String reason, bool closes})>[
      (reason: 'already_verified', closes: true),
      (reason: 'duplicate_document', closes: false),
    ]) {
      testWidgets('A REFUSAL OF ${arm.reason}: the form ${arm.closes ? 'closes on the sentence' : 'stays open with the sentence'}', (WidgetTester tester) async {
        final File photo = picked();
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
            const MethodChannel('plugins.flutter.io/image_picker'), (MethodCall call) async => photo.path);
        addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(const MethodChannel('plugins.flutter.io/image_picker'), null));
        final _Rig r = _Rig(dir)
          ..ask = (() => _refusal(409, 'conflict', arm.reason))
          ..me = () => http.Response(
              jsonEncode(<String, dynamic>{'id': 'a', 'phone': _phone, 'name': 'مقاول', 'role': 'contractor', 'verificationStatus': 'verified'}), 200,
              headers: _json);
        final UsersCubit cubit = UsersCubit()
          ..verificationApi = r.api
          ..meApi = MeApi(r.client)
          ..currentUserModel = _contractor(status: 'rejected');
        addTearDown(cubit.close);
        tester.view.physicalSize = const Size(1200, 2400);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: BlocProvider<UsersCubit>.value(
              value: cubit,
              child: Builder(
                builder: (BuildContext ctx) => Scaffold(
                  body: TextButton(
                    onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<void>(
                        builder: (_) => BlocProvider<UsersCubit>.value(value: cubit, child: const VerificationPage()))),
                    child: const Text('الملف'),
                  ),
                ),
              ),
            ),
          ),
        ));
        await tester.tap(find.text('الملف'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('إرفاق صورة الوثيقة'));
        await tester.pumpAndSettle();
        expect(find.text('تغيير الصورة'), findsOneWidget, reason: 'the photograph is attached');
        await tester.enterText(find.byType(TextField), '1010101010');
        await tester.ensureVisible(find.text('إرسال الطلب'));
        await tester.runAsync(() async {
          await tester.tap(find.text('إرسال الطلب'));
          for (int i = 0; i < 50 && !r.heard.contains('PUT /me/verification'); i++) {
            await Future<void>.delayed(const Duration(milliseconds: 20));
          }
          await Future<void>.delayed(const Duration(milliseconds: 100));
        });
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        expect(r.heard, contains('PUT /me/verification'));
        final String said = kApiConflictMessages[arm.reason]!;
        expect(find.byType(VerificationPage), arm.closes ? findsNothing : findsOneWidget);
        expect(find.text('الملف'), arm.closes ? findsOneWidget : findsNothing);
        expect(find.text(said), findsOneWidget);
        await tester.pump(const Duration(seconds: 6));
      });
    }
  });
}
