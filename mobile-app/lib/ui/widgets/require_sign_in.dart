// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/widgets.dart';

import '../../logic/session/signed_in.dart';
import '../../main.dart' show isGuestUser, restartApp, userPhone;
import '../../shared.dart';

/// What a guest is told at a door that needs an account: «حسابي»'s own sentence (the profile page's `_requireSignIn` and the
/// guest card under it), and now every save door's — the heart on a contractor, a property or a listing, the bookmark on a
/// project, and the save into a دفتر أفكار (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are
/// signed in»). One place, so the site's tests read one line.
const String kSignInToUseAccount = 'سجل الدخول لاستخدام حسابك';

/// The word on a guest's way in: the home header's chip and the ideabooks page's button. (The guest's bar tab reads «دخول», its own
/// shorter word, and takes the same door by `home_page.dart`'s own `openSignIn`.)
const String kSignInLabel = 'تسجيل الدخول';

/// A guest's way in, one action: the home header's «تسجيل الدخول» chip does it, and so does the ideabooks page's button. The guest
/// flag and the phone are dropped and the app restarts into the welcome screen, which offers both «تسجيل الدخول» and «إنشاء حساب»
/// (the in-memory globals outlive a `Phoenix.rebirth`, so clearing them is what lands the rebirth there and not back on the feed).
void signInFromGuest(BuildContext context) {
  isGuestUser = false;
  userPhone = null;
  restartApp(context);
}

/// The signed-in account a save door files under, or null after saying [kSignInToUseAccount] when nobody is signed in — the door
/// then saves nothing. The heart stays on screen for a guest, drawn as not saved; the tap is what is answered here.
///
/// Asks [SignedIn.isIn], the one check: [isGuestUser] and the session's phone, as «حسابي» reads them.
///
/// [ideabookOwner] is the other half: whose account the save is filed under once it is allowed.
String? signedInOrToast(BuildContext context) {
  if (!SignedIn.isIn) {
    showAlertToast(kSignInToUseAccount, context);
    return null;
  }
  return SignedIn.account;
}

/// The account EVERY ideabook door files under — the save sheet, «+», the tile's bookmark filled again, the book's rename, delete,
/// note and remove, and the shelf's read again — resolved one way, here: the phone [UsersCubit] names ([cubitPhone]) when it has
/// read «me», else the session's own ([SignedIn.account]), which is what the shelf was loaded for (`loadDeviceStores`). Doors had
/// two ways: save and create fell back to the session, the rest passed the cubit's phone bare, so a bookmark tapped filled in the
/// moment between a sign-in and the cubit's read said «أُزيلت من دفاترك» while the shelf, refusing an owner of nobody, removed
/// nothing (the review of fixI, 24 Nov 2026). `''` for a guest: the shelf refuses it.
String ideabookOwner(String cubitPhone) => cubitPhone.isNotEmpty ? cubitPhone : SignedIn.account;
