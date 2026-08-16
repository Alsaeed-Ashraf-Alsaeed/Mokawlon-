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

import 'package:real_state/data/web_services/users_firestore/Users_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/firebase_storage.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:path/path.dart';
import 'package:real_state/shared.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/company_model.dart';
import '../../data/models/rate__model.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../main.dart';

class UsersCubit extends Cubit<UserStates> {
  UsersCubit() : super(UserInitialStates());
  UsersFirestore usersFirestore = UsersFirestore();
  UserModel? currentUserModel;
  Storage storage = Storage();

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

  /// Guards against the same page being requested twice concurrently — scroll
  /// listeners fire repeatedly while a fetch is still in flight.
  final Set<String> _inFlight = <String>{};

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

    if (_inFlight.contains(key)) return;

    final bool filterChanged = _goodsKey != null && _goodsKey != key;
    final bool wantsFirstPage =
        reset == true || filterChanged || goods.isEmpty;

    // Same filter, recently loaded: serve what is already in memory.
    if (wantsFirstPage && !filterChanged && goods.isNotEmpty && _isFresh(key)) {
      emit(UserGoodsStates(goods: goods, completed: _completedFor(key)));
      return;
    }

    if (wantsFirstPage) goods = [];
    _goodsKey = key;
    _inFlight.add(key);

