// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/secure_token_store.dart';

/// Where the moderator's six digits go: the API's A7 (POST /auth/elevate). It
/// answers null once [ModeratorSession] holds the elevation, or the sentence
/// the gate shows.
abstract class ModeratorElevator {
  Future<String?> elevate(String code);
}

/// The app's, built when the gate is first drawn.
ModeratorElevator buildsElevator() => ApiElevator(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

/// The gate's sentences: the site's (`ELEVATE_COPY`,
/// webapp/src/lib/models/elevate.ts), word for word, so a moderator reads one
/// form on either.
const String kElevateWrongCode = 'الرمز غير صحيح، تأكد من التطبيق وحاول مرة أخرى';
const String kElevateNotEnrolled = 'لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد. شغّل backend/api/src/enrol-moderator.ts.';
const String kElevateSessionOver = 'انتهت الجلسة، سجّل الدخول مرة أخرى';
const String kElevateTooMany = 'محاولات كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى';
const String kElevateFailed = 'تعذر التحقق، حاول مرة أخرى';

/// A7: the code elevates THIS sign-in for twelve hours, and nothing goes in a
/// token — `app_is_moderator()` reads the elevation live on every request. A
/// 409 `already_elevated` (another sign-in of this session did it first) is a
/// success as the site reads it, held for [ModeratorSession.elevation], since
/// it says no time. The refusals by code, as the site's `elevateAnswered`
/// reads them: a wrong code (403), no enrolled secret (412), past the window
/// (429), a sign-in the client could not renew or the server ended; anything
/// else — a server that cannot check (`not_configured`,
/// `elevation_unavailable`), no connection — is the form's failure line.
class ApiElevator implements ModeratorElevator {
  ApiElevator(this._client, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;

  final ApiClient _client;
  final DateTime Function() _clock;

  /// The codes a signed request ends on when its sign-in is over: the ones the
  /// client renews on (and has tried already), and the one the server ends a
  /// session with — the site's REFRESH_FIRST and SESSION_OVER.
  static const Set<String> sessionOver = <String>{'token_expired', 'token_invalid', 'unauthenticated', 'session_revoked'};

  @override
  Future<String?> elevate(String code) async {
    try {
      final Map<String, dynamic> out = await _client.postJson('/auth/elevate', <String, dynamic>{'code': code}, auth: true);
      final DateTime? until = DateTime.tryParse(out['modUntil'] is String ? out['modUntil'] as String : '');
      ModeratorSession.instance.elevatedUntil(until ?? _clock().add(ModeratorSession.elevation));
      return null;
    } on ApiException catch (e) {
      if (e.code == 'conflict' && e.reason == 'already_elevated') {
        ModeratorSession.instance.elevatedUntil(_clock().add(ModeratorSession.elevation));
        return null;
      }
      if (e.code == 'wrong_code') return kElevateWrongCode;
      if (e.code == 'not_enrolled') return kElevateNotEnrolled;
      if (e.code == 'too_many_attempts') return kElevateTooMany;
      if (sessionOver.contains(e.code)) return kElevateSessionOver;
      return kElevateFailed;
    } catch (_) {
      return kElevateFailed;
    }
  }
}
