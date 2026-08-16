import 'dart:convert';

import 'package:flutter/cupertino.dart';
import 'package:http/http.dart' as http;

class WhatsAppMessages {
  static const String baseUrl = 'https://appsenders.com/api/create-message';
  static const String appkey = '93c768c2-8e1a-4e5a-9536-480021b2f7a6';
  static const String authKey =
      'kNgmkPrS6Pl16omLIbxVIEw6xBHonHNs6VTZM0lv9WAGGvuOPX';

  /// Sends [message] to [number], returning whether the gateway accepted it.
  ///
  /// The previous version returned `Future<void>` and swallowed the response
  /// entirely, so the OTP flow could not tell a delivered code from a failed
  /// send and pushed the code-entry screen either way.
  static Future<bool> sendWhatsAppMessage(String message, String number) async {
    try {
      final http.Response response = await http
          .post(
            Uri.parse(baseUrl),
            body: {
              'appkey': appkey,
              'authkey': authKey,
              'to': number,
              'message': message,
            },
          )
          .timeout(const Duration(seconds: 30));

      debugPrint(response.body);

      if (response.statusCode < 200 || response.statusCode >= 300) {
        return false;
      }

      // The gateway answers 200 even for logical failures, reporting them in
      // the payload instead.
      try {
        final dynamic payload = jsonDecode(response.body);
        if (payload is Map) {
          final dynamic status = payload['message_status'] ?? payload['status'];
          if (status is bool) return status;
          if (status is String) {
            return !status.toLowerCase().contains('error');
          }
        }
      } catch (_) {
        // Non-JSON body: fall through and trust the HTTP status.
      }

      return true;
    } catch (_) {
      return false;
    }
  }
}
