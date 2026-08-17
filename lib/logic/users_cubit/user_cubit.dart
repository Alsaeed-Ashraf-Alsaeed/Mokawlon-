import 'dart:async';
import 'dart:io';
import 'package:real_state/data/models/service_application_model.dart';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:image_picker/image_picker.dart';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/models/comment_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/models/project.dart';

import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/Users_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/firebase_storage.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:path/path.dart';
import 'package:real_state/shared.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/rate__model.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../main.dart';

class UsersCubit extends Cubit<UserStates> {
  UsersCubit({NotificationsFirestore? notificationsFirestore})
      : _notifications = notificationsFirestore ?? NotificationsFirestore(),
        super(UserInitialStates());
  UsersFirestore usersFirestore = UsersFirestore();
  UserModel? currentUserModel;
  Storage storage = Storage();

  /// Writes inbox documents, which is also what triggers push delivery — see
  /// [NotificationEvents]. Held here rather than reached for through a
  /// `BuildContext` because the flows below already own the facts a
  /// notification needs (who acted, on whose request), and a cubit that had to
  /// be handed a context to announce its own writes would leave every caller
  /// free to forget.
  final NotificationsFirestore _notifications;

  /// Phone number of the signed-in user, or `''` for a guest.
  ///
  /// Not `late`: guests never pass through [getCurrentUserData], so a `late`
  /// field made every guest-triggered action throw `LateInitializationError`.
  String phone = '';

  List<UserModel> workers = [];
  List<UserModel> workersByRating = [];
  List<AskedService> askedServices = [];
  List<GoodModel> goods = [];

  /// How long a loaded first page is reused before it is re-read.
  ///
  /// The home screen fires goods + asked services + top-rated workers on every
  /// entry; without this, walking back to home re-read all of them (and their
  /// aggregations) from the server every single time.
  static const Duration cacheTtl = Duration(minutes: 5);

  final Map<String, DateTime> _loadedAt = <String, DateTime>{};
  final Map<String, bool> _completedByKey = <String, bool>{};

  /// Loads currently running, keyed the same way as [_loadedAt].
  ///
  /// Scroll listeners fire repeatedly while a fetch is in flight, so a second
  /// request for the same key must not issue a second query. It used to return
  /// immediately, which stopped the duplicate query but also silently threw the
  /// request away: a pull-to-refresh landing while a load-more was in flight
  /// did nothing, and `Future.wait` over several paginations resolved before
  /// the work had actually finished, so the refresh spinner stopped early.
  ///
  /// Callers now wait for the running load and then re-evaluate. A duplicate
  /// scroll request finds the freshness guard satisfied and returns without
  /// querying; a refresh (`reset: true`) skips that guard and goes to the
  /// network, which is what was asked for.
  final Map<String, Completer<void>> _inFlight = <String, Completer<void>>{};

  String? _goodsKey;
  String? _workersKey;
  static const String _ratingsKey = 'workersByRating';
  static const String _askedServicesKey = 'askedServices';

  /// The signed-in user's phone, or a clear failure for guests.
  String get _currentPhone {
    if (phone.isEmpty) {
      throw StateError(
        'No signed-in user: this action is not available to guests.',
      );
    }
    return phone;
  }

  /// Waits out every load already running for [key].
  ///
  /// A loop rather than a single await: two callers can be parked on the same
  /// completer, and the first one released may start a fresh load that the
  /// second still has to wait behind.
  Future<void> _awaitInFlight(String key) async {
    while (_inFlight[key] != null) {
      await _inFlight[key]!.future;
    }
  }

  /// Registers a load against [key] for the duration of [body].
  Future<void> _runGuarded(String key, Future<void> Function() body) async {
    final Completer<void> completer = Completer<void>();
    _inFlight[key] = completer;
    try {
      await body();
    } finally {
      _inFlight.remove(key);
      completer.complete();
    }
  }

  bool _isFresh(String key) {
    final DateTime? loadedAt = _loadedAt[key];
    return loadedAt != null && DateTime.now().difference(loadedAt) < cacheTtl;
  }

  void _markLoaded(String key, {required bool completed}) {
    _loadedAt[key] = DateTime.now();
    _completedByKey[key] = completed;
  }

  bool _completedFor(String key) => _completedByKey[key] ?? false;

