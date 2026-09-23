// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'tokens.dart';

/// What the API build starts as (55b, 55b fix): on this build the TOKENS are
/// the identity and the stored phone is a cache of `/me`'s answer. The phone
/// and the tokens can disagree THREE ways; two are decided here, and nowhere
/// else:
///
///   * tokens present, phone missing → ask `/me` and keep its phone (the
///     first launch after a sign-in on a device whose preferences were
///     cleared); `/me` not answering keeps the launch guest-less but does not
///     sign the phone out — the tokens are still there;
///   * phone present, tokens ABSENT → sign out: a stored phone with nothing
///     behind it is a half-session — a signed-in shell where every bearer call
///     is refused and no screen leads back (c8, 55b). The twin of the
///     Firestore build's `Session.needsReauth`. The trade, stated: a keystore
///     that cannot be read at launch (a known failure of the plugin after an
///     OS upgrade) signs the user out rather than leaving them stranded — the
///     same answer an unreadable store gives every request.
///
/// The third — a stored phone and tokens naming DIFFERENT accounts — is NOT
/// decided (c8, 55b): not reachable today (a failed token write throws out of
/// sign-in rather than leaving a stale pair, and a sign-out only removes —
/// `apiSignOut` runs every step whatever the others did, so a keystore that
/// refuses the delete leaves tokens WITHOUT a phone, the first case above,
/// never a pair),
/// and bounded if it ever happened (the API answers to the tokens; only the
/// phone-keyed local lists — blocked, saved — would be the other account's).
/// When it needs deciding, the check is local and costs no request: store the
/// tokens' `accountId` beside the phone and compare.
///
/// Pure over its two stores, so a test hands it a phone and an empty store.
/// Answers the phone the app should start with, or null for a guest launch.
Future<String?> resolveStoredPhone({
  required String? storedPhone,
  required TokenStore tokens,
  required Future<String> Function() phoneFromMe,
  required Future<void> Function(String phone) storePhone,
  required Future<void> Function() forgetPhone,
}) async {
  final Tokens? t = await tokens.read();
  if (storedPhone != null && t == null) {
    await forgetPhone();
    return null;
  }
  if (storedPhone == null && t != null) {
    try {
      final String phone = await phoneFromMe();
      if (phone.isNotEmpty) {
        await storePhone(phone);
        return phone;
      }
    } catch (_) {
      // Nothing answered; the tokens stand and the next launch asks again.
    }
    return null;
  }
  return storedPhone;
}
