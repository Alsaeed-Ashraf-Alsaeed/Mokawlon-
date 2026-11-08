// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The SMS sign-in (owner, 7 Nov 2026, first-hand: "app sender for the whatsapp and firebase for
// sms"). A WhatsApp code is the API's (A1/A2); an SMS code is Firebase's, and what reaches the API
// is Firebase's ID token (POST /auth/firebase, server by main2). Pinned: which way each channel
// goes, the one retry after `token_used`, Firebase signed out after every answer, and the words,
// which are the ones agreed with the site (main2, 7 Nov) — written out, so a word that drifts fails.
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/auth_api.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/logic/auth_cubit/sms_sign_in.dart';
import 'package:real_state/ui/pages/otp_page.dart';

const String _phone = '+966552180150';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);
http.Response _refuse(int status, String code) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status, headers: _json);
Map<String, dynamic> _tokens() => <String, dynamic>{
      'accountId': '01a0-me', 'isNew': false, 'accessToken': 'acc', 'accessExpiresIn': 900,
      'refreshToken': 'ref', 'refreshValidUntil': '2027-01-01T00:00:00.000Z',
    };
Map<String, dynamic> _me() => <String, dynamic>{
      'id': '01a0-me', 'slug': 'سالم', 'phone': _phone, 'name': 'سالم', 'role': 'customer', 'city': null,
      'imageUrl': '', 'aboutMe': '', 'verificationStatus': 'unverified', 'nafathVerified': false,
      'createdAt': '2026-09-23T10:00:00.000Z', 'contractor': null,
    };

/// The agreed sentences.
const String _generic = 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى';
const String _expired = 'انتهت صلاحية الرمز، اضغط «إعادة إرسال الرمز» للحصول على رمز جديد';
const String _noSms = 'الرسائل النصية غير متاحة حالياً، اختر واتساب';
const String _unavailable = 'الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا';
const String _rateLimited = 'محاولات كثيرة من هذا الجهاز، برجاء المحاولة لاحقا';
const String _wrongCode = 'الكود الذي أدخلته خاطئ';
const String _badPhone = 'رقم الهاتف غير صحيح';

/// Firebase, by hand: what it answers, and every call made of it.
class _FakeSms implements SmsSignIn {
  _FakeSms({this.sendOutcome = SmsSendOutcome.codeSent, this.sendError, this.verifyError, this.refreshError});

  final SmsSendOutcome sendOutcome;
  final String? sendError, verifyError, refreshError;
  final List<String> calls = <String>[];
  int _tokens = 0;

  @override
  Future<SmsSendOutcome> send(String phone) async {
    calls.add('send $phone');
    if (sendError != null) throw SmsSignInError(sendError!);
    return sendOutcome;
  }

  @override
  Future<String> verify(String code) async {
    calls.add('verify "$code"');
    if (verifyError != null) throw SmsSignInError(verifyError!);
    return 'id-token-${++_tokens}';
  }

  @override
  Future<String> refreshedToken() async {
    calls.add('refresh');
    if (refreshError != null) throw SmsSignInError(refreshError!);
    return 'id-token-${++_tokens}';
  }

  @override
  Future<void> signOut() async => calls.add('signOut');
}

class _Server {
  _Server(this.handler);
  final http.Response Function(http.Request) handler;
  final List<http.Request> requests = <http.Request>[];
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(),
    client: MockClient((http.Request req) async {
      requests.add(req);
      return handler(req);
    }),
  );
  AuthCubit cubit(_FakeSms sms, {String? sentBy = 'sms'}) => AuthCubit(otpChallenge: OtpChallenge())
    ..authApi = AuthApi(client)
    ..meApi = MeApi(client)
    ..smsSignIn = sms
    ..sentBy = sentBy;
  List<String> calls() => <String>[for (final http.Request r in requests) '${r.method} ${r.url.path}'];
  List<String> idTokens() => <String>[
        for (final http.Request r in requests)
          if (r.url.path.endsWith('/auth/firebase')) '${(jsonDecode(r.body) as Map<String, dynamic>)['idToken']}',
      ];
}

