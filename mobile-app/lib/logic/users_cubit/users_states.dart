// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/rated_filter.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/idea_model.dart';
import '../../data/models/my_offer.dart';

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
/// [error] separates them: it is `null` on a real end-of-data, and carries the
/// API's refusal by name — its reason, else its code (`UsersCubit._describeError`)
/// — or the exception text otherwise.
mixin PaginationErrorState {
  String? get error;

  /// Whether this state ended on a failure rather than on end-of-data.
  bool get hasError => error != null;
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

/// «الأفضل تقييماً» narrowed by its [filter] (`UsersCubit.ratedFiltered`): a state of its own, so the home carousel, which
/// draws every [WorkersByRatingStates], never draws a filtered list.
class RatedFilteredStates extends UserStates with PaginationErrorState {
  RatedFilteredStates({required this.filter, required this.workers, required this.completed, this.error});

  final RatedFilter filter;
  final List<UserModel> workers;
  final bool completed;

  @override
  final String? error;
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

/// One page of the signed-in contractor's own offers ("عروضي").
///
/// Its own state class rather than a flag on an existing one: this list is fed
/// by a `collectionGroup` query with its own cursor, and sharing a state with
/// the request feed would have the two overwrite each other's `completed` flag
/// whenever both were on screen.
class MyOffers extends UserStates with PaginationErrorState {
  MyOffers(
    this.offers,
    this.completed, {
    this.error,
    this.filter = OfferFilter.all,
    this.sort = OfferSort.latest,
    this.counts,
  });

  final List<MyOffer> offers;
  final bool completed;

  @override
  final String? error;

  /// Which slice the list represents, carried in the state so the filter chips
  /// stay in sync with the data actually loaded.
  final OfferFilter filter;

  /// The order the list is in (newest first by default).
  final OfferSort sort;

  /// How many offers each chip holds, every offer of the contractor's; null until a first page says.
  final OfferCounts? counts;
}

/// One page of معرض الأفكار — portfolio photos from across the platform.
///
/// Its own state rather than a flag on [WorkersStates], even though both are
/// fed by a query over `users`: the gallery pages independently of the
/// directory, carries its own trade and city filters, and the two are on screen
/// at the same time whenever the home feed is. Sharing a state would have them
/// overwriting each other's `completed` flag.
class IdeasStates extends UserStates with PaginationErrorState {
  IdeasStates(
    this.ideas,
    this.completed, {
    this.error,
    this.trade,
    this.city,
  });

  final List<IdeaPhoto> ideas;
  final bool completed;

  @override
  final String? error;

  /// Which slice the list represents, carried in the state so the filter chips
  /// stay in sync with the data actually loaded.
  final String? trade;
  final String? city;
}
