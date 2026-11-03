// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/api/api_client.dart';
import '../../data/api/me_api.dart';
import '../../data/api/secure_token_store.dart';

/// «حذف الحساب», in two steps (BG, B6): a code to the account's own login
/// number, then the delete with it — a SOFT delete that ends every sign-in
/// inside it.
class AccountDeletion {
  const AccountDeletion(this._me);

  /// The build's API, signed with the stored session.
  factory AccountDeletion.fromEnvironment() =>
      AccountDeletion(MeApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())));

  final MeApi _me;

  /// BG: the code, by WhatsApp, to the account's own login number.
  Future<Duration> requestCode() => _me.requestDeleteCode();

  /// B6: the delete. Once it answers, every sign-in of the account is over.
  Future<void> confirm(String code) => _me.deleteMe(code);
}
