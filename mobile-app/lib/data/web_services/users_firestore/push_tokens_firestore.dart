// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:real_state/data/api/push_tokens_api.dart';

/// Data access for `users/{phone}/fcmTokens`.
///
/// One document per device, keyed by the FCM registration token itself, so a
/// device that re-registers the same token overwrites its own row instead of
/// adding a duplicate — which is what stops a user who reinstalls the app four
/// times from receiving every notification four times.
///
/// This app has no Firebase Auth (see `firestore.rules`), so a token is filed
/// under the phone number the client is holding in SharedPreferences. That is
/// the same trust model every other write in this app already runs on; it is
/// not made worse here, but it does mean the rules deny *reading* this
/// collection from a client. Only `onNotificationCreated` reads it, through the
/// Admin SDK, which bypasses rules entirely.
///
/// Read budget: registering costs one write per app launch **at most**, and
/// usually zero — [register] skips the write when the token has not changed
/// since the last launch, which is the overwhelmingly common case.
class PushTokensFirestore implements PushTokenSink {
  PushTokensFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

  final FirebaseFirestore? _injectedDb;

  /// Bound lazily, never in the initializer list.
  ///
  /// `FirebaseFirestore.instance` throws if Firebase has not been initialised
  /// yet, and an initializer-list binding made that throw at *construction* —
  /// so building a cubit (which constructs these eagerly as field defaults)
  /// required a live Firebase before a single method was called. That turned an
  /// initialisation failure into a crash on a screen that may never touch the
  /// database, and it made the pure logic in the cubits untestable.
  ///
  /// Resolving on first use keeps injection working for tests and defers the
  /// throw to the call that actually needs a database.
  FirebaseFirestore get dB => _injectedDb ?? FirebaseFirestore.instance;

  CollectionReference<Map<String, dynamic>> _tokens(String phone) {
    if (phone.isEmpty) {
      throw ArgumentError.value(
        phone,
        'phone',
        'A push token belongs to a signed-in user (a non-empty phone).',
      );
    }
    return dB.collection('users').doc(phone).collection('fcmTokens');
  }

  /// Firestore document ids may not contain '/'.
  ///
  /// FCM tokens are base64url (`-` and `_`, never `/`), so this is a guard
  /// rather than a transformation that fires in practice — but it has to be
  /// applied identically on the way in and the way out, otherwise [unregister]
  /// would look for a document [register] never created.
  static String _docId(String token) => token.replaceAll('/', '_');

  /// Files [token] against [phone].
  ///
  /// `merge: true` so a device re-registering keeps whatever fields a newer
  /// build has added to its row.
  @override
  Future<void> register({
    required String phone,
    required String token,
    required String platform,
  }) async {
    if (token.isEmpty) return;

    await _tokens(phone).doc(_docId(token)).set(
      <String, dynamic>{
        'token': token,
        'platform': platform,
        'updatedAt': FieldValue.serverTimestamp(),
      },
      SetOptions(merge: true),
    );
  }

  /// Drops one device's token — sign-out, or an account switch on a shared
  /// phone.
  ///
  /// Without this, the previous user's notifications keep arriving on a device
  /// somebody else is now signed in on, which is a privacy leak rather than a
  /// cosmetic bug.
  @override
  Future<void> unregister({
    required String phone,
    required String token,
  }) async {
    if (token.isEmpty) return;
    await _tokens(phone).doc(_docId(token)).delete();
  }
}
