// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/api/api_config.dart';
import '../../data/api/saved_api.dart';
import '../../data/api/saved_remote.dart';
import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/web_services/users_firestore/favourites_firestore.dart';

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
/// * It works offline and for guests, who can browse the directory and so are
///   exactly the people most likely to want to keep a name.
/// * It is mirrored to the server — the API's L1–L3 on an API build, Firestore
///   otherwise — so a shortlist survives a new device, but a failed mirror
///   never costs the save on this device.
///
/// A singleton rather than a cubit: the directory, the carousels and the
/// contractor profile all consult it, and some of them from widgets with no
/// provider in scope.
class SavedIdStore extends ChangeNotifier {
  SavedIdStore({
    required String prefsKey,
    required String remoteCollection,
    required this.kind,
    SavedRemote? remote,
  })  : _prefsKey = prefsKey,
        _remoteCollection = remoteCollection,
        _injectedRemote = remote;

  /// The API's name for this list (`SAVED_KINDS`): `contractor`, `listing`, `request` or `property`.
  final String kind;

  final String _prefsKey;
  final String _remoteCollection;
  final SavedRemote? _injectedRemote;
  SavedRemote? _chosenRemote;

  /// Where the list is mirrored, chosen on first use: the API's L1–L3 on an API build, Firestore's
  /// per-user collection otherwise. Lazily, so building a store needs neither a client nor Firebase.
  SavedRemote get _remote => _chosenRemote ??= _injectedRemote ??
      (ApiConfig.enabled
          ? SavedApi.fromEnvironment(kind)
          : FavouritesFirestore(collection: _remoteCollection));

  /// The preferences key, per build. An API build keeps its list apart, because its ids are the
  /// API's and a Firebase-era list on the same handset holds phones and document paths that name
  /// nothing there; the server's copy, which the ETL carried over, brings it back at sign-in.
  String get _base => ApiConfig.enabled ? '$_prefsKey.api' : _prefsKey;

  /// What this build chose, for the two build tests (`test/api_build/store_choices.dart` and
  /// `test/firestore_build_choices_test.dart`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'remote': _remote, 'prefsKey': _base};

  /// How long a server sync is trusted before it is repeated. The list is a
  /// union that never removes, so a launch inside the window buys nothing —
  /// and every launch used to pay the query anyway.
  static const Duration syncInterval = Duration(hours: 24);

  final Set<String> _saved = <String>{};

  /// What this device changed that the server has not taken, where the remote keeps no unsent
  /// write of its own (an API build): `true` a save, `false` an unsave. Firestore's SDK kept a
  /// failed write and sent it later, in order; a request to L2/L3 that fails is gone, and an
  /// unsave that never arrived came back at the next sync's union (the phone lane, P-24 — the
  /// P-18 lesson's set: what the SDK did that nobody called). Only a signed-in edit is marked:
  /// a guest's was never sent, on either build.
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

  bool get _keepsOwn => !_remote.keepsUnsentWrites;

  /// Whose shortlist is in memory: a phone, or `''` for the device's guest
  /// list. Keyed per account, as [BlockedUsers] is — one unscoped key meant a
  /// shared handset's second user started with the first one's shortlist.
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

  /// The saved ids: the API's own on an API build, and on a Firestore one what
  /// each store's doc says it keys by. Newest first is not preserved — this is
  /// a set, and the shortlist screen orders by whatever the directory hands back.
  List<String> get all => List<String>.unmodifiable(_saved);

  bool get isEmpty => _saved.isEmpty;

  int get count => _saved.length;

  /// Null-tolerant so a card can pass a model field straight in.
  bool contains(String? phone) => phone != null && _saved.contains(phone);

