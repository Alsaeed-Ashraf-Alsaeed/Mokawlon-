// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../main.dart' show userPhone;

/// Who is signed in, for a screen that refuses to publish without somebody or
/// keys a draft by them.
class SignedIn {
  const SignedIn._();

  /// The signed-in phone, or `''` when nobody is — a guest included.
  ///
  /// The keystore's tokens are the identity, and [userPhone] is the phone `/me`
  /// named for them — assigned at launch (`setUserPhone`) and at every sign-in
  /// (`rememberSignedIn`), cleared at sign-out.
  ///
  /// Not `UsersCubit.phone`, which answers a different question — the phone
  /// the cubit's own calls carry.
  static String get phone => userPhone ?? '';
}
