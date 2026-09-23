// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// The device-level end of an install's push token (55c fix, c8's 55c-1),
/// over parameters so a test holds the order that lets it outlive a dead
/// signal.
///
/// Why at FCM rather than at a server: a server-side forget removes only the
/// copy its own store holds, and an install upgraded from the Firestore build
/// carries a copy the API never filed — the Firestore build's, under the old
/// phone, which the live Cloud Function still sends to. A signed-out install's
/// token is still VALID, and FCM delivers to every copy of a valid token;
/// pruning only ever removes tokens FCM refuses. Deleted at FCM, every copy,
/// wherever it is filed, becomes one FCM answers `UNREGISTERED`.
///
/// The owed mark is written BEFORE the attempt: a kill that never returns —
/// no signal, or the process ended mid-call — is still a kill owed, and the
/// next launch finishes it.
Future<void> killPushToken({
  required Future<void> Function() deleteAtFcm,
  required Future<void> Function(bool owed) markOwed,
}) async {
  await markOwed(true);
  await deleteAtFcm();
  await markOwed(false);
}

/// Finishes a kill an offline sign-out owed. Never throws: a failure keeps the
/// mark for the next try and goes to [onFailure].
Future<void> finishOwedPushTokenKill({
  required Future<bool> Function() isOwed,
  required Future<void> Function() deleteAtFcm,
  required Future<void> Function(bool owed) markOwed,
  required void Function(Object error) onFailure,
}) async {
  try {
    if (!await isOwed()) return;
    await deleteAtFcm();
    await markOwed(false);
  } catch (e) {
    onFailure(e);
  }
}

/// One run at a time: a caller arriving while a run is in flight shares that
/// run instead of starting a second. [PushService.finishOwedKill] has two
/// callers — the launch, unawaited, and [PushService.bind], awaited before it
/// reads a token — and without this, two finishes in the same second would
/// lean on FCM ordering two deletes as they were issued, which nothing here
/// measured (c8, 55c hardening).
class SingleFlight {
  Future<void>? _running;

  Future<void> run(Future<void> Function() body) =>
      _running ??= body().whenComplete(() => _running = null);
}
