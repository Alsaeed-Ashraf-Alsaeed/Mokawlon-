import 'dart:convert';

import 'package:http/http.dart' as http;

/// Result of a server-side OTP call.
///
/// Renamed from `OtpResult` to leave that name to `AuthCubit`'s enum, which is
/// what the UI codes against today.
class OtpApiResult {
  final bool success;
  final String? errorCode;

  /// Firebase custom token minted by `verifyOtp` for the number just proven.
  ///
  /// Present only on a successful verification, and `null` when the server
  /// could not mint one. It is a bearer credential: exchange it for a session
  /// and drop it. Never log it, never persist it — `FirebaseAuth` keeps the
  /// resulting session itself, in the platform's own secure storage.
  final String? sessionToken;

  OtpApiResult(this.success, [this.errorCode, this.sessionToken]);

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
      case 'expired':
        return 'انتهت صلاحية الكود، برجاء طلب كود جديد';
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

  static Future<OtpApiResult> _post(String path, Map<String, String> body) async {
    try {
      final response = await http
          .post(
            Uri.parse('$_baseUrl/$path'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode(body),
          )
          .timeout(const Duration(seconds: 30));

      final Map<String, dynamic> payload =
          jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && payload['success'] == true) {
        // `token` is absent on requestOtp and may be null on verifyOtp when
        // minting failed; both are read the same way and mean "no session".
        final Object? token = payload['token'];
        return OtpApiResult(true, null, token is String && token.isNotEmpty ? token : null);
      }
      return OtpApiResult(false, payload['error'] as String?);
    } catch (_) {
      return OtpApiResult(false, 'network');
    }
  }

  static Future<OtpApiResult> requestOtp(String phone) =>
      _post('requestOtp', {'phone': phone});

  static Future<OtpApiResult> verifyOtp(String phone, String code) =>
      _post('verifyOtp', {'phone': phone, 'code': code});
}
