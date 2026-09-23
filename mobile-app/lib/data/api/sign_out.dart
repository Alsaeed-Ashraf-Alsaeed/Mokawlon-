// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// The API build's sign-out (55c). The ORDER and the completeness are the
/// contract, which is why it lives here, over parameters, where a test holds
/// it rather than inline in the profile page:
///
///   1. read this device's filed push token FIRST — the local unbind forgets
///      it, and A5 needs it to retire the token in the same transaction as the
///      session;
///   2. unbind locally (the refresh subscription and the filed-token memory);
///      no remote delete, because A5 does it — and the subscription must be
///      gone before step 5, or the fresh token FCM mints after a delete would
///      be filed again for the account signing out;
///   3. A5 — revoke the session, forget the Postgres copy of the token, clear
///      the keystore;
///   4. end the Firebase session. The API never makes one, but an install
///      UPGRADED from the Firestore build still holds that build's, and it
///      refreshes itself (c8, 55c-1). A no-op on a fresh install;
///   5. kill the push token at FCM: a server-side forget ends only its own
///      store's copy, and an upgraded install's token is also filed under the
///      old phone in Firestore, where the live sender still reads it
///      (`killPushToken`). Owed and retried when FCM cannot be reached;
///   6. forget the stored phone. The tokens and the phone go together, or the
///      next launch finds a phone with no tokens behind it — the half-session
///      `resolveStoredPhone` guards at launch, which a button must never reach
///      on purpose (c8, 55b-1).
///
/// EVERY step runs whatever the one before it did, and nothing is thrown to
/// the caller: the page's own sign-out after this call — the globals, the
/// device stores, the restart — has to run, as it does on the Firestore build,
/// whose two calls cannot throw. A thrown keystore error used to stop the page
/// mid-way, spinner up and the account still in memory. A failure goes to
/// [onFailure] with its step; the launch guard is the backstop for a phone
/// that could not be forgotten.
///
/// Known to stay open after one tap, and not a closed list:
///   * FCM unreachable: the kill is owed, and until the next launch or sign-in
///     finishes it, any server still filing the token can deliver to this
///     install — the Firestore copy on an upgraded one, the Postgres copy when
///     A5 was unreachable too;
///   * A5 unreachable AND the keystore delete refused: the tokens stay live,
///     and the next launch signs the account back in through `/me`;
///   * the Postgres copy A5 could not reach stays filed until the sender
///     prunes it — which it can only do once the kill has made FCM refuse it.
Future<void> apiSignOut({
  required String? Function() filedPushToken,
  required Future<void> Function() unbindLocally,
  required Future<void> Function(String? pushToken) logout,
  required Future<void> Function() endFirebaseSession,
  required Future<void> Function() killDeviceToken,
  required Future<void> Function() forgetStoredPhone,
  required void Function(String step, Object error) onFailure,
}) async {
  final String? token = filedPushToken();
  try {
    await unbindLocally();
  } catch (e) {
    onFailure('unbind', e);
  }
  try {
    await logout(token);
  } catch (e) {
    onFailure('logout', e);
  }
  try {
    await endFirebaseSession();
  } catch (e) {
    onFailure('firebase', e);
  }
  try {
    await killDeviceToken();
  } catch (e) {
    onFailure('kill', e);
  }
  try {
    await forgetStoredPhone();
  } catch (e) {
    onFailure('phone', e);
  }
}
