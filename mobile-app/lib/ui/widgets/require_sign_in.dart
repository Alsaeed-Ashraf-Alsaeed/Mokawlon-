// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/widgets.dart';

import '../../logic/session/signed_in.dart';
import '../../shared.dart';

/// What a guest is told at a door that needs an account: «حسابي»'s own sentence (the profile page's `_requireSignIn` and the
/// guest card under it), and now every save door's — the heart on a contractor, a property or a listing, the bookmark on a
/// project, and the save into a دفتر أفكار (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are
/// signed in»). One place, so the site's tests read one line.
const String kSignInToUseAccount = 'سجل الدخول لاستخدام حسابك';

/// The signed-in account a save door files under, or null after saying [kSignInToUseAccount] when nobody is signed in — the door
/// then saves nothing. The heart stays on screen for a guest, drawn as not saved; the tap is what is answered here.
///
/// Asks [SignedIn.isIn], the one check: [isGuestUser] and the session's phone, as «حسابي» reads them.
String? signedInOrToast(BuildContext context) {
  if (!SignedIn.isIn) {
    showAlertToast(kSignInToUseAccount, context);
    return null;
  }
  return SignedIn.account;
}
