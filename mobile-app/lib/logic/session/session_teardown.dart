// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../../data/api/api_client.dart' show ApiException;
import '../../data/api/api_messages.dart' show apiMessage;
import '../push/token_kill.dart' show SingleFlight;

final SingleFlight _teardown = SingleFlight();

/// One teardown of this device's session at a time (58b). The page's sign-out
/// and a session the API ended can arrive together — A5 answered 401 for a
/// session already ended elsewhere reports an end while the page is signing
/// out — and a second teardown would restart the app twice and tell the person
/// they were signed out by something other than their own tap. Whichever
/// starts first runs; the other joins it, and its own steps never run.
Future<void> tearDownSession(Future<void> Function() steps) => _teardown.run(steps);

/// What the app does when the API has ended its session (58b): nothing for a
/// guest, or for a device already torn down; otherwise this device's sign-out
/// without A5 (the API has already ended it), back to the welcome screen, and
/// one sentence saying why — the code's own, from `kApiMessages`.
///
/// THE SENTENCE IS GENERIC ON PURPOSE, and it reads the `code`, never the
/// `reason`. It appears on whichever device meets the 401 — the thief's
/// included, when the end was a detected theft or «sign out of all devices»
/// from the owner's other phone — so naming the cause would tell a thief they
/// were caught. A suspended person still learns it: A2 answers
/// `account_unavailable` at their next sign-in (c8, 58b audit).
///
/// Before this the session could end — signed out elsewhere, «sign out of all
/// devices», a detected theft, a suspension, the ninety days — and the app kept
/// a signed-in shell whose every call was refused, with no screen leading back.
Future<void> onSessionEnded(
  String code, {
  required bool Function() signedIn,
  required Future<void> Function(Future<void> Function() steps) tearDown,
  required Future<void> Function() signOutLocally,
  required Future<void> Function() backToGuest,
  required void Function(String message) tell,
}) async {
  if (!signedIn()) return;
  await tearDown(() async {
    await signOutLocally();
    await backToGuest();
    tell(apiMessage(ApiException(401, code)));
  });
}
