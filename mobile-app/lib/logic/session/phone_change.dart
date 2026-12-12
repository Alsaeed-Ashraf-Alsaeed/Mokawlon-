// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/api/api_client.dart';
import '../../data/api/me_api.dart';
import '../../data/api/secure_token_store.dart';
import '../../data/models/company_model.dart';

/// «تغيير رقم الجوال» (legal issue 28-a, batch B; the server's 0578), in two
/// steps: a code to the account's own number and one to the new number, sent
/// together, then the change with both. The number left never signs in again,
/// and every other sign-in of the account ends; this device stays signed in.
class PhoneChange {
  const PhoneChange(this._me);

  /// The build's API, signed with the stored session.
  factory PhoneChange.fromEnvironment() => PhoneChange(MeApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())));

  final MeApi _me;

  /// The two codes, by WhatsApp. Answers the new number as the server stores it.
  Future<String> request(String newPhone) async => (await _me.requestPhoneChange(newPhone)).newPhone;

  /// The change, with both codes: the account as it now is.
  Future<UserModel> confirm(String oldCode, String newCode) => _me.confirmPhoneChange(oldCode, newCode);
}
