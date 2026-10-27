// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/api/api_config.dart';
import '../../data/api/blocked_api.dart';
import '../../data/api/blocked_remote.dart';
import '../../data/api/saved_remote.dart' show isApiId;
import '../../data/web_services/users_firestore/moderation_firestore.dart';

/// The accounts the person using this device has blocked — by phone on a
/// Firebase build, by the API's account id on an API build.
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
/// On an API build the list is the server's ([BlockedRemote.holdsTheList]):
/// the boards leave a blocked person's rows out there, for whoever asks, and
/// their rows carry nothing for this device's copy to match — every API reader
/// leaves a phone '' — so a list read before the server's list moved is read
/// again instead ([serverListChanged]). A list keyed by account is matched
/// here, by the id it holds: the saved contractors (P-28). A block or an unblock made here is
/// kept as still to send until M2 or M3 takes it, and sent again at the next
/// sync, as Firestore's SDK kept a failed write and sent it later; a sync then
/// takes the server's list, with what is still to send laid over it.
///
/// A singleton rather than a cubit: feeds, chat, and profile pages all consult
/// it, several of them from inside data-layer mapping code that has no
/// BuildContext to read a provider from.
class BlockedUsers extends ChangeNotifier {
  @visibleForTesting
  BlockedUsers({BlockedRemote? remote}) : _injectedRemote = remote;

  static final BlockedUsers instance = BlockedUsers();

  static const String _prefsKey = 'blockedPhones';

  final BlockedRemote? _injectedRemote;
  BlockedRemote? _chosenRemote;

  /// Where the list is kept beyond this device, chosen on first use: the API's
  /// M1–M3 on an API build, Firestore's per-user collection otherwise. Lazily,
  /// so building the store needs neither a client nor Firebase.
  BlockedRemote get _remote => _chosenRemote ??= _injectedRemote ??
      (ApiConfig.enabled ? BlockedApi.fromEnvironment() : ModerationFirestore());

  /// The preferences key, per build. An API build keeps its list apart: its
  /// ids are the API's, and a Firebase-era list on the same handset holds
  /// phones that name nothing there; the server's copy, which the ETL carried
  /// over, brings it back at sign-in.
  String get _base => ApiConfig.enabled ? '$_prefsKey.api' : _prefsKey;

  /// What this build chose, for the two build tests (`test/api_build/store_choices.dart` and
  /// `test/firestore_build_choices_test.dart`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'remote': _remote, 'prefsKey': _base};

  /// For a widget test of a screen that reads [instance]: the server it talks
  /// to, or null for this build's own again.
  @visibleForTesting
  set remoteForTesting(BlockedRemote? remote) => _chosenRemote = remote;

  /// Whether the server's list is the whole list — an API build. «المحظورون»
  /// then reads it each time it opens, and shows a name, not a number.
  bool get serverHoldsTheList => _remote.holdsTheList;

  /// Moves when the list the server answers by changes under this device —
  /// where the server holds it, and never on a Firebase build: a block or an
  /// unblock M2 or M3 took (once the sends queued with it have answered), a
  /// sync that brought one made elsewhere, or another account's list (a
  /// sign-in; not the guest's — every switch to it restarts the app, which
  /// closes the cubits a re-read would answer into). The boards leave a blocked person's rows out there, and
  /// their rows carry nothing for [contains] to match on that build (the API
  /// sends no phones), so a list read before it moved is stale until it is
  /// read again: the cubits that hold one read it again when this moves.
  ValueListenable<int> get serverListChanged => _serverListChanged;
  final ValueNotifier<int> _serverListChanged = ValueNotifier<int>(0);

  /// A send the server took, told once the queue has answered ([_enqueue]).
  bool _taken = false;

  /// How long a server sync is trusted before the list is read again. On
  /// Firestore the list is a union that never removes, so a launch inside the
  /// window buys nothing — and every launch used to pay the query anyway.
  /// Where the server holds the list it can remove too, so a block lifted
  /// elsewhere waits for the window here — but «المحظورون» reads it each time
  /// it opens, and what is still to send is sent inside the window as well.
  static const Duration syncInterval = Duration(hours: 24);

  final Set<String> _blocked = <String>{};