  /// Loads from disk. Never throws: a device that cannot read its own
  /// preferences must still launch, and the cost is an empty shortlist until
  /// next time.
  Future<void> load({String owner = ''}) async {
    _generation++;
    _sending = null;
    try {
      _owner = owner;
      _prefs = await SharedPreferences.getInstance();
      // An account with no scoped list yet inherits the device's unscoped
      // one once — see [BlockedUsers.load].
      final List<String> stored = _prefs?.getStringList(_key) ??
          (_owner.isEmpty ? null : _prefs?.getStringList(_base)) ??
          const <String>[];
      // An API build's list holds the API's ids alone. A phone saved under the `.api` key by a build
      // before SV-2 names nothing the API serves, never syncs, and would read Firestore's way on a
      // saved page; it is dropped here, once (rev, SV-1/SV-2 NIT).
      final List<String> kept = ApiConfig.enabled ? stored.where(isApiId).toList() : stored;
      _saved
        ..clear()
        ..addAll(kept);
      _pending.clear();
      _editedAt.clear();
      if (_keepsOwn) {
        // This account's own marks only: a guest's edits were never sent, and are not handed on.
        final String? raw = _prefs?.getString('$_key|pending');
        final Object? marks = raw == null ? null : jsonDecode(raw);
        if (marks is Map<String, dynamic>) {
          marks.forEach((String id, Object? saving) {
            if (saving is bool && isApiId(id)) _pending[id] = saving;
          });
        }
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
  /// A union, not a replace: a save made offline has not reached Firestore yet
  /// and must not be undone by a sync that predates it. The cost of that choice
  /// is that an unsave made on another device does not propagate here — the
  /// right trade for a shortlist, where losing an entry is the worse failure.
  ///
  /// Where the remote keeps no unsent write, what is still to send goes first — inside
  /// [syncInterval] too — and an unsave still unsent, or made while the list was read, is not
  /// taken back in by the union.
  Future<void> syncFromServer(String ownerPhone, {bool force = false}) async {
    if (ownerPhone.isEmpty) return;
    final int generation = _generation;
    int since = _edits;
    if (_keepsOwn) {
      for (final String id in List<String>.of(_pending.keys)) {
        _enqueue(id, ownerPhone);
      }
      since = _edits;
      final Future<void>? sending = _sending;
      if (sending != null) await sending;
      if (generation != _generation) return;
    }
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

  /// Saves or unsaves, and reports which it did — so the caller can toast the
  /// right sentence without re-deriving it.
  Future<bool> toggle(String phone, {required String ownerPhone}) async {
    if (phone.isEmpty) return false;
    if (_saved.contains(phone)) {
      await unsave(phone, ownerPhone: ownerPhone);
      return false;
    }
    await save(phone, ownerPhone: ownerPhone);
    return true;
  }

  Future<void> save(String phone, {required String ownerPhone}) async {
    if (phone.isEmpty || !_saved.add(phone)) return;
    final bool kept = ownerPhone.isNotEmpty && _keepsOwn;
    if (kept) _mark(phone, saving: true);

    // Persisted and announced first, so the heart fills immediately and the
    // save survives a failed mirror.
    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    if (kept) return _enqueue(phone, ownerPhone);
    try {
      await _remote.save(ownerPhone: ownerPhone, itemId: phone);
    } catch (e, s) {
      debugPrint('SavedIdStore.save mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }

  Future<void> unsave(String phone, {required String ownerPhone}) async {
    if (!_saved.remove(phone)) return;
    final bool kept = ownerPhone.isNotEmpty && _keepsOwn;
    if (kept) _mark(phone, saving: false);

    await _persist();
    notifyListeners();

    if (ownerPhone.isEmpty) return;
    if (kept) return _enqueue(phone, ownerPhone);
    try {
      await _remote.unsave(ownerPhone: ownerPhone, itemId: phone);
    } catch (e, s) {
      debugPrint('SavedIdStore.unsave mirror failed: $e');
      debugPrintStack(stackTrace: s);
    }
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
  /// The persisted copy stays: it is this *device's* shortlist and covers
  /// guests too. Clearing it would mean signing out silently discards it.
  void clearInMemory() {
    _generation++;
    _sending = null;
    _saved.clear();
    _pending.clear();
    _editedAt.clear();
    notifyListeners();
  }

  Future<void> _persist() async {
    try {
      _prefs ??= await SharedPreferences.getInstance();
      await _prefs?.setStringList(_key, _saved.toList());
      if (_keepsOwn) await _prefs?.setString('$_key|pending', jsonEncode(_pending));
    } catch (e, s) {
      debugPrint('SavedIdStore._persist failed: $e');
      debugPrintStack(stackTrace: s);
    }
  }
}

/// The contractors this device has shortlisted. Keyed by phone on a Firestore
/// build, and by the API's own id on an API build ([SavedContractors.idOf]).
final SavedIdStore savedContractorsStore = SavedIdStore(
  prefsKey: 'savedContractors',
  remoteCollection: 'saved',
  kind: 'contractor',
);

/// The listings this device has shortlisted.
///
/// Keyed by `ownerPhone|date`, because a listing's date is only unique within
/// its own seller's subcollection — two people can post at the same
/// millisecond, and a bare date would let one person's save shadow another's.
/// That was the goods-era key: a Firestore build now keys it by the bare
/// listing id ([SavedListings]), and an API build by the API's own id.
final SavedIdStore savedGoodsStore = SavedIdStore(
  prefsKey: 'savedGoods',
  remoteCollection: 'savedGoods',
  kind: 'listing',
);

/// Back-compatible handle on the contractor shortlist.
///
/// Every existing call site and test says `SavedContractors.instance`; keeping
/// that name pointing at the shared store means generalising the storage cost
/// nothing at the edges.
abstract class SavedContractors {
  static SavedIdStore get instance => savedContractorsStore;

  /// The id this contractor is saved under: the API's own on a row the API answered, the phone on a
  /// Firestore one, and '' when it has neither — nothing can be saved then. An API build's directory
  /// card carries no phone, and its profile carries both; either way the API's id is the one L2 takes.
  static String idOf(UserModel c) => c.apiId.isNotEmpty ? c.apiId : c.phone;
}

/// The listings shortlist, addressed the same way.
abstract class SavedGoods {
  static SavedIdStore get instance => savedGoodsStore;

  /// The id a listing is saved under.
  static String idFor({required String ownerPhone, required String date}) =>
      '$ownerPhone|$date';
}

/// The marketplace shortlist, addressed by the **bare document id**.
///
/// The same store as [SavedGoods] — the same `savedGoods` collection, the same
/// `savedGoods` preferences key — deliberately, so a shortlist saved before the
/// migration is still a shortlist after it. What changed is only the id:
/// `listings` is a top-level collection, so an owner prefix is no longer needed
/// to make one unique, and `backend/tools/migrate_goods.mjs --phase saved` rewrote the
/// stored ids onto the new listing ids in the same pass that copied the
/// documents.
///
/// The old `{ownerPhone}|{date}` ids that the migration did not reach — a
/// device that was offline, a save of a listing that had since been deleted —
/// simply never match a listing and fall out of «المحفوظات» on their own. That
/// is the right failure: a stale heart is worse than a missing one.
abstract class SavedListings {
  static SavedIdStore get instance => savedGoodsStore;
}

/// The projects this device has bookmarked — a contractor holding onto a
/// request to quote tomorrow morning.
///
/// The missing third of this family: customers could save contractors, buyers
/// could save listings, but the contractor scrolling the projects feed in the
/// evening had no way to keep the two jobs worth pricing. Keyed exactly like
/// the listings shortlist, and for the same reason — a request's date is only
/// unique within its own customer's subcollection. An API build keys it by the
/// API's own id instead ([SavedRequests.idOf]).
final SavedIdStore savedRequestsStore = SavedIdStore(
  prefsKey: 'savedRequests',
  remoteCollection: 'savedRequests',
  kind: 'request',
);

/// The projects shortlist, addressed the same way.
abstract class SavedRequests {
  static SavedIdStore get instance => savedRequestsStore;

  /// The id a request is saved under on Firestore.
  static String idFor({required String customerPhone, required String date}) =>
      '$customerPhone|$date';

  /// The id this row is saved under: the API's own on an API row, [idFor] on a Firestore one, and
  /// '' when it has neither — nothing can be saved then.
  static String idOf(AskedService r) => r.apiId.isNotEmpty
      ? r.apiId
      : r.customerPhone.isEmpty || r.date.isEmpty
          ? ''
          : idFor(customerPhone: r.customerPhone, date: r.date);
}

/// The property listings this device has shortlisted.
///
/// Keyed by the **bare document id** — `properties` is a top-level collection,
/// so unlike goods and requests the id needs no owner prefix to be unique. An
/// API build keys it by the API's own id.
final SavedIdStore savedPropertiesStore = SavedIdStore(
  prefsKey: 'savedProperties',
  remoteCollection: 'savedProperties',
  kind: 'property',
);

/// The property shortlist, addressed the same way.
abstract class SavedProperties {
  static SavedIdStore get instance => savedPropertiesStore;
}
