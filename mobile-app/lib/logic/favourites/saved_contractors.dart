// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/api/saved_api.dart';
import '../../data/api/saved_remote.dart';
import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';

/// Reads [ids] [width] at a time and answers in their order — a saved page's items, one read each.
/// Not one after another: a guest with a hundred saved items would wait a hundred round trips on a
/// mobile network before the page drew (rev, SV-1/SV-2 LOW). Not all at once either: a phone with a
/// hundred requests in flight is its own problem. A read that fails answers null, as nothing does —
/// one bad row must not blank the page — and is logged, so a parse error shows in a debug run.
Future<List<T?>> readInChunks<T>(List<String> ids, Future<T?> Function(String id) read,
    {int width = 5}) async {
  final List<T?> out = <T?>[];
  for (int i = 0; i < ids.length; i += width) {
    out.addAll(await Future.wait(ids.skip(i).take(width).map((String id) async {
      try {
        return await read(id);
      } catch (e, s) {
        debugPrint('readInChunks: a read failed: $e');
        debugPrintStack(stackTrace: s);
        return null;
      }
    })));
  }
  return out;
}

/// The contractors the person using this device has shortlisted.
///
/// The app lists 44 trades across thirteen regions. A customer who finds a
/// contractor they like, backs out to compare one more, and then cannot find
/// them again has lost the only thing the directory was for — and the app gave
/// them no way to hold onto anyone.
///
/// Built exactly like [BlockedUsers], and for the same reasons:
///
/// * [contains] is **synchronous**, because cards decide whether to draw a
///   filled heart while the list is scrolling past. An async check per card
///   would cost a read each and flicker on every rebuild.
/// * It works offline: a save is kept on this device first, and mirrored to the
///   server — the API's L1–L3 — so a shortlist survives a new device, and a
///   failed mirror never costs the save on this device.
/// * **It belongs to an account, and a guest has none** (the owner, 24 Nov 2026,
///   first-hand: «the user can't save anything unless they are signed in»). With
///   nobody signed in the store holds nothing, loads nothing and writes nothing:
///   [save], [unsave] and [toggle] refuse an empty `ownerPhone`, and [load] with
///   no owner reads nothing from the device. The door says why
///   (`signedInOrToast`). A list a guest saved on this device before that rule is
///   left where it is, unread: it is not shown, and not handed to the account at
///   sign-in either (the old «inherits the device's unscoped one once» is gone).
///
/// A singleton rather than a cubit: the directory, the carousels and the
/// contractor profile all consult it, and some of them from widgets with no
/// provider in scope.
class SavedIdStore extends ChangeNotifier {
  SavedIdStore({
    required String prefsKey,
    required this.kind,
    SavedRemote? remote,
  })  : _prefsKey = prefsKey,
        _injectedRemote = remote;

  /// The API's name for this list (`SAVED_KINDS`): `contractor`, `listing`, `request` or `property`.
  final String kind;

  final String _prefsKey;
  final SavedRemote? _injectedRemote;
  SavedRemote? _chosenRemote;

  /// Where the list is mirrored: the API's L1–L3, built on first use, so building a store needs
  /// no client.
  SavedRemote get _remote => _chosenRemote ??= _injectedRemote ?? SavedApi.fromEnvironment(kind);

  /// The preferences key. Kept apart from the Firebase app's (the bare key), because its ids are
  /// the API's and a Firebase-era list on the same handset holds phones and document paths that
  /// name nothing here; the server's copy, which the ETL carried over, brings it back at sign-in.
  String get _base => '$_prefsKey.api';

