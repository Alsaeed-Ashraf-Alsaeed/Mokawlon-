// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_config.dart';
import '../../data/api/secure_token_store.dart';
import '../../data/web_services/functions_api.dart';

/// Where the moderator's six digits go: Firebase's `elevateModerator` callable,
/// or the API's A7 (POST /auth/elevate). Each answers null once
/// [ModeratorSession] holds the elevation, or the sentence the gate shows.
abstract class ModeratorElevator {
  Future<String?> elevate(String code);
}

/// The build's own, chosen when the gate is first drawn.
ModeratorElevator buildsElevator() => ApiConfig.enabled
    ? ApiElevator(ApiClient.fromEnvironment(tokens: SecureTokenStore()))
    : FirebaseElevator();

/// The gate's sentences on the API build: the site's (`ELEVATE_COPY`,
/// webapp/src/lib/models/elevate.ts), word for word, so a moderator reads one
/// form on either.
const String kElevateWrongCode = 'الرمز غير صحيح، تأكد من التطبيق وحاول مرة أخرى';
const String kElevateNotEnrolled = 'لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد. شغّل backend/api/src/enrol-moderator.ts.';
const String kElevateSessionOver = 'انتهت الجلسة، سجّل الدخول مرة أخرى';
const String kElevateTooMany = 'محاولات كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى';
const String kElevateFailed = 'تعذر التحقق، حاول مرة أخرى';

/// The Firebase build's, as the gate has always said it.
class FirebaseElevator implements ModeratorElevator {
  @override
  Future<String?> elevate(String code) async {
    final ModeratorElevation result = await FunctionsApi().elevateModerator(code);
    if (result == ModeratorElevation.ok) {
      // `elevateModerator` already forced the token refresh; this reads the
      // claim off it so `Moderators.canModerate` answers true on the rebuild.
      await ModeratorSession.instance.refresh();
      return null;
    }
    if (result == ModeratorElevation.wrongCode) return kElevateWrongCode;
    if (result == ModeratorElevation.notEnrolled) return 'لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد';
    if (result == ModeratorElevation.tooManyAttempts) return kElevateTooMany;
    return kElevateFailed;
  }
}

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
