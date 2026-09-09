// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';

import '../nafath/nafath_gate.dart';

/// The app's callable Cloud Functions, behind one seam.
///
/// Region is pinned to `TRIGGER_REGION` in `functions/index.js` — a callable
/// invoked in the wrong region is a 404 dressed as `not-found`, and the
/// default (`us-central1`) matching today is a coincidence this constant
/// refuses to depend on.
class FunctionsApi {
  FunctionsApi({FirebaseFunctions? functions}) : _injected = functions;

  static const String region = 'us-central1';

  final FirebaseFunctions? _injected;

  FirebaseFunctions get _functions =>
      _injected ?? FirebaseFunctions.instanceFor(region: region);

  /// Deletes the signed-in account through the server, completely.
  ///
  /// The server walk is the only one that can finish the job:
  /// `firestore.rules.next` refuses every client delete of a review — the
  /// account's own included, that is what makes reviews worth reading — and
  /// the client walk never reached `hires`, the reviews this user wrote on
  /// other people's profiles, or the Auth record itself.
  ///
  /// The callable is **resumable**: it answers `{done, deleted}` and stops
  /// early rather than time out, so this loops until `done`. The cap is a
  /// safety net against a server bug answering `done: false` forever — at 25
  /// rounds something is wrong and the honest move is to fail loudly, which
  /// still leaves the account resumable on the next attempt.
  Future<void> deleteAccount() async {
    final HttpsCallable callable = _functions.httpsCallable(
      'deleteAccount',
      options: HttpsCallableOptions(timeout: const Duration(minutes: 2)),
    );

    for (int round = 0; round < 25; round++) {
      final HttpsCallableResult<dynamic> result = await callable.call();
      final dynamic data = result.data;
      if (data is Map && data['done'] == true) return;
    }
    throw StateError('deleteAccount never finished after 25 rounds');
  }

  /// Steps a moderator up, and returns whether it worked.
  ///
  /// ## Why /admin asks for a second thing
  ///
  /// A moderator is a phone number, and the only proof of a phone number in
  /// this product is a code sent to it. So one SIM swap was the whole admin
  /// surface: the complaints register with every complainant's name, phone and
  /// national ID, contractors' commercial registrations, and the takedown
  /// controls over everyone's content.
  ///
  /// `elevateModerator` checks a TOTP code against a secret in `serverConfig`,
  /// which `firestore.rules` denies to every client in both directions, then
  /// writes a `modUntil` claim that lasts twelve hours.
  ///
  /// ## The refresh is not optional
  ///
  /// The claim lands on the Firebase user record, not on the ID token this
  /// device is already holding — and `firestore.rules` reads the TOKEN. Without
  /// `getIdToken(true)` the code is accepted and every moderator read goes on
  /// being refused, which is the most confusing possible outcome.
  Future<ModeratorElevation> elevateModerator(String code) async {
    try {
      await _functions.httpsCallable('elevateModerator').call<dynamic>(
        <String, dynamic>{'code': code},
      );
    } on FirebaseFunctionsException catch (e) {
      if (e.message == 'not_enrolled' || e.code == 'failed-precondition') {
        return ModeratorElevation.notEnrolled;
      }
      if (e.message == 'wrong_code' || e.code == 'permission-denied') {
        return ModeratorElevation.wrongCode;
      }
      // Five guesses per fifteen minutes, per moderator. Told apart from a
      // plain wrong code on purpose: the window refills on its own, so the
      // moderator needs to know to wait rather than to keep trying — see
      // `totp.budgetFor` and the note in SECURITY.md.
      if (e.message == 'too_many_attempts' || e.code == 'resource-exhausted') {
        return ModeratorElevation.tooManyAttempts;
      }
      return ModeratorElevation.failed;
    } catch (_) {
      return ModeratorElevation.failed;
    }

    final User? user = FirebaseAuth.instance.currentUser;
    if (user == null) return ModeratorElevation.failed;
    try {
      await user.getIdToken(true);
    } catch (_) {
      // The claim is written; this device simply did not pick it up. Reporting
      // failure is the honest answer, because nothing works until it does, and
      // retrying costs one more code.
      return ModeratorElevation.failed;
    }
    return ModeratorElevation.ok;
  }

  /// Asks the server to open a النفاذ الوطني الموحد verification, and returns
  /// the URL to send the browser to.
  ///
  /// The client decides **nothing** here — not whether the feature is on, not
  /// which provider runs, not whether this account already holds a badge. A
  /// client that could decide any of that could grant itself the flag that lets
  /// it publish a regulated property advertisement, so every refusal below is
  /// the server's, carried back as a code and turned into Arabic by
  /// `nafathMessage`.
  ///
  /// Throws [NafathStartFailure] with that code. `not_configured` is the honest
  /// answer today and will be until Elm/TCC issue credentials — it is not a
  /// fault on the user's side and the screen must not word it as one.
  Future<String> startNafath() async {
    try {
      final HttpsCallableResult<dynamic> result =
          await _functions.httpsCallable('nafathStart').call<dynamic>();
      final dynamic data = result.data;
      final Object? url = data is Map ? data['authorizeUrl'] : null;
      if (url is! String || url.isEmpty) {
        throw const NafathStartFailure('error');
      }
      return url;
    } on FirebaseFunctionsException catch (e) {
      // The message carries the code; `e.code` is the HTTP-ish class it was
      // raised as. Twenty starts a day, per account — the window refills on its
      // own, which is why exhaustion is told apart from a plain failure.
      final String message = e.message ?? '';
      if (kNafathMessages.containsKey(message)) {
        throw NafathStartFailure(message);
      }
      if (e.code == 'resource-exhausted') {
        throw const NafathStartFailure('too_many_attempts');
      }
      if (e.code == 'failed-precondition') {
        throw const NafathStartFailure('not_configured');
      }
      throw const NafathStartFailure('error');
    } on NafathStartFailure {
      rethrow;
    } catch (_) {
      throw const NafathStartFailure('error');
    }
  }
}

/// A refusal from `nafathStart`, carrying the server's own code so the screen
/// can render the one Arabic sentence that matches it.
class NafathStartFailure implements Exception {
  const NafathStartFailure(this.code);

  final String code;

  String get message => nafathMessage(code);

  @override
  String toString() => 'NafathStartFailure($code)';
}

/// What came back from a step-up attempt.
///
/// `notEnrolled` is separate from `wrongCode` because only one of them is
/// fixable by typing more carefully — the other needs
/// `tools/enrol-moderator.mjs` run from a laptop.
enum ModeratorElevation { ok, wrongCode, notEnrolled, tooManyAttempts, failed }