  /// What is chosen, for the tests that pin it.
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'remote': _remote, 'prefsKey': _base};

  /// For a widget test of a screen that reads a shared store ([SavedContractors.instance] and its kin): the server it
  /// mirrors to, or null for the API again (as `IdeabooksStore.remoteForTesting`).
  @visibleForTesting
  set remoteForTesting(SavedRemote? remote) => _chosenRemote = remote;

  /// How long a server sync is trusted before it is repeated. The list is a
  /// union that never removes, so a launch inside the window buys nothing —
  /// and every launch used to pay the query anyway.
  static const Duration syncInterval = Duration(hours: 24);

  final Set<String> _saved = <String>{};

  /// What this device changed that the server has not taken: `true` a save, `false` an unsave.
  /// A request to L2/L3 that fails is gone — the Firestore SDK used to keep a failed write and
  /// send it later — and an unsave that never arrived came back at the next sync's union (the
  /// phone lane, P-24 — the P-18 lesson's set: what the SDK did that nobody called). Only a
  /// signed-in edit is marked: a guest's was never sent.
  final Map<String, bool> _pending = <String, bool>{};

  /// Counts every save and unsave marked here; [_editedAt] holds each id's last. A list the
  /// server read before an edit does not undo it.
  int _edits = 0;
  final Map<String, int> _editedAt = <String, int>{};

  /// Moves on every change of whose list is in memory ([load], [clearInMemory]): a send that
  /// began on one account's list and answers on another's is dropped.
  int _generation = 0;

  /// The sends, one after another, as the SDK sent them: a save and its undo at once could reach
  /// the server in either order and leave it holding the first.
  Future<void>? _sending;

  /// Whose shortlist is in memory: a phone, or `''` for a guest, whose list is
  /// empty and stays so. Keyed per account, as [BlockedUsers] is — one unscoped
  /// key meant a shared handset's second user started with the first one's shortlist.
  String _owner = '';
  String get _key => _owner.isEmpty ? _base : '$_base|$_owner';
  String get _syncedAtKey => '$_key|syncedAt';

  bool get _syncedRecently {
    final int? at = _prefs?.getInt(_syncedAtKey);
    return at != null &&
        DateTime.now().difference(DateTime.fromMillisecondsSinceEpoch(at)) <
            syncInterval;
  }

  SharedPreferences? _prefs;

  /// The saved ids: the API's own. Newest first is not preserved — this is
  /// a set, and the shortlist screen orders by whatever the directory hands back.
  List<String> get all => List<String>.unmodifiable(_saved);

  bool get isEmpty => _saved.isEmpty;

  int get count => _saved.length;

  /// Null-tolerant so a card can pass a model field straight in.
  bool contains(String? phone) => phone != null && _saved.contains(phone);

  /// Loads from disk. Never throws: a device that cannot read its own
  /// preferences must still launch, and the cost is an empty shortlist until
  /// next time.
  ///
  /// With no [owner] — a guest — nothing is read: the list is empty. An account's list is its
  /// own key's alone; the device's unscoped key (a guest's list before 24 Nov 2026) is never
  /// handed to it.
  Future<void> load({String owner = ''}) async {
    _generation++;
    _sending = null;
    _owner = owner;
    _saved.clear();
    _pending.clear();
    _editedAt.clear();
    if (owner.isEmpty) {
      notifyListeners();
      return;
    }
    try {
      _prefs = await SharedPreferences.getInstance();
      final List<String> stored = _prefs?.getStringList(_key) ?? const <String>[];
      // The list holds the API's ids alone. A phone saved under the `.api` key by a build before
      // SV-2 names nothing the API serves and never syncs; it is dropped here, once (rev, SV-1/SV-2
      // NIT).
      final List<String> kept = stored.where(isApiId).toList();
      _saved.addAll(kept);
      final String? raw = _prefs?.getString('$_key|pending');
      final Object? marks = raw == null ? null : jsonDecode(raw);
      if (marks is Map<String, dynamic>) {
        marks.forEach((String id, Object? saving) {
          if (saving is bool && isApiId(id)) _pending[id] = saving;
        });
      }
      if (kept.length != stored.length) await _persist();
      notifyListeners();
    } catch (e, s) {
      debugPrint('SavedIdStore.load failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Merges the server's copy in once the app knows who the user is.
  ///
  /// A union, not a replace: a save made offline has not reached the server yet
  /// and must not be undone by a sync that predates it. The cost of that choice
  /// is that an unsave made on another device does not propagate here — the
  /// right trade for a shortlist, where losing an entry is the worse failure.
  ///
  /// The remote keeps no unsent write (a plain request), so what is still to send goes first —
  /// inside [syncInterval] too — and an unsave still unsent, or made while the list was read, is
  /// not taken back in by the union.
  Future<void> syncFromServer(String ownerPhone, {bool force = false}) async {
    if (ownerPhone.isEmpty) return;
    final int generation = _generation;
    for (final String id in List<String>.of(_pending.keys)) {
      _enqueue(id, ownerPhone);
    }
    final int since = _edits;
    final Future<void>? sending = _sending;
    if (sending != null) await sending;
    if (generation != _generation) return;
    if (!force && _syncedRecently) return;
    try {
      final List<String> remote = await _remote.fetchSaved(ownerPhone);
      if (generation != _generation) return;
      await _prefs?.setInt(
          _syncedAtKey, DateTime.now().millisecondsSinceEpoch);
      if (remote.isEmpty) return;
      final int before = _saved.length;
      _saved.addAll(remote.where((String id) =>
          _pending[id] != false && (_editedAt[id] ?? 0) <= since));
      if (_saved.length != before) {
        await _persist();
        notifyListeners();
      }
    } catch (e, s) {
      debugPrint('SavedIdStore.syncFromServer failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  /// Whether [ownerPhone] is the account whose list this store holds: a phone, and the one [load] was given. A guest's store
  /// ([load] with no owner) is nobody's, so it answers no to every phone; and a list loaded for one account is not written by a
  /// door that names another (a session that changed hands, a door that read the wrong phone): nothing in memory, nothing sent to
  /// the server, nothing written to the device, for [save], [unsave] and [toggle] alike.
  bool _mine(String ownerPhone) => ownerPhone.isNotEmpty && ownerPhone == _owner;

  /// Saves or unsaves, and reports which it did — so the caller can toast the
  /// right sentence without re-deriving it. Nobody signed in, or an account that is not this list's
  /// ([_mine]): nothing is changed and it says `false`; the door has already told the guest to sign in.
  Future<bool> toggle(String phone, {required String ownerPhone}) async {
    if (phone.isEmpty || !_mine(ownerPhone)) return false;
    if (_saved.contains(phone)) {
      await unsave(phone, ownerPhone: ownerPhone);
      return false;
    }
    await save(phone, ownerPhone: ownerPhone);
    return true;
  }

  Future<void> save(String phone, {required String ownerPhone}) async {
    // A guest saves nothing: no account to file it under; nor does a door name an account this list is not.
    if (phone.isEmpty || !_mine(ownerPhone) || !_saved.add(phone)) return;
    _mark(phone, saving: true);

    // Persisted and announced first, so the heart fills immediately and the
    // save survives a failed mirror.
    await _persist();
    notifyListeners();

    return _enqueue(phone, ownerPhone);
  }

  Future<void> unsave(String phone, {required String ownerPhone}) async {
    if (!_mine(ownerPhone) || !_saved.remove(phone)) return;
    _mark(phone, saving: false);

    await _persist();
    notifyListeners();

    return _enqueue(phone, ownerPhone);
  }

  void _mark(String id, {required bool saving}) {
    _pending[id] = saving;
    _editedAt[id] = ++_edits;
  }

  /// Sends [id]'s still-to-send change after every send queued before it. What is sent is read
  /// when its turn comes, so a later edit is the one sent.
  Future<void> _enqueue(String id, String ownerPhone) {
    final int generation = _generation;
    return _sending = (_sending ?? Future<void>.value()).then((_) => _send(id, ownerPhone, generation));
  }

  /// Never throws. Taken — including a thing gone or yourself, which SavedApi takes as done — the
  /// mark goes; anything else keeps it for the next sync. Not when the list changed hands, or the
  /// id was changed again meanwhile: that change is still to send.
  Future<void> _send(String id, String ownerPhone, int generation) async {
    final bool? saving = _pending[id];
    if (generation != _generation || saving == null) return;
    final int? edit = _editedAt[id];
    try {
      if (saving) {
        await _remote.save(ownerPhone: ownerPhone, itemId: id);
      } else {
        await _remote.unsave(ownerPhone: ownerPhone, itemId: id);
      }
    } catch (e, s) {
      debugPrint('SavedIdStore mirror failed: $e');
      debugPrintStack(stackTrace: s);
      return;
    }
    if (generation != _generation || _editedAt[id] != edit) return;
    _pending.remove(id);
    await _persist();
  }

  /// Drops the in-memory list on sign-out.
  ///
  /// The persisted copy stays: it is the account's own, under its own key, and the same account
  /// signing in again finds it. Clearing it would mean signing out silently discards it.
  void clearInMemory() {
    _generation++;
    _sending = null;
    _saved.clear();
    _pending.clear();
    _editedAt.clear();
    notifyListeners();
  }

  Future<void> _persist() async {
    // A guest's list is nothing and stays nothing: not written, under the device's unscoped key or any other.
    if (_owner.isEmpty) return;
    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setStringList(_key, _saved.toList());
      await _prefs?.setString('$_key|pending', jsonEncode(_pending));
    } catch (e, s) {
      debugPrint('SavedIdStore._persist failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }
}

/// The contractors this device has shortlisted, keyed by the API's own id
/// ([SavedContractors.idOf]).
final SavedIdStore savedContractorsStore = SavedIdStore(
  prefsKey: 'savedContractors',
  kind: 'contractor',
);

/// The listings this device has shortlisted, keyed by the API's own id
/// ([SavedListings]). The preferences key is the goods era's, kept so a
/// handset's list survives the move.
final SavedIdStore savedGoodsStore = SavedIdStore(
  prefsKey: 'savedGoods',
  kind: 'listing',
);

/// Back-compatible handle on the contractor shortlist.
///
/// Every existing call site and test says `SavedContractors.instance`; keeping
/// that name pointing at the shared store means generalising the storage cost
/// nothing at the edges.
abstract class SavedContractors {
  static SavedIdStore get instance => savedContractorsStore;

  /// The id this contractor is saved under: the API's own, the one L2 takes, and '' when the row
  /// carries none — nothing can be saved then.
  static String idOf(UserModel c) => c.apiId;
}

/// The listings shortlist, addressed the same way.
abstract class SavedGoods {
  static SavedIdStore get instance => savedGoodsStore;
}

/// The marketplace shortlist: the same store as [SavedGoods], by the API's
/// listing id. An id of another shape (a Firestore-era one) names nothing the
/// API serves and is dropped when the list loads.
abstract class SavedListings {
  static SavedIdStore get instance => savedGoodsStore;
}

/// The projects this device has bookmarked — a contractor holding onto a
/// request to quote tomorrow morning.
///
/// The missing third of this family: customers could save contractors, buyers
/// could save listings, but the contractor scrolling the projects feed in the
/// evening had no way to keep the two jobs worth pricing. Keyed exactly like
/// the listings shortlist: by the API's own id ([SavedRequests.idOf]).
final SavedIdStore savedRequestsStore = SavedIdStore(
  prefsKey: 'savedRequests',
  kind: 'request',
);

/// The projects shortlist, addressed the same way.
abstract class SavedRequests {
  static SavedIdStore get instance => savedRequestsStore;

  /// The id this row is saved under: the API's own, and '' when the row carries none — nothing
  /// can be saved then.
  static String idOf(AskedService r) => r.apiId;
}

/// The property listings this device has shortlisted.
///
/// Keyed by the API's own id.
final SavedIdStore savedPropertiesStore = SavedIdStore(
  prefsKey: 'savedProperties',
  kind: 'property',
);

/// The property shortlist, addressed the same way.
abstract class SavedProperties {
  static SavedIdStore get instance => savedPropertiesStore;
}
