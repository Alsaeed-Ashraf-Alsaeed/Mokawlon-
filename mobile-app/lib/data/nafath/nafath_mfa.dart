// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../api/secure_token_store.dart';

// النفاذ الوطني الموحد in the app (owner, 18 Nov 2026: Nafath entirely in the app). The person types their national
// id, the server asks Elm, and the app shows a two-digit number to pick in تطبيق نفاذ, asking the server every few
// seconds until it is picked, refused, or out of time. The server decides everything (backend/api/src/nafath-mfa-routes.ts);
// the app only shows the number and the word that comes back. The id typed is sent once and never kept here.

/// One attempt, as the server answers it. [random] is the number to pick in تطبيق نفاذ.
@immutable
class NafathAttempt {
  const NafathAttempt({required this.id, required this.random, required this.expiresAt, required this.status});

  final String id;
  final String random;
  final DateTime expiresAt;

  /// waiting · binding (approved; the badge follows in a moment) · verified · rejected · expired · error ·
  /// identity_taken · identity_mismatch. Any other word reads as `error`.
  final String status;

  static const Set<String> statuses = <String>{
    'waiting', 'binding', 'verified', 'rejected', 'expired', 'error', 'identity_taken', 'identity_mismatch',
  };

  /// Still waiting for the person (or for the binding a moment after they approved).
  bool get open => status == 'waiting' || status == 'binding';

  static NafathAttempt? fromJson(Object? json) {
    if (json is! Map) return null;
    final Object? id = json['id'], random = json['random'], at = json['expiresAt'], status = json['status'];
    if (id is! String || id.isEmpty || random is! String || at is! String || status is! String) return null;
    final DateTime? expires = DateTime.tryParse(at);
    if (expires == null) return null;
    return NafathAttempt(id: id, random: random, expiresAt: expires, status: statuses.contains(status) ? status : 'error');
  }
}

/// A refusal, by the server's code (or `unavailable` when it could not be reached).
class NafathMfaFailure implements Exception {
  const NafathMfaFailure(this.code);
  final String code;
  @override
  String toString() => 'NafathMfaFailure($code)';
}

/// The three calls. [choose] is the one place `lib/` builds it; a test sets [debugOverride].
abstract class NafathMfa {
  const NafathMfa();

  @visibleForTesting
  static NafathMfa? debugOverride;

  static NafathMfa choose() => debugOverride ?? ApiNafathMfa(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  /// The live attempt to resume on, or null. Throws [NafathMfaFailure] `not_configured` when Nafath in the app is off
  /// on the server: that is how the app knows not to offer it.
  Future<NafathAttempt?> current();

  Future<NafathAttempt> start(String nationalId);

  Future<NafathAttempt> poll(String id);
}

class ApiNafathMfa extends NafathMfa {
  const ApiNafathMfa(this._client);
  final ApiClient _client;

  Future<Map<String, dynamic>> _call(Future<Map<String, dynamic>> Function() send) async {
    try {
      return await send();
    } on ApiException catch (e) {
      if (e.status == 0) throw const NafathMfaFailure('unavailable');
      throw NafathMfaFailure(e.status == 503 && e.code != 'provider_unavailable' ? 'not_configured' : e.code);
    } catch (_) {
      throw const NafathMfaFailure('unavailable');
    }
  }

  NafathAttempt _attempt(Object? json) => NafathAttempt.fromJson(json) ?? (throw const NafathMfaFailure('error'));

  @override
  Future<NafathAttempt?> current() async {
    final Map<String, dynamic> json = await _call(() => _client.getJson('/nafath/mfa/current', auth: true));
    return json['attempt'] == null ? null : _attempt(json['attempt']);
  }

  @override
  Future<NafathAttempt> start(String nationalId) async =>
      _attempt(await _call(() => _client.postJson('/nafath/mfa/start', <String, dynamic>{'nationalId': nationalId}, auth: true)));

  @override
  Future<NafathAttempt> poll(String id) async =>
      _attempt(await _call(() => _client.getJson('/nafath/mfa/${Uri.encodeComponent(id)}', auth: true)));
}

/// Elm's pattern, and for a national id (1…) or an iqama (2…) the check digit both carry: the server's
/// `nationalIdLooksValid` (backend/core/src/nafath-mfa.ts), so a mistyped digit is said at once.
bool nafathIdLooksValid(String id) {
  if (!RegExp(r'^[1234569]\d{9}$').hasMatch(id)) return false;
  if (id[0] != '1' && id[0] != '2') return true;
  int sum = 0;
  for (int i = 0; i < 10; i++) {
    int d = id.codeUnitAt(i) - 48;
    if (i.isEven) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 == 0;
}

/// The Arabic for every word the number flow can end on, or be refused with.
const Map<String, String> kNafathMfaMessages = <String, String>{
  'verified': 'تم توثيق هويتك عبر النفاذ الوطني بنجاح.',
  'rejected': 'رفضت طلب التوثيق في تطبيق نفاذ. يمكنك المحاولة مرة أخرى متى شئت.',
  'expired': 'انتهت مهلة الطلب قبل اختيار الرقم في تطبيق نفاذ. حاول مرة أخرى.',
  'error': 'تعذر إكمال التوثيق. حاول مرة أخرى.',
  'identity_taken': 'هذه الهوية موثقة على حساب آخر. لا يمكن توثيق أكثر من حساب بهوية واحدة.',
  'identity_mismatch': 'رقم الهوية لا يطابق الهوية المسجلة لهذا الحساب.',
  'invalid_national_id': 'رقم الهوية أو الإقامة غير صحيح. تأكد منه وأعد المحاولة.',
  'already_verified': 'حسابك موثّق عبر النفاذ الوطني.',
  'request_pending': 'لديك طلب قائم في تطبيق نفاذ. اختر الرقم فيه، أو انتظر حتى تنتهي مهلته ثم أعد المحاولة.',
  'nafath_refused': 'تعذر إرسال الطلب إلى تطبيق نفاذ. تأكد من رقم الهوية وأنك مسجل في نفاذ.',
  'provider_unavailable': 'خدمة النفاذ الوطني لا تستجيب الآن. حاول مرة أخرى بعد قليل.',
  'too_many_attempts': 'حاولت كثيراً. انتظر قليلاً ثم أعد المحاولة.',
  'not_configured': 'خدمة التوثيق عبر النفاذ الوطني غير متاحة حالياً.',
  'unavailable': 'تعذر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.',
};

String nafathMfaMessage(String code) => kNafathMfaMessages[code] ?? kNafathMfaMessages['error']!;

/// When the introduction is asked for again (owner, 18 Nov: «every time the user opens the app»): on every cold start,
/// and when the app comes back after at least [kNafathAskAgainAfter] in the background.
const Duration kNafathAskAgainAfter = Duration(minutes: 30);

bool nafathAsksAgain({required DateTime? backgroundSince, required DateTime now}) =>
    backgroundSince != null && now.difference(backgroundSince) >= kNafathAskAgainAfter;
