// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_functions/cloud_functions.dart';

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
}