  /// Turns an exception into a short, stable identifier for the UI.
  ///
  /// Firebase failures surface their code (`permission-denied`, `unavailable`,
  /// `unauthenticated`, ...) so the UI can map them to copy; anything else
  /// falls back to the exception text.
  static String _describeError(Object error) {
    if (error is FirebaseException) {
      return error.code;
    }
    return error.toString();
  }

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('UsersCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  Future<UserModel?> getCurrentUserData(phone) async {
    if (!isGuestUser) {
      this.phone = phone;
      currentUserModel = await usersFirestore.gettUserDataByPhone(phone);

      emit(UserDataStates(
        userModel: currentUserModel!,
      ));
      return currentUserModel!;
    }
    return null;
  }

  /// Download URL of the small variant of [originalUrl], or `null` when the
  /// image predates thumbnail generation (callers fall back to [originalUrl]).
  Future<String?> thumbnailUrlFor(String originalUrl) =>
      storage.thumbnailUrlFor(originalUrl);

  Future paginateAllGoods(
      {bool? wasLargeEquipment, bool? reset, String? location}) async {
// this as the swich can return a false while the conditions in the pagintae methode is
// based on the if the variable is null or not ;
    final bool? equipmentFilter =
        wasLargeEquipment == false ? null : wasLargeEquipment;
    final String key = 'goods|$equipmentFilter|$location';

    await _awaitInFlight(key);

    final bool filterChanged = _goodsKey != null && _goodsKey != key;
    final bool wantsFirstPage =
        reset == true || filterChanged || goods.isEmpty;

    // Same filter, recently loaded, and not an explicit refresh: serve what is
    // already in memory.
    //
    // `reset != true` is what makes pull-to-refresh work. Without it a refresh
    // of an already-loaded list satisfied this guard and re-emitted the cached
    // page, so the gesture spun and changed nothing until the TTL lapsed.
    //
    // Deliberately not conditioned on `goods.isNotEmpty`: a genuinely empty
    // result is a result, and re-querying it on every visit to the page billed
    // a read to re-learn that the collection is still empty.
    if (wantsFirstPage && !filterChanged && reset != true && _isFresh(key)) {
      emit(UserGoodsStates(goods: goods, completed: _completedFor(key)));
      return;
    }

    if (wantsFirstPage) goods = [];
    _goodsKey = key;

    await _runGuarded(key, () async {
      try {
        final QueryPage page = await usersFirestore.paginateAllGoods(
          wasLargeEquipment: equipmentFilter,
          location: location,
          reset: wantsFirstPage,
        );

        goods.addAll(page.docs.map((e) => GoodModel.fromJson(e.data() as Map)).where(
            (GoodModel good) => !BlockedUsers.instance.contains(good.phone)));
        _markLoaded(key, completed: page.exhausted);
        emit(UserGoodsStates(goods: goods, completed: page.exhausted));
      } catch (e, s) {
        _logError('paginateAllGoods', e, s);
        // Do not cache a failure: the next attempt must hit the network again.
        _loadedAt.remove(key);
        emit(UserGoodsStates(
            goods: goods, completed: true, error: _describeError(e)));
      }
    });
  }

  void emitWorkerGoodsStates() {
    emit(UserGoodsStates(goods: goods, completed: false));
  }

  void emitWorkersByRatingStates() {
    emit(WorkersByRatingStates(
        workersByRating: workersByRating, completed: false));
  }

  /// Re-emits the requests already in memory, without touching Firestore.
  ///
  /// The projects page needs a [CustomersAskedServices] on the wire before it
  /// can render anything, and the last state emitted is usually some other
  /// screen's. Calling `paginateAllAskedServices` just to get one would fetch
  /// the *next* page — a billed read per visit — because the first-page guard
  /// only fires when the in-memory list is empty. This says "here is what we
  /// already have" for free; the page falls back to a real fetch when the list
  /// is genuinely empty.
  void emitAskedServicesStates() {
    emit(CustomersAskedServices(
      askedServices,
      _completedFor('$_askedServicesKey|${askedServicesFilter.name}'),
      filter: askedServicesFilter,
    ));
  }

  void resetWorkersWhenDisposeWorkersPage() {
    workers = [];
  }

