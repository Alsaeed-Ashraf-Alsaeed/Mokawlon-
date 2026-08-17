import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/good_model.dart';

import '../../data/models/asked_service_model.dart';

abstract class UserStates {}

class UserInitialStates extends UserStates {}

class UserDataStates extends UserStates {
  UserModel userModel;

  UserDataStates({
    required this.userModel,
  });
}

/// Common shape for the paginated list states.
///
/// `completed == true` used to mean two very different things — "there is
/// genuinely nothing more to load" and "the fetch blew up" — which is why an
/// offline or permission-denied page looked identical to the end of the list.
/// [error] separates them: it is `null` on a real end-of-data, and carries a
/// FirebaseException code (e.g. `permission-denied`, `unavailable`) or the
/// exception text otherwise.
mixin PaginationErrorState {
  String? get error;

  /// Whether this state ended on a failure rather than on end-of-data.
  bool get hasError => error != null;
}

class UserGoodsStates extends UserStates with PaginationErrorState {
  bool completed;

  @override
  final String? error;

  List<GoodModel> goods = [];

  UserGoodsStates({required this.goods, required this.completed, this.error});
}

class WorkersStates extends UserStates with PaginationErrorState {
  List<UserModel> workers = [];
  bool completed;

  @override
  final String? error;

  WorkersStates(this.workers, this.completed, [this.error]);
}

class WorkersLoadingStates extends UserStates {}

class WorkersByRatingStates extends UserStates with PaginationErrorState {
  bool completed;

  @override
  final String? error;

  List<UserModel> workersByRating = [];

  WorkersByRatingStates(
      {required this.workersByRating, required this.completed, this.error});
}

class CustomersAskedServices extends UserStates with PaginationErrorState {
  List<AskedService> askedServices = [];
  bool completed = false;

  @override
  final String? error;

  /// Which slice of the requests this list represents (الكل / المفتوحة /
  /// المغلقة). Carried in the state so the filter chips stay in sync with the
  /// data actually loaded.
  final AskedServiceFilter filter;

  /// `date` of the request whose open/closed write is currently in flight, or
  /// `null`. Lets exactly one card show a spinner instead of the whole list.
  final String? statusUpdatingDate;

  /// Why the last open/closed write failed, or `null`.
  ///
  /// Kept apart from [error]: that one means "loading a page failed" and drives
  /// the retry row at the bottom of the list, this one means "closing or
  /// reopening a request failed" and must not be confused with it.
  final String? statusError;

  CustomersAskedServices(
    this.askedServices,
    this.completed, {
    this.error,
    this.filter = AskedServiceFilter.open,
    this.statusUpdatingDate,
    this.statusError,
  });
}

/// The signed-in customer's own requests ("طلباتي").
///
/// Deliberately a separate state and a separate list from
/// [CustomersAskedServices]: that one backs the browse feed and the home
/// carousel, and is re-filtered and re-paged by them. Sharing it meant "طلباتي"
/// and the feed fought over the same list and the same cursor.
class MyAskedServices extends UserStates with PaginationErrorState {
  final List<AskedService> askedServices;
  final bool completed;

  @override
  final String? error;

  final AskedServiceFilter filter;

  MyAskedServices(
    this.askedServices,
    this.completed, {
    this.error,
    this.filter = AskedServiceFilter.all,
  });
}

class UserUpdated extends UserStates {
  bool updated = false;

  UserUpdated({required this.updated});
}
