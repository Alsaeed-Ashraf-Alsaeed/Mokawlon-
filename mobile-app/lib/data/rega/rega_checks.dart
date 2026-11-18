// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';

import '../api/api_client.dart';
import '../api/places_api.dart';
import '../api/secure_token_store.dart';

// «تحقق الآن» on the publisher's licences at الهيئة العامة للعقار (the owner, 18 Nov 2026, first-hand). The server asks
// REGA and decides (backend/api/src/rega-routes.ts); the app only sends the number and shows the word that comes back.
// Every answer REGA gives is recorded there and tells the person by a notice. REGA down blocks sending (the owner).

/// The answer for an ad licence: valid · not_found · expired · city_mismatch · type_mismatch · in_use (valid, but on
/// another advertisement still standing). [checkId] is what the advertisement names when it is sent.
@immutable
class AdLicenceCheck {
  const AdLicenceCheck({required this.status, required this.checkId, this.expiresOn});

  final String status;
  final String checkId;

  /// REGA's end date, `YYYY-MM-DD`, for a valid licence only.
  final String? expiresOn;

  bool get valid => status == 'valid';

  static const Set<String> statuses = <String>{
    'valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'in_use',
  };

  static AdLicenceCheck? fromJson(Object? json) {
    if (json is! Map) return null;
    final Object? status = json['status'], id = json['checkId'], ends = json['expiresOn'];
    if (status is! String || !statuses.contains(status) || id is! String || id.isEmpty) return null;
    return AdLicenceCheck(status: status, checkId: id, expiresOn: ends is String && ends.isNotEmpty ? ends : null);
  }
}

/// The signed-in person's FAL, as `GET /rega/fal` answers it. [number] is theirs alone, never anybody else's.
@immutable
class FalView {
  const FalView({this.number, this.current = false, this.expiresOn, this.lapsed = false});

  final String? number;

  /// Verified, not lapsed, and ending after Riyadh's today: what «مرخّص من فال» means.
  final bool current;
  final String? expiresOn;

  /// Ended: the broker's advertisements are hidden until a new valid check.
  final bool lapsed;

  static const FalView none = FalView();

  static FalView fromJson(Object? json) {
    if (json is! Map) return none;
    final Object? n = json['number'], ends = json['expiresOn'];
    return FalView(
      number: n is String && n.isNotEmpty ? n : null,
      current: json['current'] == true,
      expiresOn: ends is String && ends.isNotEmpty ? ends : null,
      lapsed: json['lapsed'] == true,
    );
  }
}

/// The answer for a FAL check: verified · not_found · expired, and the account's FAL after it.
@immutable
class FalCheck {
  const FalCheck({required this.status, required this.fal});
  final String status;
  final FalView fal;
  bool get verified => status == 'verified';
}

/// A refusal, by the server's code: `unavailable` (no connection), `provider_unavailable` (REGA did not answer),
/// `not_configured` (checks are off on this server), `too_many_attempts`, or another code the server gave.
class RegaFailure implements Exception {
  const RegaFailure(this.code);
  final String code;
  @override
  String toString() => 'RegaFailure($code)';
}

/// The three calls. [choose] is the one place `lib/` builds it; a test sets [debugOverride].
abstract class RegaChecks {
  const RegaChecks();

  @visibleForTesting
  static RegaChecks? debugOverride;

  static RegaChecks choose() =>
      debugOverride ?? ApiRegaChecks(ApiClient.fromEnvironment(tokens: SecureTokenStore()), PlacesApi.shared());

  /// [city] is the form's city NAME, as the advertisement will be sent with it ('' for none); [propertyId] is the
  /// advertisement being edited, so its own licence is not «in use» by itself.
  Future<AdLicenceCheck> adLicence({required String number, required String propertyType, required String city, String? propertyId});

  Future<FalView> fal();

  Future<FalCheck> checkFal(String number);
}

