// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import '../../data/posted_since.dart';

/// States emitted by `PropertiesCubit`.
///
/// Four independent surfaces listen to this one cubit — the home strip, the
/// public board, the author's own "عقاراتي" list, and the admin queue — so
/// each narrows with `buildWhen` to the state class it cares about, exactly
/// as the sponsored-ads surfaces do. One state class per surface: the four
/// hold genuinely different sets, and a shared list would have each
/// rebuilding on the others' fetches.
abstract class PropertiesStates {}

class PropertiesInitialState extends PropertiesStates {}

/// The home strip: already filtered down to what belongs on screen — live by
/// every gate at once, and not published by somebody this user has blocked.
/// An empty list is a normal state for a young section, not an error.
class PropertiesStripState extends PropertiesStates {
  PropertiesStripState({required this.properties, this.loading = false, this.error});

  final List<Property> properties;

  /// The first fetch is in flight — distinguished from "loaded and empty" so
  /// the strip holds its place instead of appearing after a beat.
  final bool loading;

  /// The API's refusal by its reason or code where there is one
  /// (`PropertiesCubit._describeError`). The strip hides rather than
  /// showing a broken row.
  final String? error;

  bool get isEmpty => properties.isEmpty;
}

/// The public board, for whichever filters are selected.
class PropertiesBoardState extends PropertiesStates {
  PropertiesBoardState({
    required this.properties,
    required this.offerGroup,
    required this.completed,
    this.city = '',
    this.district = '',
    this.typeFilter = '',
    this.since = kAnyTime,
    this.loadingMore = false,
    this.loading = false,
    this.error,
  });

  final List<Property> properties;

  /// The filters this list was fetched for — carried on the state so a page
  /// arriving after the user switched tabs is recognised as stale by the
  /// widget rather than rendered under the wrong heading.
  final PropertyOfferGroup offerGroup;
  final String city;

  /// A حي of [city], or `''` for all of them. Carried for the same reason the
  /// city is: the chip repaints from the state, not from a local field.
  final String district;

  /// A `kPropertyTypes` key, a `PropertyGroup.name`, or `''` for everything.
  final String typeFilter;

  /// The "posted within" window, carried for the same reason the others are:
  /// the chip row repaints from the state, not from a local field.
  final PostedSince since;

  final bool completed;
  final bool loadingMore;
  final bool loading;
  final String? error;

  bool get isEmpty => properties.isEmpty;
  bool get hasError => error != null;
}

/// The signed-in user's own listings, in every status — including refused
/// ones, because this is where the rejection reason is shown.
class PropertiesMineState extends PropertiesStates {
  PropertiesMineState({
    required this.properties,
    required this.completed,
    this.loadingMore = false,
    this.error,
  });

  final List<Property> properties;
  final bool completed;
  final bool loadingMore;
  final String? error;

  bool get isEmpty => properties.isEmpty;
  bool get hasError => error != null;
}

/// The admin queue, for whichever [filter] is selected.
class PropertiesAdminState extends PropertiesStates {
  PropertiesAdminState({
    required this.properties,
    required this.filter,
    required this.completed,
    this.loadingMore = false,
    this.error,
  });

  final List<Property> properties;
  final PropertyFilter filter;
  final bool completed;
  final bool loadingMore;
  final String? error;

  bool get isEmpty => properties.isEmpty;
  bool get hasError => error != null;
}

/// A write landed — published, decided, paused, deal marked, or deleted. Its
/// own state so every listening surface can react to a change made on
/// another one.
class PropertiesActionSuccessState extends PropertiesStates {
  PropertiesActionSuccessState({required this.operation, this.message});

  final String operation;
  final String? message;
}

/// A write failed — surfaced, never swallowed, so the UI can say the listing
/// did not publish instead of returning to a list that silently lacks it.
class PropertiesActionFailureState extends PropertiesStates {
  PropertiesActionFailureState({required this.operation, required this.error});

  final String operation;
  final String error;
}