  /// The name to show for a blocked id, where the server gave one or the block
  /// was made with one. Kept only where the server holds the list.
  final Map<String, String> _names = <String, String>{};

  /// What this device changed that the server has not taken: `true` a block,
  /// `false` an unblock. Kept only where the server holds the list.
  final Map<String, bool> _pending = <String, bool>{};

  /// Counts every block and unblock made here; [_editedAt] holds the count of
  /// each id's last. A list the server read before an edit does not undo it.
  int _edits = 0;
  final Map<String, int> _editedAt = <String, int>{};

  /// Moves on every change of whose list is in memory ([load],
  /// [clearInMemory]). A send or a read that began on one account's list and
  /// answers on another's is dropped: the phone alone cannot tell — an account
  /// signed out and back in is the same phone.
  int _generation = 0;

  /// The sends, one after another. Two at once — an unblock and its «تراجع» —
  /// could reach the server in either order and leave it holding the first.
  /// Begun again with each list loaded: another account's sends are dropped
  /// when their turn comes, and this one's need not wait for them.
  Future<void>? _sending;

  SharedPreferences? _prefs;

  /// Whose list is in memory: a phone, or `''` for this device's guest list.
  ///
  /// Keyed per account. One unscoped key meant the next person to sign in on
  /// the same handset inherited the previous account's blocks — people
  /// silently missing from their feeds, with no screen to explain it.
  String _owner = '';
  String get _key => _owner.isEmpty ? _base : '$_base|$_owner';
  String get _syncedAtKey => '$_key|syncedAt';

