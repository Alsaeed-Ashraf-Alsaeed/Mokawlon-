// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../main.dart' show isGuestUser, userPhone;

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

  /// Whether somebody is signed in on this device: not the guest the welcome screen's «المتابعة كزائر» makes ([isGuestUser], the
  /// flag «حسابي» reads to tell a guest from an account) and a phone behind the session ([phone]).
  static bool get isIn => !isGuestUser && phone.isNotEmpty;

  /// The account a save is filed under: [phone] when somebody is signed in, `''` for a guest. The saved stores refuse `''`
  /// (a guest saves nothing, the owner, 24 Nov 2026), and every save door asks [isIn] first and says why it saved nothing.
  static String get account => isIn ? phone : '';
}
