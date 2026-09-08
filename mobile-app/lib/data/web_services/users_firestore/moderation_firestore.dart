// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:cloud_firestore/cloud_firestore.dart';

import '../../models/content_report_model.dart';

/// Data access for the two App Store Guideline 1.2 obligations that need to
/// outlive a single device: content reports, and each user's block list.
///
/// Reports go to a top-level `reports` collection rather than under either
/// party's document. Filing under the reporter would let the reported user
/// delete the evidence along with their account; filing under the reported user
/// would mean a client needs write access to a stranger's subtree to report
/// them, which is exactly the permission an abuser wants.
///
/// Blocks are mirrored to `users/{phone}/blocked/{blockedPhone}` so the list
/// survives a reinstall or a device change. The *authoritative* copy for
/// filtering is the local one in [BlockedUsers] — a feed must be filterable
/// synchronously while scrolling, and a block must keep working offline.
///
/// This app has no Firebase Auth, so `reporterPhone` and the owning phone of a
/// block list are both self-asserted from SharedPreferences, like every other
/// write in this codebase. Neither is a security boundary; see `firestore.rules`.
class ModerationFirestore {
  ModerationFirestore({FirebaseFirestore? firestore}) : _injectedDb = firestore;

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

  CollectionReference<Map<String, dynamic>> get _reports =>
      dB.collection('reports');

  CollectionReference<Map<String, dynamic>> _blocked(String phone) =>
      dB.collection('users').doc(phone).collection('blocked');

  /// Files [report]. Throws on failure so the sheet can tell the user it did
  /// not go through — a report that silently vanishes is worse than no report
  /// button, because the user believes it was sent.
  Future<void> submitReport(ContentReport report) async {
    await _reports.add(report.toJson());
  }

  /// Records that [ownerPhone] no longer wants to see [blockedPhone].
  ///
  /// Best effort by design: the local list has already been updated by the time
  /// this runs, so a failed write costs the user a block that does not follow
  /// them to their next device, not a block that does not work.
  Future<void> block({
    required String ownerPhone,
    required String blockedPhone,
  }) async {
    if (ownerPhone.isEmpty || blockedPhone.isEmpty) return;
    await _blocked(ownerPhone).doc(blockedPhone).set(<String, dynamic>{
      'phone': blockedPhone,
      'createdAt': DateTime.now().toIso8601String(),
    });
  }

  Future<void> unblock({
    required String ownerPhone,
    required String blockedPhone,
  }) async {
    if (ownerPhone.isEmpty || blockedPhone.isEmpty) return;
    await _blocked(ownerPhone).doc(blockedPhone).delete();
  }

  /// The phones [ownerPhone] has blocked, for seeding the local list at sign-in.
  ///
  /// Bounded, like every other sync in the app (`favourites_firestore.dart`
  /// caps at 200, `ideabooks_firestore.dart` at `kMaxIdeabooks`). This was
  /// the one unbounded query in the client, and it ran on every cold start.
  Future<List<String>> fetchBlocked(String ownerPhone) async {
    if (ownerPhone.isEmpty) return <String>[];
    final QuerySnapshot<Map<String, dynamic>> snapshot =
        await _blocked(ownerPhone).limit(200).get();
    return snapshot.docs.map((doc) => doc.id).toList();
  }
}