  bool get _syncedRecently {
    final int? at = _prefs?.getInt(_syncedAtKey);
    return at != null &&
        DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(at)) <
            syncInterval;
  }

  /// Blocked phones, or the API's account ids, for the "المحظورون" management
  /// screen.
  List<String> get all => List<String>.unmodifiable(_blocked);

  /// The name to show for [id], or '' where there is none.
  String nameOf(String id) => _names[id] ?? '';

  bool get isEmpty => _blocked.isEmpty;

  /// True when [phone] should be hidden from the current user.
  ///
  /// Null-tolerant so callers can pass a model field straight in without
  /// repeating the same null check at every feed.
  bool contains(String? phone) => phone != null && _blocked.contains(phone);

  /// Loads [owner]'s list from disk — `''` for the guest list. Call before
  /// the first frame, and again whenever the signed-in account changes.
  ///
  /// An account that never had a scoped list inherits the device's unscoped
  /// one once (the list this build's predecessor kept for everyone), and
  /// re-saves it under its own key from then on. Where the server holds the
  /// list it takes the names and the still-to-send marks with it — handed over
  /// ONCE: the first account to sign in sends a guest's blocks, and the next
  /// account on the handset inherits the ids without the marks, so the server
  /// is not told that every account on it blocked them (each block closes a
  /// thread and refuses messages). Saved under the account at once, so a
  /// handover whose first send fails is not lost with the guest's marks. No
  /// path on that build makes a guest's block now — the menu offers a guest
  /// the report alone — so this is the rule for marks a guest list holds, not
  /// a way in.
  ///
  /// An API build's list holds the API's ids alone; anything else names
  /// nothing the API serves and is dropped here, once, as the shortlists do.
  ///
  /// Never throws: a device that cannot read its own preferences must still
  /// launch, and the cost is a block list that looks empty until next launch.
  Future<void> load({String owner = ''}) async {
    _generation++;
    _sending = null;
    _taken = false;
    final bool switched = owner != _owner;
    try {
      _owner = owner;
      _prefs = await SharedPreferences.getInstance();
      final List<String>? own = _prefs?.getStringList(_key);
      final List<String> stored = own ??
          (_owner.isEmpty ? null : _prefs?.getStringList(_base)) ??
          const <String>[];
      final List<String> kept = ApiConfig.enabled ? stored.where(isApiId).toList() : stored;
      _blocked
        ..clear()
        ..addAll(kept);
      _names.clear();
      _pending.clear();
      _editedAt.clear();
      bool handedOver = false;
      if (_remote.holdsTheList) {
        final String from = own == null ? _base : _key;
        _readMap(from, 'names').forEach((String id, Object? name) {
          if (name is String && _blocked.contains(id)) _names[id] = name;
        });
        _readMap(from, 'pending').forEach((String id, Object? blocking) {
          if (blocking is bool && isApiId(id)) _pending[id] = blocking;
        });
        handedOver = own == null && _owner.isNotEmpty && _pending.isNotEmpty;
      }
      if (kept.length != stored.length || handedOver) await _persist();
      if (handedOver) await _prefs?.remove('$_base|pending');
      notifyListeners();
      // A list read for whoever asked before now answers for somebody else.
      // Not on a switch to the guest's list: a sign-out, a session the API
      // ended, a deletion — each restarts the app right after (the phone
      // lane's reviewer, P22d-2).
      if (switched && owner.isNotEmpty && _remote.holdsTheList) _serverListChanged.value++;
    } catch (e, s) {
      debugPrint('BlockedUsers.load failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Merges the server's copy in once the app knows who the user is.
  ///
  /// On Firestore, a union, not a replace: a block made offline on this device
  /// has not reached Firestore yet, and must not be undone by a sync that
  /// predates it.
  ///
  /// Where the server holds the list, what is still to send goes first —
  /// inside [syncInterval] too — and then the server's list is taken, with
  /// what is still to send, or was changed here while it was read, laid over
  /// it: a block or an unblock made on another device or on the site reaches
  /// this one, and one made here is not undone.
  ///
  /// Skipped inside [syncInterval] of the last one unless [force] — a sign-in
  /// on a new device forces it; a cold start does not.
  Future<void> syncFromServer(String ownerPhone, {bool force = false}) async {
    if (ownerPhone.isEmpty) return;
    if (_remote.holdsTheList) return _takeServerList(ownerPhone, force: force);
    if (!force && _syncedRecently) return;
    try {
      final List<String> remote =
          (await _remote.fetchBlocked(ownerPhone)).map((BlockedAccount a) => a.id).toList();
      await _prefs?.setInt(
          _syncedAtKey, DateTime.now().millisecondsSinceEpoch);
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

  Future<void> _takeServerList(String ownerPhone, {required bool force}) async {
    final int generation = _generation;
    for (final String id in List<String>.of(_pending.keys)) {
      _enqueue(id, ownerPhone);
    }
    // Every edit made before this count was sent, or failed and is still to
    // send, once the queue below has answered.
    final int since = _edits;
    final Future<void>? sending = _sending;
    if (sending != null) await sending;
    if (generation != _generation) return;
    if (!force && _syncedRecently) return;
    try {
      final List<BlockedAccount> theirs = await _remote.fetchBlocked(ownerPhone);
      if (generation != _generation) return;
      await _prefs?.setInt(
          _syncedAtKey, DateTime.now().millisecondsSinceEpoch);
      final Set<String> next = <String>{for (final BlockedAccount a in theirs) a.id};
      for (final String id in <String>{
        ..._pending.keys,
        ..._editedAt.keys.where((String id) => _editedAt[id]! > since),
      }) {
        _blocked.contains(id) ? next.add(id) : next.remove(id);
      }
      final Map<String, String> names = <String, String>{
        for (final String id in next)
          if (_names[id] case final String name?) id: name,
        for (final BlockedAccount a in theirs)
          if (a.name.isNotEmpty && next.contains(a.id)) a.id: a.name,
      };
      final bool moved = !setEquals(next, _blocked);
      if (!moved && mapEquals(names, _names)) return;
      _blocked
        ..clear()
        ..addAll(next);
      _names
        ..clear()
        ..addAll(names);
      await _persist();
      notifyListeners();
      // A block or an unblock made elsewhere; a name alone moves no row.
      if (moved) _serverListChanged.value++;
    } catch (e, s) {
      debugPrint('BlockedUsers.syncFromServer failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Blocks [id] — a phone, or the API's account id — for the user identified
  /// by [ownerPhone] (empty for guests). [name] is what «المحظورون» shows for
  /// it where the server holds the list.
  ///
  /// The local list is updated and persisted first, so the UI can hide the
  /// content immediately and the block survives even if the mirror write fails.
  ///
  /// Where the server holds the list only the API's ids are taken: a phone (a
  /// screen still read from Firestore, the chat) names no account M2 can block,
  /// and held here it would hide the person until the next read of the list
  /// dropped it, with no row in «المحظورون» to show or undo it.
  Future<void> block(String id, {required String ownerPhone, String name = ''}) async {
    if (id.isEmpty || _blocked.contains(id)) return;
    if (_remote.holdsTheList && !isApiId(id)) return;

    _blocked.add(id);
    if (_remote.holdsTheList) {
      if (name.isNotEmpty) _names[id] = name;
      _mark(id, blocking: true);
    }
    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    if (_remote.holdsTheList) return _enqueue(id, ownerPhone);
    try {
      await _remote.block(ownerPhone: ownerPhone, blockedId: id);
    } catch (e, s) {
      debugPrint('BlockedUsers.block mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  Future<void> unblock(String id, {required String ownerPhone}) async {
    if (!_blocked.remove(id)) return;
    if (_remote.holdsTheList) {
      _names.remove(id);
      _mark(id, blocking: false);
    }

    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    if (_remote.holdsTheList) return _enqueue(id, ownerPhone);
    try {
      await _remote.unblock(ownerPhone: ownerPhone, blockedId: id);
    } catch (e, s) {
      debugPrint('BlockedUsers.unblock mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  void _mark(String id, {required bool blocking}) {
    _pending[id] = blocking;
    _editedAt[id] = ++_edits;
  }

  /// Sends [id]'s still-to-send change after every send queued before it.
  /// What is sent is read when its turn comes, so a later edit is the one sent.
  /// The last send queued tells [serverListChanged] if any of them was taken:
  /// once, not per send — a «تراجع» right behind its unblock would read the
  /// lists twice, the first time between the two.
  Future<void> _enqueue(String id, String ownerPhone) {
    final int generation = _generation;
    late final Future<void> turn;
    turn = (_sending ?? Future<void>.value()).then((_) async {
      await _send(id, ownerPhone, generation);
      if (!identical(_sending, turn) || generation != _generation || !_taken) return;
      _taken = false;
      _serverListChanged.value++;
    });
    return _sending = turn;
  }

  /// Never throws. Taken, or refused for good ([BlockRefused]), the mark goes;
  /// anything else keeps it for the next sync. Not when the list changed hands,
  /// or the id was changed again meanwhile: that change is still to send.
  Future<void> _send(String id, String ownerPhone, int generation) async {
    final bool? blocking = _pending[id];
    if (generation != _generation || blocking == null) return;
    final int? edit = _editedAt[id];
    try {
      if (blocking) {
        await _remote.block(ownerPhone: ownerPhone, blockedId: id);
      } else {
        await _remote.unblock(ownerPhone: ownerPhone, blockedId: id);
      }
      if (generation == _generation) _taken = true;
    } on BlockRefused {
      // Never to be taken. The next read of the server's list leaves it out.
    } catch (e, s) {
      debugPrint('BlockedUsers mirror failed: $e');
      debugPrintStack(stackTrace: s);
      return;
    }
    if (generation != _generation || _editedAt[id] != edit) return;
    _pending.remove(id);
    await _persist();
  }

  /// Drops the in-memory list on sign-out.
  ///
  /// The persisted copy stays: it is this *device's* list, it covers guests
  /// too, and re-reading it costs nothing. Clearing it here would mean signing
  /// out silently unblocks everyone.
  void clearInMemory() {
    _generation++;
    _sending = null;
    _taken = false;
    _blocked.clear();
    _names.clear();
    _pending.clear();
    _editedAt.clear();
    notifyListeners();
  }

  Map<String, Object?> _readMap(String key, String part) {
    final String? raw = _prefs?.getString('$key|$part');
    if (raw == null) return const <String, Object?>{};
    try {
      final Object? decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : const <String, Object?>{};
    } on FormatException {
      return const <String, Object?>{};
    }
  }

  Future<void> _persist() async {
    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setStringList(_key, _blocked.toList());
      if (_remote.holdsTheList) {
        await _prefs?.setString('$_key|names', jsonEncode(_names));
        await _prefs?.setString('$_key|pending', jsonEncode(_pending));
      }
    } catch (e, s) {
      debugPrint('BlockedUsers._persist failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }
}
