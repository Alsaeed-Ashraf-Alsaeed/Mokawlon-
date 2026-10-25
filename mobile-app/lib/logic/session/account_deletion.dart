// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/api/api_client.dart';
import '../../data/api/api_config.dart';
import '../../data/api/me_api.dart';
import '../../data/api/secure_token_store.dart';
import '../../data/web_services/functions_api.dart';

/// «حذف الحساب», by build. The Firestore build deletes in one step through the
/// `deleteAccount` function, as it always has. The API build deletes in two
/// (BG, B6): a code to the account's own login number, then the delete with it
/// — a SOFT delete that ends every sign-in inside it. Only the API's has a code
/// step, so the page asks which it holds by its type.
sealed class AccountDeletion {
  const AccountDeletion();

  /// The one place `lib/` asks which build deletes the account.
  static AccountDeletion choose() => ApiConfig.enabled
      ? ApiAccountDeletion(MeApi(ApiClient.fromEnvironment(tokens: SecureTokenStore())))
      : const FunctionsAccountDeletion();
}

/// The Firestore build's: the `deleteAccount` callable.
class FunctionsAccountDeletion extends AccountDeletion {
  const FunctionsAccountDeletion();

  Future<void> delete() => FunctionsApi().deleteAccount();
}

/// The API build's: BG, then B6 with the code it sent.
class ApiAccountDeletion extends AccountDeletion {
  const ApiAccountDeletion(this._me);

  final MeApi _me;

  /// BG: the code, by WhatsApp, to the account's own login number.
  Future<Duration> requestCode() => _me.requestDeleteCode();

  /// B6: the delete. Once it answers, every sign-in of the account is over.
  Future<void> confirm(String code) => _me.deleteMe(code);
}