  /// Drops every blocked author's content out of the lists already in memory.
  ///
  /// The pagination methods filter as they map documents, which covers anything
  /// fetched *after* a block. It does not cover the far more likely case: the
  /// user blocks someone from a card they are looking at right now, goes back,
  /// and finds that person still sitting in the feed they came from — because
  /// that list was loaded before the block and is cached until the next reset.
  ///
  /// Re-emits all four feeds so whichever one is on screen rebuilds. Emitting
  /// to pages that are not mounted costs nothing.
  void purgeBlockedFromLoadedLists() {
    bool contains(String? phone) => BlockedUsers.instance.contains(phone);

    workers.removeWhere((UserModel w) => contains(w.phone));
    workersByRating.removeWhere((UserModel w) => contains(w.phone));
    goods.removeWhere((GoodModel g) => contains(g.phone));
    askedServices.removeWhere((AskedService s) => contains(s.customerPhone));

    emit(WorkersStates(workers, _completedFor(_workersKey ?? '')));
    emit(WorkersByRatingStates(
        workersByRating: workersByRating, completed: _completedFor(_ratingsKey)));
    emit(UserGoodsStates(goods: goods, completed: _completedFor(_goodsKey ?? '')));
    emitAskedServicesStates();
  }

  Future paginateAllWorkersByServiceAndLocation(
      {String? location, String? service, bool? reset}) async {
    final String key = 'workers|$service|$location';

    await _awaitInFlight(key);

    final bool filterChanged = _workersKey != null && _workersKey != key;
    final bool wantsFirstPage =
        reset == true || filterChanged || workers.isEmpty;

    // See [paginateAllGoods] for why `reset != true` and the absent
    // `isNotEmpty` check both matter.
    if (wantsFirstPage && !filterChanged && reset != true && _isFresh(key)) {
      emit(WorkersStates(workers, _completedFor(key)));
      return;
    }

    if (wantsFirstPage) workers = [];
    _workersKey = key;

    emit(WorkersLoadingStates());

    await _runGuarded(key, () async {
      try {
        final QueryPage page = await usersFirestore.paginateAllWorkers(
          location: location,
          reset: wantsFirstPage,
          service: service,
        );

        workers.addAll(page.docs
            .map((e) => UserModel.fromJson(e.data() as Map))
            .where((UserModel worker) =>
                !BlockedUsers.instance.contains(worker.phone)));
        _markLoaded(key, completed: page.exhausted);
        emit(WorkersStates(workers, page.exhausted));
      } catch (e, s) {
        _logError('paginateAllWorkersByServiceAndLocation', e, s);
        _loadedAt.remove(key);
        emit(WorkersStates(workers, true, _describeError(e)));
      }
    });
  }

  Future paginateAllWorkersByRatings(bool? reset) async {
    const String key = _ratingsKey;

    await _awaitInFlight(key);

    final bool wantsFirstPage = reset == true || workersByRating.isEmpty;

    // See [paginateAllGoods]. This one is called as
    // `paginateAllWorkersByRatings(true)` by the home pull-to-refresh, so
    // without `reset != true` the top-rated carousel never refreshed at all.
    if (wantsFirstPage && reset != true && _isFresh(key)) {
      emit(WorkersByRatingStates(
          workersByRating: workersByRating, completed: _completedFor(key)));
      return;
    }

    if (wantsFirstPage) workersByRating = [];

    await _runGuarded(key, () async {
      try {
        final QueryPage page = await usersFirestore.paginateAllWorkers(
            byRating: true, reset: wantsFirstPage);

        workersByRating.addAll(page.docs
            .map((e) => UserModel.fromJson(e.data() as Map))
            .where((UserModel worker) =>
                !BlockedUsers.instance.contains(worker.phone)));
        _markLoaded(key, completed: page.exhausted);
        emit(WorkersByRatingStates(
            workersByRating: workersByRating, completed: page.exhausted));
      } catch (e, s) {
        _logError('paginateAllWorkersByRatings', e, s);
        _loadedAt.remove(key);
        emit(WorkersByRatingStates(
            workersByRating: workersByRating,
            completed: true,
            error: _describeError(e)));
      }
    });
  }

  /// Which slice of the requests is currently loaded (الكل / المفتوحة /
  /// المغلقة). Contractors browse المفتوحة by default — the whole point of the
  /// open/closed flag is that they stop calling customers who already hired
  /// somebody.
  AskedServiceFilter askedServicesFilter = AskedServiceFilter.open;

  /// Upper bound on pages fetched in one [paginateAllAskedServices] call while
  /// looking for rows that match the filter.
  ///
  /// The open/closed filter runs client-side (see
  /// [UsersFirestore.paginateAskedServices]), so a page can come back full and
  /// still contribute nothing to the list. Without this loop the list would be
  /// empty *and* unscrollable, leaving no way to reach the next page; without
  /// the bound, a long run of non-matching documents would burn reads
  /// unattended.
  static const int _askedServicesMaxRoundsPerCall = 4;

