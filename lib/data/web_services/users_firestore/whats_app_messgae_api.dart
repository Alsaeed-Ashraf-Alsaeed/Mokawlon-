import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

/// Client for the WhatsApp gateway used to deliver verification codes.
///
/// SECURITY, KNOWN AND UNRESOLVED: [appkey] and [authKey] are compiled into the
/// app. Anyone who unpacks the APK — which takes minutes and no skill — can
/// read them and send WhatsApp messages billed to this account, to any number
/// they like. Rotating the keys does not help; the replacements ship in the
/// next build just the same.
///
/// The only real fix is to stop the device holding them: move the send behind
/// a Cloud Function (or any server) that keeps the credentials, checks the
/// caller, and rate limits per number. That cannot be deployed on this project
/// today because its billing account is closed, so this is documented rather
/// than fixed. It should be the first thing done once billing is restored.
///
/// Same shape of problem for the code itself: [_generateCode] in AuthCubit
/// runs on the device, so the expected OTP exists in the app's memory before
/// the user types it. Client-side verification stops casual guessing — which
/// is what the attempt cap and cooldown are for — not a determined attacker.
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

      // Debug only: the gateway echoes the message body, which contains the
      // OTP. debugPrint is NOT stripped from release builds, so this was
      // writing live verification codes into logcat on real devices.
      if (kDebugMode) debugPrint(response.body);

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
        // Fall through to the non-JSON handling below.
      }

      // A body that is not JSON is a failed send, not a successful one.
      //
      // This gateway answers HTTP 200 with a rendered PHP stack trace when it
      // breaks — "ErrorException: Trying to access array offset on value of
      // type bool ... BulkController.php on line 117" is what it is returning
      // right now. The old code treated any unparseable body as success, so
      // the app announced that a code had been sent and pushed the
      // verification screen, leaving the user waiting for a message the
      // gateway never delivered. Reporting the failure at least lets them
      // retry instead of staring at an empty inbox.
      final String body = response.body.trim();
      final bool looksLikeError = body.isEmpty ||
          body.startsWith('<') ||
          body.contains('Exception') ||
          body.contains('Fatal error');

      return !looksLikeError;
    } catch (_) {
      return false;
    }
  }
}
