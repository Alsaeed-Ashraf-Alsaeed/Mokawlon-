import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/web_services/users_firestore/moderation_firestore.dart';

/// The set of phone numbers the person using this device has blocked.
///
/// App Store Guideline 1.2 requires "a mechanism for users to block abusive
/// users". What Apple checks is that the blocking user stops seeing the blocked
/// user — not that the block is enforced server-side, which this app could not
/// do anyway: there is no Firebase Auth, so Firestore cannot tell one caller
/// from another.
///
/// So the block list is **local first**:
///
/// * [contains] is synchronous, because feeds filter while scrolling and an
///   async check would mean a blocked card renders for a frame and then jumps.
/// * It works offline and for guests, who can browse and therefore need it.
/// * It is mirrored to Firestore by [ModerationFirestore] for signed-in users
///   so it follows them to a new device, but a failed mirror never costs the
///   block on this device.
///
/// A singleton rather than a cubit: feeds, chat, and profile pages all consult
/// it, several of them from inside data-layer mapping code that has no
/// BuildContext to read a provider from.
class BlockedUsers extends ChangeNotifier {
  BlockedUsers._();

  static final BlockedUsers instance = BlockedUsers._();

  static const String _prefsKey = 'blockedPhones';

  final Set<String> _blocked = <String>{};
  final ModerationFirestore _remote = ModerationFirestore();

  SharedPreferences? _prefs;

  /// Blocked phones, for the "المحظورون" management screen.
  List<String> get all => List<String>.unmodifiable(_blocked);

  bool get isEmpty => _blocked.isEmpty;

  /// True when [phone] should be hidden from the current user.
  ///
  /// Null-tolerant so callers can pass a model field straight in without
  /// repeating the same null check at every feed.
  bool contains(String? phone) => phone != null && _blocked.contains(phone);

  /// Loads the list from disk. Call once, before the first frame.
  ///
  /// Never throws: a device that cannot read its own preferences must still
  /// launch, and the cost is a block list that looks empty until next launch.
  Future<void> load() async {
    try {
      _prefs = await SharedPreferences.getInstance();
      _blocked
        ..clear()
        ..addAll(_prefs?.getStringList(_prefsKey) ?? const <String>[]);
    } catch (e, s) {
      debugPrint('BlockedUsers.load failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Merges the server's copy in once the app knows who the user is.
  ///
  /// A union, not a replace: a block made offline on this device has not
  /// reached Firestore yet, and must not be undone by a sync that predates it.
  Future<void> syncFromServer(String ownerPhone) async {
    if (ownerPhone.isEmpty) return;
    try {
      final List<String> remote = await _remote.fetchBlocked(ownerPhone);
      if (remote.isEmpty) return;
      final int before = _blocked.length;
      _blocked.addAll(remote);
      if (_blocked.length != before) {
        await _persist();
        notifyListeners();
      }
    } catch (e, s) {
      debugPrint('BlockedUsers.syncFromServer failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Blocks [phone] for the user identified by [ownerPhone] (empty for guests).
  ///
  /// The local list is updated and persisted first, so the UI can hide the
  /// content immediately and the block survives even if the mirror write fails.
  Future<void> block(String phone, {required String ownerPhone}) async {
    if (phone.isEmpty || _blocked.contains(phone)) return;

    _blocked.add(phone);
    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    try {
      await _remote.block(ownerPhone: ownerPhone, blockedPhone: phone);
    } catch (e, s) {
      debugPrint('BlockedUsers.block mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  Future<void> unblock(String phone, {required String ownerPhone}) async {
    if (!_blocked.remove(phone)) return;

    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    try {
      await _remote.unblock(ownerPhone: ownerPhone, blockedPhone: phone);
    } catch (e, s) {
      debugPrint('BlockedUsers.unblock mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Drops the in-memory list on sign-out.
  ///
  /// The persisted copy stays: it is this *device's* list, it covers guests
  /// too, and re-reading it costs nothing. Clearing it here would mean signing
  /// out silently unblocks everyone.
  void clearInMemory() {
    _blocked.clear();
    notifyListeners();
  }

  Future<void> _persist() async {
    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setStringList(_prefsKey, _blocked.toList());
    } catch (e, s) {
      debugPrint('BlockedUsers._persist failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }
}