  Future paginateAllAskedServices({
    AskedServiceFilter? filter,
    bool reset = false,
  }) async {
    final AskedServiceFilter wanted = filter ?? askedServicesFilter;
    final String key = '$_askedServicesKey|${wanted.name}';

    await _awaitInFlight(key);

    final bool filterChanged = wanted != askedServicesFilter;
    final bool wantsFirstPage = reset || filterChanged || askedServices.isEmpty;

    // Same filter, recently loaded: serve what is already in memory.
    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      askedServicesFilter = wanted;
      emit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: wanted));
      return;
    }

    // A new filter reuses the same underlying query, so the list and the
    // Firestore cursor have to be dropped together — paging on with a stale
    // cursor would skip straight past the newest matching requests.
    if (wantsFirstPage) askedServices = [];
    askedServicesFilter = wanted;

    await _runGuarded(key, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;

        for (int round = 0;
            round < _askedServicesMaxRoundsPerCall && added == 0;
            round++) {
          final QueryPage page = await usersFirestore
              .paginateAskedServices(reset: isFirstRound, filter: wanted);
          isFirstRound = false;

          // Counted after filtering, not before: the loop keeps fetching while
          // `added == 0`, so a page that held nothing but blocked customers has
          // to read as "found nothing" and pull the next one.
          final List<AskedService> visible = page.docs
              .map((e) => AskedService.fromJson(e.data() as Map))
              .where((AskedService service) =>
                  !BlockedUsers.instance.contains(service.customerPhone))
              .toList();

          askedServices.addAll(visible);
          added += visible.length;

          // Checked after the rows are taken, so the last page's contents are
          // never dropped on the way out.
          if (page.exhausted) {
            completed = true;
            break;
          }
        }

        _markLoaded(key, completed: completed);
        emit(CustomersAskedServices(askedServices, completed, filter: wanted));
      } catch (e, s) {
        _logError('paginateAllAskedServices', e, s);
        // Do not cache a failure: the retry row must hit the network again.
        _loadedAt.remove(key);
        emit(CustomersAskedServices(askedServices, true,
            error: _describeError(e), filter: wanted));
      }
    });
  }

  // ===========================================================================
  // "طلباتي" — the signed-in customer's own requests.
  //
  // Its own list, its own cursor and its own state, fed by a direct query on
  // `users/{phone}/askedServices`. The screen used to render
  // [askedServices] — the global browse feed — filtered by `customerPhone` on
  // the client, which billed a page of everybody's requests per page of the
  // caller's own and hid their requests entirely once the platform had
  // [UsersFirestore.pageSize] newer ones from other people.
  // ===========================================================================

  List<AskedService> myAskedServices = [];

  /// Which slice of [myAskedServices] is loaded. Defaults to الكل: a customer
  /// looking at their own posts wants all of them, open and closed.
  AskedServiceFilter myAskedServicesFilter = AskedServiceFilter.all;

  static const String _myAskedServicesKey = 'myAskedServices';

  /// See [_askedServicesMaxRoundsPerCall] — the open/closed filter runs
  /// client-side here too, so a full page can still contribute nothing.
  Future<void> paginateMyAskedServices({
    AskedServiceFilter? filter,
    bool reset = false,
  }) async {
    final String? me = currentUserModel?.phone ?? (phone.isEmpty ? null : phone);
    final AskedServiceFilter wanted = filter ?? myAskedServicesFilter;

    if (isGuestUser || me == null || me.isEmpty) {
      myAskedServicesFilter = wanted;
      emit(MyAskedServices(const <AskedService>[], true, filter: wanted));
      return;
    }

    final String key = '$_myAskedServicesKey|$me|${wanted.name}';
    await _awaitInFlight(key);

    final bool filterChanged = wanted != myAskedServicesFilter;
    final bool wantsFirstPage =
        reset || filterChanged || myAskedServices.isEmpty;

    if (wantsFirstPage && !filterChanged && !reset && _isFresh(key)) {
      myAskedServicesFilter = wanted;
      emit(MyAskedServices(myAskedServices, _completedFor(key), filter: wanted));
      return;
    }

    if (wantsFirstPage) myAskedServices = [];
    myAskedServicesFilter = wanted;

    await _runGuarded(key, () async {
      try {
        bool completed = false;
        bool isFirstRound = wantsFirstPage;
        int added = 0;

        for (int round = 0;
            round < _askedServicesMaxRoundsPerCall && added == 0;
            round++) {
          final QueryPage page = await usersFirestore.paginateMyAskedServices(
            phone: me,
            reset: isFirstRound,
            filter: wanted,
          );
          isFirstRound = false;

          myAskedServices.addAll(
              page.docs.map((e) => AskedService.fromJson(e.data() as Map)));
          added += page.length;

          if (page.exhausted) {
            completed = true;
            break;
          }
        }

        _markLoaded(key, completed: completed);
        emit(MyAskedServices(myAskedServices, completed, filter: wanted));
      } catch (e, s) {
        _logError('paginateMyAskedServices', e, s);
        _loadedAt.remove(key);
        emit(MyAskedServices(myAskedServices, true,
            error: _describeError(e), filter: wanted));
      }
    });
  }

  /// Re-emits "طلباتي" from the current in-memory list.
  void _emitMyAskedServices() {
    emit(MyAskedServices(
      myAskedServices,
      _completedFor(
        '$_myAskedServicesKey|${currentUserModel?.phone ?? phone}'
        '|${myAskedServicesFilter.name}',
      ),
      filter: myAskedServicesFilter,
    ));
  }

  /// Closes ("تم العثور على مقاول") or reopens one request, and reports whether
  /// the write landed.
  ///
  /// The in-memory model is mutated **only after** Firestore acknowledges the
  /// write, so a failed close never leaves the card claiming to be closed; on
  /// failure the reason is carried in
  /// [CustomersAskedServices.statusError] and `false` comes back so the caller
  /// can skip its success toast.
  ///
  /// The request is not dropped from the loaded list when it stops matching the
  /// active filter: the owner closing their own request should watch it go grey
  /// in place, not watch it vanish.
  Future<bool> setAskedServiceOpenFromCubit({
    required AskedService askedService,
    required bool isOpen,
  }) async {
    final String key = '$_askedServicesKey|${askedServicesFilter.name}';

    emit(CustomersAskedServices(askedServices, _completedFor(key),
        filter: askedServicesFilter, statusUpdatingDate: askedService.date));

    try {
      await usersFirestore.setAskedServiceOpen(
        phone: askedService.customerPhone,
        date: askedService.date,
        isOpen: isOpen,
      );

      askedService.isOpen = isOpen;
      // The lists may hold a different instance deserialized from the same
      // document (the detail page is handed one object, the list another), and
      // "طلباتي" holds its own copies of the same requests.
      for (final AskedService loaded in <AskedService>[
        ...askedServices,
        ...myAskedServices,
      ]) {
        if (loaded.customerPhone == askedService.customerPhone &&
            loaded.date == askedService.date) {
          loaded.isOpen = isOpen;
        }
      }

      emit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: askedServicesFilter));
      _emitMyAskedServices();

      // Closing is the one that matters — a contractor whose offer is still
      // outstanding is otherwise left waiting on a request that has already
      // been filled — but reopening is announced too, because it is the moment
      // an offer they wrote off becomes live again.
      await _notifyApplicants(
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
        event: NotificationEvents.requestOpenChanged(
          customerName: askedService.customerName,
          isOpen: isOpen,
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
        ),
      );
      return true;
    } catch (e, s) {
      _logError('setAskedServiceOpenFromCubit', e, s);
      emit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: askedServicesFilter, statusError: _describeError(e)));
      return false;
    }
  }

  /// Files the signed-in contractor's application for [askedService].
  ///
  /// Throws on failure so the caller can keep its "تم إرسال طلبك" toast behind
  /// a completed write; the local counter is only bumped for a genuinely new
  /// application, matching what the batch did on the server.
  Future<void> applyToAskedServiceFromCubit({
    required AskedService askedService,
    required String message,
  }) async {
    final UserModel? me = currentUserModel;
    if (me == null) {
      throw StateError('No signed-in user: applying requires an account.');
    }

    final ServiceApplication application = ServiceApplication(
      contractorPhone: me.phone,
      contractorName: me.name,
      contractorImageUrl: me.imageUrl,
      message: message.trim(),
      date: DateTime.now().toString(),
    );

    final bool isNew = await usersFirestore.applyToAskedService(
      customerPhone: askedService.customerPhone,
      serviceDate: askedService.date,
      application: application,
    );

    if (isNew) {
      askedService.applicationsCount++;
      for (final AskedService loaded in askedServices) {
        if (loaded.customerPhone == askedService.customerPhone &&
            loaded.date == askedService.date &&
            !identical(loaded, askedService)) {
          loaded.applicationsCount = askedService.applicationsCount;
        }
      }
      emit(CustomersAskedServices(
          askedServices, _completedFor('$_askedServicesKey|${askedServicesFilter.name}'),
          filter: askedServicesFilter));
    }

    // Only a genuinely new application is announced. Re-filing edits the same
    // document (the id is the contractor's phone), and pushing "عرض جديد" every
    // time a contractor fixes a typo in their message would train the customer
    // to ignore the notification that matters.
    if (isNew) {
      await _notify(
        recipient: askedService.customerPhone,
        event: NotificationEvents.applicationFiled(
          contractorName: me.name,
          contractorPhone: me.phone,
          customerPhone: askedService.customerPhone,
          serviceDate: askedService.date,
        ),
      );
    }
  }

  /// Counts this user's first view of [askedService].
  ///
  /// Deduplicated in `shared_preferences`, so a request the user keeps
  /// reopening is one write ever, not one per visit. The owner's own visits and
  /// guests are not counted — an owner refreshing their own post would
  /// otherwise inflate the number they are trying to read, and guests have no
  /// identity to deduplicate against.
  ///
  /// Failures are swallowed: a view counter must never block or interrupt
  /// opening a request.
  Future<void> registerAskedServiceView(AskedService askedService) async {
    if (isGuestUser || phone.isEmpty) return;
    if (askedService.customerPhone == phone) return;

    final String key =
        'viewed|${askedService.customerPhone}|${askedService.date}';
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(key) == true) return;

      await usersFirestore.incrementAskedServiceViews(
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
      );

      // Only after the write lands, so a failed write is retried next time.
      await prefs.setBool(key, true);
      askedService.views++;
    } catch (e, s) {
      _logError('registerAskedServiceView', e, s);
    }
  }

  Future<List<ServiceApplication>> loadAskedServiceApplications(
      AskedService askedService) {
    return usersFirestore.fetchAskedServiceApplications(
      customerPhone: askedService.customerPhone,
      serviceDate: askedService.date,
    );
  }

  /// The signed-in contractor's own application on [askedService], or `null`.
  Future<ServiceApplication?> loadMyApplication(
      AskedService askedService) async {
    if (phone.isEmpty) return null;
    return usersFirestore.fetchMyApplication(
      customerPhone: askedService.customerPhone,
      serviceDate: askedService.date,
      contractorPhone: phone,
    );
  }

  Future<void> setApplicationStatusFromCubit({
    required AskedService askedService,
    required ServiceApplication application,
    required ServiceApplicationStatus status,
  }) async {
    await usersFirestore.setApplicationStatus(
      customerPhone: askedService.customerPhone,
      serviceDate: askedService.date,
      contractorPhone: application.contractorPhone,
      status: status,
    );
    // Only after the write lands.
    application.status = status;

    // A decision on somebody's application is the single most awaited event in
    // this app — the contractor has no other way to learn it happened, because
    // nothing in the UI polls the application they filed.
    // Moving an application back to pending is a correction, not news, so it
    // stays silent.
    NotificationEvent? event;
    if (status == ServiceApplicationStatus.approved) {
      event = NotificationEvents.applicationApproved(
        customerName: askedService.customerName,
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
      );
    } else if (status == ServiceApplicationStatus.rejected) {
      event = NotificationEvents.applicationRejected(
        customerName: askedService.customerName,
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
      );
    }

    if (event != null) {
      await _notify(recipient: application.contractorPhone, event: event);
    }
  }

  Future updateNameFromCubit(
      {required String name,
      required String phone,
      required BuildContext context}) async {
    await usersFirestore.updateName(
        name: name, phone: phone, wasCustomer: currentUserModel!.wasCustomer);
    currentUserModel!.name = name;
    showDoneToast('تم تعديل الأسم', context);
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future updateProfileImageUrl() async {
    String? url;
    File? file;
    ImagePicker picker = ImagePicker();
    XFile? xFile = await picker.pickImage(source: ImageSource.gallery);
    if (xFile != null) {
      String imageName = basename(xFile.path);
      file = File(xFile.path);
      url = await storage.uploadImage(file, imageName);
      await usersFirestore.updateImageUrl(
          url: url,
          phone: _currentPhone,
          wasCustomer: currentUserModel!.wasCustomer);
      currentUserModel!.imageUrl = url;
    }

    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future addNewService({required String service, required context}) async {
    await usersFirestore.addNewService(service: service, phone: _currentPhone);
    currentUserModel!.services.add(service);

    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
    showToast('تم إضافه خدمه جديده',
        position: StyledToastPosition.top,
        duration: const Duration(seconds: 2),
        backgroundColor: Colors.green,
        textAlign: TextAlign.end,
        context: context);
  }

  Future<UserModel> getEachWorkerDataFromCubit(String phone) async {
    return await usersFirestore.getEachWorkerData(phone);
  }

  Future addNewGoodFromCubit2(GoodModel goodModel, context) async {
    await usersFirestore.addNewGood2(goodModel: goodModel, phone: _currentPhone);
    goods.add(goodModel);
    goods.sort(
      (a, b) => b.date.compareTo(a.date),
    );
    showDoneToast('تم إضافة منتج جديد', context);
    emit(UserGoodsStates(goods: goods, completed: false));
  }

  Future removeUserService(String service) async {
    await usersFirestore.removeService(_currentPhone, service);
  }

  Future<String> uploadImage(File file, String name) async {
    return await storage.uploadImage(file, name);
  }

  Future updateHourRateFormCubit(
      {required String rate, required BuildContext context}) async {
    await usersFirestore.updateUserHourRate(rate: rate, phone: _currentPhone);
    currentUserModel!.hourlyRate = rate;
    showDoneToast('تم تعديل سعر ساعه العمل', context);
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future updateUserAboutMe(String aboutMe, context) async {
    await usersFirestore.updateAboutMe(aboutMe);
    currentUserModel!.aboutMe = aboutMe;
    showDoneToast('تم إضافه نبذه', context);
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future addCommentToWorkerFromCubit(
      {required CommentModel commentModel, required String workerPhone}) async {
    await usersFirestore.addCommentToWorker(commentModel, workerPhone);
  }

  Future addRatingsFromCubit({
    required UserModel workerToBeRated,
    required RateModel rateModel,
  }) async {
    await usersFirestore.addRating(
        workerToBeRated: workerToBeRated, rateModel: rateModel);
  }

  Future addNewProject({
    required String name,
    required String comment,
    required String date,
    required String imageUrl,
  }) async {
    ProjectModel projectModel = ProjectModel(
        name: name, date: date, imageUrl: imageUrl, comment: comment);
    await usersFirestore.addProject(projectModel);
    currentUserModel!.projects.add(projectModel.toJson());
    emit(UserDataStates(
      userModel: currentUserModel!,
    ));
  }

  Future uploadAskedService(
      AskedService askedService, BuildContext context) async {
    await usersFirestore.addAskedService(askedService);
    askedServices.add(askedService);
    askedServices.sort(
      (b, a) => a.date.compareTo(b.date),
    );
    // "طلباتي" reads its own collection, so a freshly published request has to
    // be mirrored into it too or the customer publishes and sees nothing.
    myAskedServices.add(askedService);
    myAskedServices.sort((b, a) => a.date.compareTo(b.date));
    showDoneToast('تم نشر الطلب', context);

    emit(CustomersAskedServices(askedServices, false,
        filter: askedServicesFilter));
    _emitMyAskedServices();
  }

  /// Returns `true` only when Firestore accepted the edit.
  ///
  /// Callers used to fire this and pop the dialog immediately, so the card
  /// showed the new text whether or not the write landed. There was also no
  /// try/catch anywhere on the chain, and the `firstWhere` below threw
  /// `StateError` whenever the edited request was not in the loaded page — an
  /// unhandled async error nobody ever saw.
  Future<bool> editAskedSeriveDetails(askedServiceDate, newDeatils) async {
    final UserModel? me = currentUserModel;
    if (me == null) return false;
    try {
      await usersFirestore.editAskedServiceDetails(
        me.phone,
        askedServiceDate,
        newDeatils,
      );
      for (final AskedService s in <AskedService>[
        ...askedServices,
        ...myAskedServices,
      ]) {
        if (s.date == askedServiceDate) s.serviceDetails = newDeatils;
      }
      emit(CustomersAskedServices(askedServices, false,
          filter: askedServicesFilter));
      _emitMyAskedServices();

      // Addressed from the edit itself, not from the loaded list: a request
      // being edited from a screen that never paged it in is still a request
      // its applicants priced an offer against.
      await _notifyApplicants(
        customerPhone: me.phone,
        serviceDate: askedServiceDate,
        event: NotificationEvents.requestEdited(
          customerName: me.name,
          customerPhone: me.phone,
          serviceDate: askedServiceDate,
        ),
      );
      return true;
    } catch (e, s) {
      _logError('editAskedSeriveDetails', e, s);
      return false;
    }
  }

  /// Returns `true` only when the delete landed. The local list is mutated
  /// here, so callers must not follow this with a `paginate...` call — that
  /// paged forward and bought 15 unnecessary reads per delete.
  Future<bool> deleteGood(GoodModel goodModel) async {
    try {
      await usersFirestore.removeGood(goodModel);
      goods.removeWhere(
          (g) => g.phone == goodModel.phone && g.date == goodModel.date);
      emit(UserGoodsStates(goods: goods, completed: false));
      return true;
    } catch (e, s) {
      _logError('deleteGood', e, s);
      return false;
    }
  }

  // ===========================================================================
  // Notifications
  //
  // Every helper here is best-effort and never throws: the action each one
  // announces has already committed, so a failed inbox write must not be
  // reported to the user as a failed action. Failures are logged, not
  // swallowed silently.
  // ===========================================================================

  /// Announces [event] to one person.
  ///
  /// Skips the acting user: nobody needs to be told about their own action, and
  /// it would be a billed write to do it.
  Future<void> _notify({
    required String recipient,
    required NotificationEvent event,
  }) async {
    if (recipient.isEmpty || recipient == phone) return;
    try {
      await _notifications.createEvent(
        recipientPhone: recipient,
        event: event,
      );
    } catch (e, s) {
      _logError('_notify', e, s);
    }
  }

  /// Announces [event] to everyone who applied to [askedService].
  ///
  /// Costs one query (up to 50 documents) plus one write per applicant, which
  /// is why it is reserved for the three things that genuinely invalidate an
  /// offer somebody already made — the request being closed, re-scoped, or
  /// withdrawn — and is never attached to a view or a counter bump.
  ///
  /// [applications] lets a caller pass a list it has already paid for. The
  /// delete flow **must** use it: the applicants have to be read before the
  /// request goes away.
  Future<void> _notifyApplicants({
    required String customerPhone,
    required String serviceDate,
    required NotificationEvent event,
    List<ServiceApplication>? applications,
  }) async {
    try {
      final List<ServiceApplication> recipients = applications ??
          await usersFirestore.fetchAskedServiceApplications(
            customerPhone: customerPhone,
            serviceDate: serviceDate,
          );
      if (recipients.isEmpty) return;

      await _notifications.createEventForMany(
        recipients:
            recipients.map((ServiceApplication a) => a.contractorPhone),
        event: event,
        excludePhone: phone,
      );
    } catch (e, s) {
      _logError('_notifyApplicants', e, s);
    }
  }

  /// Reads the applicants for [askedService] without letting a failure reach
  /// the caller — used to capture them before a delete removes the request.
  Future<List<ServiceApplication>> _applicantsOrEmpty(
      AskedService askedService) async {
    try {
      return await usersFirestore.fetchAskedServiceApplications(
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
      );
    } catch (e, s) {
      _logError('_applicantsOrEmpty', e, s);
      return <ServiceApplication>[];
    }
  }

  /// Returns `true` only when the delete landed. See [deleteGood].
  Future<bool> deleteAskedService(AskedService askedService) async {
    // Read the applicants *before* the request is removed — afterwards there is
    // nothing left to read them from, and these are precisely the people who
    // need to hear that the job they bid on is gone.
    final List<ServiceApplication> applicants =
        await _applicantsOrEmpty(askedService);

    try {
      await usersFirestore.removeAskedService(askedService);
      askedServices.removeWhere((s) =>
          s.customerPhone == askedService.customerPhone &&
          s.date == askedService.date);
      myAskedServices.removeWhere((s) =>
          s.customerPhone == askedService.customerPhone &&
          s.date == askedService.date);
      emit(CustomersAskedServices(askedServices, false,
          filter: askedServicesFilter));
      _emitMyAskedServices();

      await _notifyApplicants(
        customerPhone: askedService.customerPhone,
        serviceDate: askedService.date,
        applications: applicants,
        event: NotificationEvents.requestWithdrawn(
          customerName: askedService.customerName,
          customerPhone: askedService.customerPhone,
        ),
      );
      return true;
    } catch (e, s) {
      _logError('deleteAskedService', e, s);
      return false;
    }
  }
}
