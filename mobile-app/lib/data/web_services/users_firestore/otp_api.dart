// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:http/http.dart' as http;

/// How the server wants this number verified.
enum OtpMode {
  /// The server sent a code itself — WhatsApp, or a demo account's fixed code.
  /// The app collects it and calls `verifyOtp`.
  code,

  /// Firebase Phone Auth sends the SMS from the device. The app runs
  /// `verifyPhoneNumber`, then trades the result at `exchangePhoneSession`.
  firebase,
}

/// Result of a server-side OTP call.
///
/// Renamed from `OtpResult` to leave that name to `AuthCubit`'s enum, which is
/// what the UI codes against today.
class OtpApiResult {
  final bool success;
  final String? errorCode;

  /// Which route [OtpApi.requestOtp] chose. `null` on any other call, and on a
  /// server old enough not to send one — which is read as [OtpMode.code], the
  /// behaviour every build before the SMS channel had.
  final OtpMode? mode;

  /// Firebase custom token minted by `verifyOtp` for the number just proven.
  ///
  /// Present only on a successful verification, and `null` when the server
  /// could not mint one. It is a bearer credential: exchange it for a session
  /// and drop it. Never log it, never persist it — `FirebaseAuth` keeps the
  /// resulting session itself, in the platform's own secure storage.
  final String? sessionToken;

  OtpApiResult(this.success, [this.errorCode, this.sessionToken, this.mode]);

  /// Arabic copy for the toasts the login and OTP pages already show.
  String get message {
    switch (errorCode) {
      case 'invalid_phone':
        return 'رقم الهاتف غير صحيح';
      case 'cooldown':
        return 'برجاء الانتظار قليلا قبل طلب كود جديد';
      case 'daily_limit':
        return 'لقد تجاوزت الحد المسموح لطلب الكود اليوم';
      case 'send_failed':
        return 'تعذر إرسال الكود عبر واتساب، برجاء المحاولة لاحقا';
      case 'sms_failed':
        return 'تعذر إرسال الرسالة النصية، برجاء المحاولة أو اختيار واتساب';
      case 'sms_quota':
        return 'تم تجاوز عدد الرسائل المسموح بها، برجاء المحاولة لاحقا';
      case 'invalid_token':
      case 'not_phone_auth':
      case 'mint_failed':
        return 'تعذر إتمام تسجيل الدخول، برجاء المحاولة مرة أخرى';
      case 'expired':
        return 'انتهت صلاحية الرمز، اضغط «إعادة إرسال الرمز» للحصول على رمز جديد';
      case 'wrong_code':
        return 'الكود الذي أدخلته خاطئ';
      case 'too_many_attempts':
        return 'لقد تجاوزت عدد المحاولات المسموح بها';
      case 'no_pending_code':
        return 'برجاء طلب كود جديد';
      case 'network':
        return 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت';
      default:
        return 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى';
    }
  }
}

class OtpApi {
  /// Region + project of the deployed Cloud Functions.
  static const String _baseUrl =
      'https://us-central1-mokawlon-2c4da.cloudfunctions.net';

  /// `{'X-Firebase-AppCheck': token}`, or empty when there is none to send.
  ///
  /// `appCheckOk` in `backend/functions/index.js` reads this header off the three OTP
  /// endpoints, and the SDK does not attach it to a hand-written `http.post`
  /// the way it does to Firestore and callables — so these requests have never
  /// carried a token, and the day `APPCHECK_ENFORCE=true` is set every sign-in
  /// on iOS and Android would be refused at once. SECURITY.md stages that
  /// switch; this is the half that has to ship before it is flipped.
  ///
  /// Fails open and never throws: with enforcement off an absent token is
  /// fine, and with it on a mint failure belongs in the console's metrics
  /// rather than in a sign-in the user cannot retry.
  static Future<Map<String, String>> _appCheckHeader() async {
    try {
      final String? token = await FirebaseAppCheck.instance.getToken();
      if (token == null || token.isEmpty) return const <String, String>{};
      return <String, String>{'X-Firebase-AppCheck': token};
    } catch (_) {
      return const <String, String>{};
    }
  }

  static Future<OtpApiResult> _post(String path, Map<String, String> body) async {
    try {
      final Map<String, String> appCheck = await _appCheckHeader();
      final response = await http
          .post(
            Uri.parse('$_baseUrl/$path'),
            headers: {'Content-Type': 'application/json', ...appCheck},
            body: jsonEncode(body),
          )
          .timeout(const Duration(seconds: 30));

      final Map<String, dynamic> payload =
          jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && payload['success'] == true) {
        // `token` is absent on requestOtp and may be null on verifyOtp when
        // minting failed; both are read the same way and mean "no session".
        final Object? token = payload['token'];
        return OtpApiResult(
          true,
          null,
          token is String && token.isNotEmpty ? token : null,
          payload['mode'] == 'firebase' ? OtpMode.firebase : OtpMode.code,
        );
      }
      return OtpApiResult(false, payload['error'] as String?);
    } catch (_) {
      return OtpApiResult(false, 'network');
    }
  }

  /// Asks the server to start verification of [phone].
  ///
  /// [channel] is `sms` or `whatsapp`. The answer's [OtpApiResult.mode] says
  /// what the app must do next, and it does not always follow the request: a
  /// demo account asked for SMS still comes back [OtpMode.code], because there
  /// is no handset behind those numbers to receive one.
  static Future<OtpApiResult> requestOtp(String phone,
          {String channel = 'sms'}) =>
      _post('requestOtp', {'phone': phone, 'channel': channel});

  static Future<OtpApiResult> verifyOtp(String phone, String code) =>
      _post('verifyOtp', {'phone': phone, 'code': code});

  /// Trades a Firebase phone-auth ID token for this app's phone-keyed session.
  ///
  /// See `exchangePhoneSession` in `backend/functions/index.js` for why the Phone Auth
  /// session cannot be used directly: its uid is a random string, and every
  /// document, rule and chat id in this project is keyed by `+digits`.
  static Future<OtpApiResult> exchangePhoneSession(String idToken) =>
      _post('exchangePhoneSession', {'idToken': idToken});
}
