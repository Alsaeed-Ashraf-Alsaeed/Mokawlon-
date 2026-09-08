// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

/// The app's Firebase sign-in state.
///
/// ## Why this exists
///
/// Until now identity was a phone number the client kept in `SharedPreferences`
/// and passed around itself, so every request reaching Firestore was
/// unauthenticated — `request.auth` was always null. The header of
/// `firestore.rules` spells out the consequence: no rule could express "only
/// the owner may edit this", because the database had no way to tell one
/// anonymous caller from another.
///
/// `verifyOtp` now mints a Firebase custom token whose uid **is** the phone
/// number, but only after the WhatsApp code matched a peppered hash it holds
/// server-side. Exchanging that token here is what finally gives Firestore an
/// identity it can check, and it is why the rules can eventually say
/// `request.auth.uid == phone`.
///
/// ## What makes it safe
///
/// The uid being a phone number is not a weakness: a client never *claims* a
/// uid, it presents a token signed with the project's private key, which lives
/// in Google's IAM and never in the app. A token that is unsigned, or signed by
/// anyone else, is refused by Firebase — verified against this project by
/// attempting exactly that forgery.
///
/// The token is a bearer credential, so it is exchanged and dropped. Nothing
/// here writes it to disk or to a log; `FirebaseAuth` keeps the resulting
/// session in the platform's own secure storage and refreshes it on its own.
class Session {
  const Session._();

  static FirebaseAuth get _auth => FirebaseAuth.instance;

  /// Phone number of the signed-in user, or `null` when there is no session.
  ///
  /// This is the uid, so it is the same value `request.auth.uid` carries in a
  /// security rule — which is what makes a rule and this getter agree.
  static String? get phone => _auth.currentUser?.uid;

  static bool get isSignedIn => _auth.currentUser != null;

  /// Exchanges [sessionToken] for a Firebase session.
  ///
  /// Returns whether a session now exists. Deliberately reports failure rather
  /// than throwing: during the migration the app still works unauthenticated,
  /// so a Firebase outage must not turn a correct WhatsApp code into a failed
  /// login. Once `firestore.rules` requires `request.auth.uid`, a `false` here
  /// becomes fatal to the login and this call site has to start refusing —
  /// see the note in [signIn]'s caller.
  static Future<bool> signIn(String? sessionToken, {String? expectedUid}) async {
    if (sessionToken == null || sessionToken.isEmpty) {
      debugPrint('Session: verifyOtp returned no token; staying anonymous.');
      return false;
    }
    try {
      final UserCredential credential =
          await _auth.signInWithCustomToken(sessionToken);
      return credential.user != null;
    } on FirebaseAuthException catch (e) {
      // `code` is safe to log; the token and the credential are not.
      debugPrint('Session: sign-in refused (${e.code}).');
      return false;
    } catch (e) {
      // Not every throw from here means the sign-in failed.
      //
      // `firebase_auth`'s Pigeon layer decodes the native result into
      // `PigeonUserDetails`, and that cast can throw a `TypeError` when the
      // native SDK returns a shape the generated Dart code does not expect —
      // *after* Firebase has already signed the user in. Observed on a real
      // Pixel: `verifyOtp` returned 200 with a minted token, the token
      // exchange succeeded, and the login still failed, because the exception
      // arrived instead of the credential.
      //
      // So the credential is not the only evidence a session exists; `_auth`
      // itself is. Asking it directly is what tells a genuine refusal apart
      // from a parse failure over a session that is already live.
      //
      // [expectedUid] keeps that from admitting the wrong person: a leftover
      // session from a previous user would otherwise satisfy "someone is
      // signed in" and log this one in as them.
      //
      // Compared by digits, not by string: the uid is `+` followed by digits
      // while callers hold the number in whatever shape the UI collected it,
      // and a `+` of difference must not quietly turn this into a no-op.
      final User? user = _auth.currentUser;
      if (user != null &&
          (expectedUid == null || _sameNumber(user.uid, expectedUid))) {
        debugPrint('Session: recovered a live session after ${e.runtimeType}.');
        return true;
      }
      debugPrint('Session: sign-in failed unexpectedly.');
      return false;
    }
  }

  static String _digits(String value) =>
      value.replaceAll(RegExp(r'[^0-9]'), '');

  static bool _sameNumber(String a, String b) => _digits(a) == _digits(b);

  /// Whether [phone] is signed in and stale — signed into this app by the old
  /// path, with no Firebase session behind it.
  ///
  /// Everyone who logged in before this change is in that state: their phone
  /// sits in `SharedPreferences` and nothing else. It works today, because the
  /// rules still allow unauthenticated access. It stops working the moment
  /// `firestore.rules.next` is deployed — not with an error, but with screens
  /// that quietly come back empty, which is the worst way for it to fail.
  ///
  /// There is no way to repair it silently: a session can only be issued
  /// against a WhatsApp code, so the user has to log in once more. This is how
  /// the app knows to ask.
  ///
  /// Acted on ahead of the rules, not alongside them — see
  /// [migrationRequired] for why that ordering is the whole point.
  static bool needsReauth(String? storedPhone) {
    if (storedPhone == null || storedPhone.isEmpty) return false;
    if (storedPhone == 'guest') return false;
    return !isSignedIn;
  }

  /// Whether a stale sign-in should force the login screen.
  ///
  /// On, and deliberately *ahead* of the rules rather than alongside them.
  ///
  /// Rules apply to every client the instant they are deployed; an app update
  /// arrives gradually, over days. Turning this on in the same release that
  /// deploys `firestore.rules.next` would therefore break exactly the people
  /// who had not updated yet — the rules would be live for them while the
  /// sign-in that satisfies those rules was not.
  ///
  /// Doing it first inverts that. The re-login spreads out as people update,
  /// while unauthenticated access still works, so a user who has not updated
  /// notices nothing. By the time the rules land, everyone holding the new app
  /// already has a session and the change breaks no one.
  ///
  /// The logout itself costs the same whenever it happens; this only chooses to
  /// spend it while the rules are still permissive, which is the one window
  /// where getting it wrong is harmless.
  static const bool migrationRequired = true;

  /// Ends the Firebase session.
  ///
  /// Never throws: sign-out is called from paths that are already tearing the
  /// user's state down — clearing the stored phone, retiring the push token —
  /// and none of them can meaningfully recover from a failure here. Leaving a
  /// session behind on a device someone just signed out of is the one outcome
  /// worth shouting about, so it is logged.
  static Future<void> signOut() async {
    try {
      await _auth.signOut();
    } catch (e) {
      debugPrint('Session: sign-out failed, session may persist on device.');
    }
  }
}