    try {
      final List<DocumentSnapshot>? page = await usersFirestore.paginateAllGoods(
        wasLargeEquipment: equipmentFilter,
        location: location,
        reset: wantsFirstPage,
      );

      // `null`/empty here is a genuine end-of-data, not a failure.
      if (page == null || page.isEmpty) {
        _markLoaded(key, completed: true);
        emit(UserGoodsStates(goods: goods, completed: true));
        return;
      }

      goods.addAll(page.map((e) => GoodModel.fromJson(e.data() as Map)));
      _markLoaded(key, completed: false);
      emit(UserGoodsStates(goods: goods, completed: false));
    } catch (e, s) {
      _logError('paginateAllGoods', e, s);
      // Do not cache a failure: the next attempt must hit the network again.
      _loadedAt.remove(key);
      emit(UserGoodsStates(
          goods: goods, completed: true, error: _describeError(e)));
    } finally {
      _inFlight.remove(key);
    }
  }

  void emitWorkerGoodsStates() {
    emit(UserGoodsStates(goods: goods, completed: false));
  }

  void emitWorkersByRatingStates() {
    emit(WorkersByRatingStates(
        workersByRating: workersByRating, completed: false));
  }

  void resetWorkersWhenDisposeWorkersPage() {
    workers = [];
  }

  Future paginateAllWorkersByServiceAndLocation(
      {String? location, String? service, bool? reset}) async {
    final String key = 'workers|$service|$location';

    if (_inFlight.contains(key)) return;

    final bool filterChanged = _workersKey != null && _workersKey != key;
    final bool wantsFirstPage =
        reset == true || filterChanged || workers.isEmpty;

    if (wantsFirstPage &&
        !filterChanged &&
        workers.isNotEmpty &&
        _isFresh(key)) {
      emit(WorkersStates(workers, _completedFor(key)));
      return;
    }

    if (wantsFirstPage) workers = [];
    _workersKey = key;
    _inFlight.add(key);

    emit(WorkersLoadingStates());

    try {
      final List<DocumentSnapshot>? page =
          await usersFirestore.paginateAllWorkers(
        location: location,
        reset: wantsFirstPage,
        service: service,
      );

      if (page == null || page.isEmpty) {
        _markLoaded(key, completed: true);
        emit(WorkersStates(workers, true));
        return;
      }

      workers.addAll(page.map((e) => UserModel.fromJson(e.data() as Map)));
      _markLoaded(key, completed: false);
      emit(WorkersStates(workers, false));
    } catch (e, s) {
      _logError('paginateAllWorkersByServiceAndLocation', e, s);
      _loadedAt.remove(key);
      emit(WorkersStates(workers, true, _describeError(e)));
    } finally {
      _inFlight.remove(key);
    }
  }

  Future paginateAllWorkersByRatings(bool? reset) async {
    const String key = _ratingsKey;

    if (_inFlight.contains(key)) return;

    final bool wantsFirstPage = reset == true || workersByRating.isEmpty;

    if (wantsFirstPage && workersByRating.isNotEmpty && _isFresh(key)) {
      emit(WorkersByRatingStates(
          workersByRating: workersByRating, completed: _completedFor(key)));
      return;
    }

    if (wantsFirstPage) workersByRating = [];
    _inFlight.add(key);

    try {
      final List<DocumentSnapshot>? page = await usersFirestore
          .paginateAllWorkers(byRating: true, reset: wantsFirstPage);

      if (page == null || page.isEmpty) {
        _markLoaded(key, completed: true);
        emit(WorkersByRatingStates(
            workersByRating: workersByRating, completed: true));
        return;
      }

      workersByRating
          .addAll(page.map((e) => UserModel.fromJson(e.data() as Map)));
      _markLoaded(key, completed: false);
      emit(WorkersByRatingStates(
          workersByRating: workersByRating, completed: false));
    } catch (e, s) {
      _logError('paginateAllWorkersByRatings', e, s);
      _loadedAt.remove(key);
      emit(WorkersByRatingStates(
          workersByRating: workersByRating,
          completed: true,
          error: _describeError(e)));
    } finally {
      _inFlight.remove(key);
    }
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

    if (_inFlight.contains(key)) return;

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
    _inFlight.add(key);

    try {
      bool completed = false;
      bool isFirstRound = wantsFirstPage;
      int added = 0;

      for (int round = 0;
          round < _askedServicesMaxRoundsPerCall && added == 0;
          round++) {
        final List<DocumentSnapshot>? page = await usersFirestore
            .paginateAskedServices(reset: isFirstRound, filter: wanted);
        isFirstRound = false;

        // `null` is a genuine end-of-data. An empty list is not: it means the
        // page held only requests the filter rejected, so keep going.
        if (page == null) {
          completed = true;
          break;
        }

        askedServices
            .addAll(page.map((e) => AskedService.fromJson(e.data() as Map)));
        added += page.length;
      }

      _markLoaded(key, completed: completed);
      emit(CustomersAskedServices(askedServices, completed, filter: wanted));
    } catch (e, s) {
      _logError('paginateAllAskedServices', e, s);
      // Do not cache a failure: the retry row must hit the network again.
      _loadedAt.remove(key);
      emit(CustomersAskedServices(askedServices, true,
          error: _describeError(e), filter: wanted));
    } finally {
      _inFlight.remove(key);
    }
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
      // The list may hold a different instance deserialized from the same
      // document (the detail page is handed one object, the list another).
      for (final AskedService loaded in askedServices) {
        if (loaded.customerPhone == askedService.customerPhone &&
            loaded.date == askedService.date) {
          loaded.isOpen = isOpen;
        }
      }

      emit(CustomersAskedServices(askedServices, _completedFor(key),
          filter: askedServicesFilter));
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
    showDoneToast('تم نشر الطلب', context);

    emit(CustomersAskedServices(askedServices, false,
        filter: askedServicesFilter));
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
      for (final AskedService s in askedServices) {
        if (s.date == askedServiceDate) s.serviceDetails = newDeatils;
      }
      emit(CustomersAskedServices(askedServices, false,
          filter: askedServicesFilter));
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

  /// Returns `true` only when the delete landed. See [deleteGood].
  Future<bool> deleteAskedService(AskedService askedService) async {
    try {
      await usersFirestore.removeAskedService(askedService);
      askedServices.removeWhere((s) =>
          s.customerPhone == askedService.customerPhone &&
          s.date == askedService.date);
      emit(CustomersAskedServices(askedServices, false,
          filter: askedServicesFilter));
      return true;
    } catch (e, s) {
      _logError('deleteAskedService', e, s);
      return false;
    }
  }
}