class ApiRegaChecks extends RegaChecks {
  const ApiRegaChecks(this._client, this._places);
  final ApiClient _client;
  final PlacesApi _places;

  Future<Map<String, dynamic>> _call(Future<Map<String, dynamic>> Function() send) async {
    try {
      return await send();
    } on ApiException catch (e) {
      if (e.status == 0) throw const RegaFailure('unavailable');
      throw RegaFailure(e.code);
    } catch (_) {
      throw const RegaFailure('unavailable');
    }
  }

  @override
  Future<AdLicenceCheck> adLicence(
      {required String number, required String propertyType, required String city, String? propertyId}) async {
    // The id the send will carry (propertyDraftToApi resolves it the same way), so the check fits the advertisement.
    int? cityId;
    if (city.trim().isNotEmpty) {
      try {
        cityId = (await _places.catalogue()).cityId(city.trim());
      } catch (_) {
        throw const RegaFailure('unavailable');
      }
    }
    final Map<String, dynamic> json = await _call(() => _client.postJson('/rega/ad-licence/check', <String, dynamic>{
          'number': number,
          'propertyType': propertyType,
          'cityId': cityId,
          if (propertyId != null && propertyId.isNotEmpty) 'propertyId': propertyId,
        }, auth: true));
    return AdLicenceCheck.fromJson(json) ?? (throw const RegaFailure('error'));
  }

  @override
  Future<FalView> fal() async => FalView.fromJson(await _call(() => _client.getJson('/rega/fal', auth: true)));

  @override
  Future<FalCheck> checkFal(String number) async {
    final Map<String, dynamic> json =
        await _call(() => _client.postJson('/rega/fal/check', <String, dynamic>{'number': number}, auth: true));
    final Object? status = json['status'];
    if (status is! String || !const <String>{'verified', 'not_found', 'expired'}.contains(status)) {
      throw const RegaFailure('error');
    }
    return FalCheck(status: status, fal: FalView.fromJson(json['fal']));
  }
}

/// The Arabic for an ad licence answer that is not valid, or for a refusal of the check itself.
String adLicenceAnswerText(String code) => switch (code) {
      'not_found' => 'لم نجد هذا الترخيص لدى الهيئة العامة للعقار — تأكد من الرقم',
      'expired' => 'ترخيص الإعلان منتهي لدى الهيئة العامة للعقار — جدّده ثم تحقق مرة أخرى',
      'city_mismatch' => 'مدينة الترخيص لدى الهيئة لا تطابق مدينة العقار',
      'type_mismatch' => 'نوع العقار في الترخيص لا يطابق نوع العقار في الإعلان',
      'in_use' => 'هذا الترخيص مستخدم في إعلان آخر',
      _ => regaFailureText(code),
    };

/// The Arabic for a FAL answer that is not verified, or for a refusal of the check itself.
String falAnswerText(String code) => switch (code) {
      'not_found' => 'لم نجد رخصة فال بهذا الرقم لدى الهيئة العامة للعقار — تأكد من الرقم',
      'expired' => 'رخصة فال منتهية لدى الهيئة العامة للعقار — جدّدها ثم تحقق مرة أخرى',
      _ => regaFailureText(code),
    };

/// A check that could not be made, in the person's words.
String regaFailureText(String code) => switch (code) {
      'provider_unavailable' => 'منصة الهيئة العامة للعقار لا تستجيب الآن — حاول بعد قليل. لا يمكن إرسال الإعلان قبل التحقق',
      'not_configured' => 'التحقق من التراخيص غير متاح حاليًا — لا يمكن إرسال الإعلان قبل التحقق',
      'too_many_attempts' => 'تحققت مرات كثيرة خلال وقت قصير — حاول بعد ساعة',
      'unavailable' => 'تعذر الاتصال. تحقق من الإنترنت ثم حاول مرة أخرى',
      _ => 'تعذر التحقق الآن، حاول مرة أخرى',
    };