/// A door that answers [first] once, then [then] for every later call.
http.Response Function(http.Request) _door(http.Response Function() first, [http.Response Function()? then]) {
  int n = 0;
  return (http.Request req) {
    if (req.url.path.endsWith('/auth/firebase')) return (n++ == 0 || then == null) ? first() : then();
    if (req.url.path.endsWith('/me')) return _ok(_me());
    return _refuse(404, 'not_found');
  };
}

void main() {
  test('Firebase\'s codes, as the seam\'s', () {
    const Map<String, String> table = <String, String>{
      'invalid-phone-number': 'invalid_phone',
      'missing-phone-number': 'invalid_phone',
      'invalid-verification-code': 'wrong_code',
      'missing-verification-code': 'wrong_code',
      'code-expired': 'expired',
      'session-expired': 'expired',
      'too-many-requests': 'too_many_requests',
      'quota-exceeded': 'channel_unavailable',
      'operation-not-allowed': 'channel_unavailable',
      'app-not-authorized': 'channel_unavailable',
      'missing-client-identifier': 'channel_unavailable',
      'invalid-app-credential': 'channel_unavailable',
      'missing-app-credential': 'channel_unavailable',
      'invalid-api-key': 'channel_unavailable',
      'network-request-failed': 'network',
      'invalid-verification-id': 'no_pending_code',
      'missing-verification-id': 'no_pending_code',
      'internal-error': 'failed',
      'something-new': 'failed',
    };
    expect(<String, String>{for (final String k in table.keys) k: smsErrorCode(k)}, table);
  });

  test('the words are the agreed ones, and nothing new', () {
    const Map<String, String> words = <String, String>{
      'invalid_phone': _badPhone,
      'wrong_code': _wrongCode,
      'expired': _expired,
      'too_many_requests': _rateLimited,
      'channel_unavailable': _noSms,
      'network': _unavailable,
      'no_pending_code': _generic,
      'failed': _generic,
      'something-new': _generic,
    };
    expect(<String, String>{for (final String k in words.keys) k: AuthCubit.smsMessage(k)}, words);
  });

  group('sending', () {
    test('SMS goes to Firebase and never to A1; WhatsApp goes to A1 and never to Firebase', () async {
      final _Server s = _Server((http.Request req) => _ok(<String, dynamic>{'expiresInSeconds': 300}));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms, sentBy: null)..channel = 'sms';
      expect(await c.resendCodeTo(_phone), isNull);
      expect(sms.calls, <String>['send $_phone']);
      expect(s.calls(), isEmpty);
      expect(c.sentBy, 'sms');
      expect(c.smsVerifiedWithoutCode, isFalse);
      await c.close();

      final _FakeSms sms2 = _FakeSms();
      final AuthCubit c2 = s.cubit(sms2, sentBy: null)..channel = 'whatsapp';
      expect(await c2.resendCodeTo(_phone), isNull);
      expect(sms2.calls, isEmpty);
      expect(s.calls(), <String>['POST /api/v1/auth/otp/request']);
      expect(c2.sentBy, 'whatsapp');
      await c2.close();
    });

    test('a number Android verified by itself is held as verified', () async {
      final _Server s = _Server((_) => _refuse(404, 'not_found'));
      final AuthCubit c = s.cubit(_FakeSms(sendOutcome: SmsSendOutcome.verified), sentBy: null)..channel = 'sms';
      expect(await c.resendCodeTo(_phone), isNull);
      expect(c.smsVerifiedWithoutCode, isTrue);
      expect(c.sentBy, 'sms');
      await c.close();
    });

    for (final MapEntry<String, String> refusal in <String, String>{
      'invalid_phone': _badPhone,
      'too_many_requests': _rateLimited,
      'channel_unavailable': _noSms,
      'network': _unavailable,
      'failed': _generic,
    }.entries) {
      test('Firebase refusing to send (${refusal.key}) is said in its sentence, and nothing is pending', () async {
        final _Server s = _Server((_) => _refuse(404, 'not_found'));
        final AuthCubit c = s.cubit(_FakeSms(sendError: refusal.key), sentBy: null)..channel = 'sms';
        expect(await c.resendCodeTo(_phone), refusal.value);
        expect(c.sentBy, isNull);
        expect(c.pendingPhone, isNull);
        expect(s.calls(), isEmpty);
        await c.close();
      });
    }
  });

  group('verifying', () {
    test('a code sent by SMS goes to Firebase, then its token to /auth/firebase; Firebase is signed out', () async {
      final _Server s = _Server(_door(() => _ok(_tokens())));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms);
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.success);
      expect(sms.calls, <String>['verify "123456"', 'signOut']);
      expect(s.calls(), <String>['POST /api/v1/auth/firebase', 'GET /api/v1/me']);
      expect(s.idTokens(), <String>['id-token-1']);
      expect(jsonDecode(s.requests.first.body), <String, dynamic>{'idToken': 'id-token-1'},
          reason: 'the door refuses unknown fields');
      expect(c.signedInPhone, _phone, reason: 'who is signed in is the API\'s answer');
      expect(c.sentBy, isNull);
      await c.close();
    });

    test('a code sent by WhatsApp goes to A2 and never to Firebase', () async {
      final _Server s = _Server((http.Request req) =>
          req.url.path.endsWith('/otp/verify') ? _ok(_tokens()) : (req.url.path.endsWith('/me') ? _ok(_me()) : _refuse(404, 'not_found')));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms, sentBy: 'whatsapp');
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.success);
      expect(sms.calls, isEmpty);
      expect(s.calls(), <String>['POST /api/v1/auth/otp/verify', 'GET /api/v1/me']);
      await c.close();
    });

    test('a new number answers the ticket, as A2 does', () async {
      final _Server s = _Server(_door(() => _ok(<String, dynamic>{
            'isNew': true, 'signupToken': 'tkt-1', 'signupValidUntil': '2026-09-23T12:15:00.000Z',
          })));
      final AuthCubit c = s.cubit(_FakeSms());
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.success);
      expect(c.lastVerify!.isNew, isTrue);
      expect(s.calls(), <String>['POST /api/v1/auth/firebase']);
      await c.close();
    });

    test('token_used is retried ONCE, with a fresh token', () async {
      final _Server s = _Server(_door(() => _refuse(409, 'token_used'), () => _ok(_tokens())));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms);
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.success);
      expect(s.idTokens(), <String>['id-token-1', 'id-token-2']);
      expect(sms.calls, <String>['verify "123456"', 'refresh', 'signOut']);
      await c.close();
    });

    test('token_used twice is the generic line, after two calls and no third', () async {
      final _Server s = _Server(_door(() => _refuse(409, 'token_used')));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms);
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.serverError);
      expect(s.idTokens(), <String>['id-token-1', 'id-token-2']);
      expect(c.smsRefusal, _generic);
      expect(sms.calls.last, 'signOut');
      await c.close();
    });

    test('a refused fresh token is its sentence, and Firebase is still signed out', () async {
      final _Server s = _Server(_door(() => _refuse(409, 'token_used')));
      final _FakeSms sms = _FakeSms(refreshError: 'network');
      final AuthCubit c = s.cubit(sms);
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.serverError);
      expect(c.smsRefusal, _unavailable);
      expect(sms.calls, <String>['verify "123456"', 'refresh', 'signOut']);
      await c.close();
    });

    // The door's answers.
    for (final (String code, int status, OtpResult result, String? words) in <(String, int, OtpResult, String?)>[
      ('stale_token', 400, OtpResult.expired, null),
      ('invalid_token', 400, OtpResult.serverError, _generic),
      ('invalid_phone', 400, OtpResult.serverError, _badPhone),
      ('rate_limited', 429, OtpResult.tooManyAttempts, _rateLimited),
      ('daily_limit', 429, OtpResult.tooManyAttempts, 'لقد تجاوزت الحد المسموح لطلب الكود اليوم'),
      ('account_unavailable', 403, OtpResult.accountUnavailable, null),
      ('channel_unavailable', 503, OtpResult.serverError, _noSms),
      ('internal', 500, OtpResult.serverError, _generic),
    ]) {
      test('the door\'s $code is ${result.name}${words == null ? ' on the page\'s own line' : ', «$words»'}; Firebase is signed out', () async {
        final _Server s = _Server(_door(() => _refuse(status, code)));
        final _FakeSms sms = _FakeSms();
        final AuthCubit c = s.cubit(sms);
        expect(await c.verifyCode('123456', phone: _phone), result);
        expect(c.smsRefusal, words);
        expect(s.idTokens(), <String>['id-token-1'], reason: 'only token_used is retried');
        expect(sms.calls, <String>['verify "123456"', 'signOut']);
        await c.close();
      });
    }

    test('the door unreachable is the network line; Firebase is signed out', () async {
      final _Server s = _Server((_) => throw http.ClientException('offline'));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms);
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.networkError);
      expect(sms.calls.last, 'signOut');
      await c.close();
    });

    // Firebase's refusals of the code.
    for (final (String code, OtpResult result, String? words) in <(String, OtpResult, String?)>[
      ('wrong_code', OtpResult.wrongCode, null),
      ('expired', OtpResult.expired, null),
      ('no_pending_code', OtpResult.noPendingCode, null),
      ('too_many_requests', OtpResult.tooManyAttempts, _rateLimited),
      ('channel_unavailable', OtpResult.serverError, _noSms),
      ('network', OtpResult.serverError, _unavailable),
      ('failed', OtpResult.serverError, _generic),
    ]) {
      test('Firebase\'s $code is ${result.name}; the door is never asked; Firebase is signed out', () async {
        final _Server s = _Server(_door(() => _ok(_tokens())));
        final _FakeSms sms = _FakeSms(verifyError: code);
        final AuthCubit c = s.cubit(sms);
        expect(await c.verifyCode('123456', phone: _phone), result);
        expect(c.smsRefusal, words);
        expect(s.calls(), isEmpty);
        expect(sms.calls, <String>['verify "123456"', 'signOut']);
        await c.close();
      });
    }

    test('an SMS sentence does not outlive its attempt: a WhatsApp refusal after it is the page\'s own', () async {
      final _Server s = _Server((http.Request req) => _refuse(500, 'internal'));
      final AuthCubit c = s.cubit(_FakeSms(verifyError: 'network'));
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.serverError);
      expect(c.smsRefusal, _unavailable);
      c.sentBy = 'whatsapp';
      expect(await c.verifyCode('123456', phone: _phone), OtpResult.serverError);
      expect(c.smsRefusal, isNull);
      await c.close();
    });
  });

  group('the code page', () {
    Future<void> pumpPage(WidgetTester t, AuthCubit c) async {
      t.view.physicalSize = const Size(1200, 2400);
      t.view.devicePixelRatio = 3;
      addTearDown(t.view.reset);
      await t.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: BlocProvider<AuthCubit>.value(value: c, child: const OtpPage(phone: _phone, wasExisted: true)),
        ),
      ));
      await t.pump();
    }

    Future<void> drain(WidgetTester t, AuthCubit c) async {
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 5));
      await c.close();
    }

    testWidgets('says how the code was sent', (WidgetTester t) async {
      final _Server s = _Server((_) => _refuse(404, 'not_found'));
      final AuthCubit c = s.cubit(_FakeSms());
      await pumpPage(t, c);
      expect(find.text('أرسلنا رمزاً برسالة نصية إلى'), findsOneWidget);
      expect(find.text('أرسلنا رمزاً عبر واتساب إلى'), findsNothing);
      await drain(t, c);
      final AuthCubit c2 = s.cubit(_FakeSms(), sentBy: 'whatsapp');
      await pumpPage(t, c2);
      expect(find.text('أرسلنا رمزاً عبر واتساب إلى'), findsOneWidget);
      expect(find.text('أرسلنا رمزاً برسالة نصية إلى'), findsNothing);
      await drain(t, c2);
    });

    testWidgets('a number Android verified by itself is confirmed with no code typed', (WidgetTester t) async {
      final _Server s = _Server(_door(() => _refuse(400, 'invalid_token')));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms)..smsVerifiedWithoutCode = true;
      await pumpPage(t, c);
      await t.pump(const Duration(milliseconds: 500));
      expect(sms.calls, <String>['verify ""', 'signOut']);
      expect(s.idTokens(), <String>['id-token-1']);
      expect(find.text(_generic), findsOneWidget, reason: 'the door\'s invalid_token, in the agreed line');
      await drain(t, c);
    });

    testWidgets('a code not verified by itself waits for the person', (WidgetTester t) async {
      final _Server s = _Server(_door(() => _ok(_tokens())));
      final _FakeSms sms = _FakeSms();
      final AuthCubit c = s.cubit(sms);
      await pumpPage(t, c);
      await t.pump(const Duration(milliseconds: 500));
      expect(sms.calls, isEmpty);
      expect(s.calls(), isEmpty);
      await drain(t, c);
    });

    testWidgets('Firebase unreachable is «الخدمة غير متاحة حالياً»; too many tries is the rate line', (WidgetTester t) async {
      final _Server s = _Server(_door(() => _ok(_tokens())));
      final AuthCubit c = s.cubit(_FakeSms(verifyError: 'network'));
      await pumpPage(t, c);
      await t.enterText(find.byType(TextField), '123456');
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
      expect(find.text(_unavailable), findsOneWidget);
      expect(find.text('تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل'), findsNothing);
      await drain(t, c);
      final AuthCubit c2 = s.cubit(_FakeSms(verifyError: 'too_many_requests'));
      await pumpPage(t, c2);
      await t.enterText(find.byType(TextField), '123456');
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
      expect(find.text(_rateLimited), findsOneWidget);
      expect(find.text('تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد'), findsNothing);
      await drain(t, c2);
    });
  });

  // The real seam over a stand-in FirebaseAuth. Walk, 8 Nov: firebase_auth's own reply could not be
  // read ("List<Object?> is not a subtype of PigeonUserDetails?"), the error was neither Firebase's
  // nor the seam's, nothing caught it, and the code page spun for good. Whatever Firebase's plugin
  // throws now ends as `failed`, which the page says; Firebase's own refusals keep their codes.
  group('the Firebase seam', () {
    Future<String?> codeOf(Future<Object?> Function() call) async {
      try {
        await call();
        return null;
      } on SmsSignInError catch (e) {
        return e.code;
      }
    }

    test('a send the plugin cannot make is failed, not a wait', () async {
      final FirebaseSmsSignIn sms = FirebaseSmsSignIn(auth: _SeamAuth(sendThrows: StateError('plugin')));
      expect(await codeOf(() => sms.send('+966500000000')), 'failed');
    });

    test('a verify whose reply the plugin cannot read is failed, not a wait', () async {
      final _SeamAuth auth = _SeamAuth(signInThrows: TypeError());
      final FirebaseSmsSignIn sms = FirebaseSmsSignIn(auth: auth);
      expect(await sms.send('+966500000000'), SmsSendOutcome.codeSent);
      expect(await codeOf(() => sms.verify('123456')), 'failed');
    });

    test("Firebase's own refusal of the code keeps its code", () async {
      final _SeamAuth auth = _SeamAuth(signInThrows: FirebaseAuthException(code: 'invalid-verification-code'));
      final FirebaseSmsSignIn sms = FirebaseSmsSignIn(auth: auth);
      expect(await sms.send('+966500000000'), SmsSendOutcome.codeSent);
      expect(await codeOf(() => sms.verify('123456')), 'wrong_code');
    });
  });
}

/// FirebaseAuth with only what the seam calls: a send that answers codeSent (or throws), and a
/// sign-in that throws what it is given.
class _SeamAuth extends Fake implements FirebaseAuth {
  _SeamAuth({this.sendThrows, this.signInThrows});

  final Object? sendThrows;
  final Object? signInThrows;

  @override
  Future<void> verifyPhoneNumber({
    String? phoneNumber,
    PhoneMultiFactorInfo? multiFactorInfo,
    required PhoneVerificationCompleted verificationCompleted,
    required PhoneVerificationFailed verificationFailed,
    required PhoneCodeSent codeSent,
    required PhoneCodeAutoRetrievalTimeout codeAutoRetrievalTimeout,
    @visibleForTesting String? autoRetrievedSmsCodeForTesting,
    Duration timeout = const Duration(seconds: 30),
    int? forceResendingToken,
    MultiFactorSession? multiFactorSession,
  }) async {
    if (sendThrows != null) throw sendThrows!;
    codeSent('verification-id', null);
  }

  @override
  Future<UserCredential> signInWithCredential(AuthCredential credential) async => throw signInThrows!;
}
