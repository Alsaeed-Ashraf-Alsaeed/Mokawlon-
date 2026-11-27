// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/models/sponsored_ad_model.dart';

/// States emitted by `SponsoredCubit`.
///
/// Three independent surfaces listen to this one cubit — the boards that show adverts between
/// their listings, the author's own "إعلاناتي" list, and the admin panel — so each narrows with
/// `buildWhen` to the state class it cares about, exactly as the
/// `NotificationsCubit` consumers do:
///
/// ```dart
/// BlocBuilder<SponsoredCubit, SponsoredStates>(
///   buildWhen: (previous, current) => current is SponsoredStripState,
///   ...
/// )
/// ```
///
/// One state class per surface rather than one shared list, because the three
/// hold genuinely different sets: the strip holds only what is live, the
/// author's list holds their own ads in every status including refused ones,
/// and the panel holds whatever the admin's filter is asking for. A single
/// state would have each of them rebuilding on the others' fetches and reading
/// rows that do not belong to them.
abstract class SponsoredStates {}

class SponsoredInitialState extends SponsoredStates {}

/// The group of live adverts the boards take turns from (named the strip, as the API names it).
///
/// [ads] is already filtered down to what belongs on screen — approved, active,
/// unexpired, and not published by somebody this user has blocked. A board
/// draws from it as-is and makes no judgements of its own, so there is exactly one
/// definition of "live" in the app and it is [SponsoredAd.isLive].
///
/// An empty list is a normal, common state: a young marketplace has no ads, and
/// the boards draw no advert at all rather than an empty-state card. It must not
/// be mistaken for an error — [error] is what says that.
class SponsoredStripState extends SponsoredStates {
  SponsoredStripState({required this.ads, this.loading = false, this.error});

  final List<SponsoredAd> ads;

  /// The first fetch is in flight. Distinguished from "loaded and empty" so the
  /// boards need not guess whether to wait.
  final bool loading;

  /// The API's refusal by its reason or code where there is one
  /// (`SponsoredCubit._describeError`). Set means the fetch failed; the
  /// boards draw no advert rather than showing a broken row, because it is
  /// decoration on somebody else's screen and must never become the thing that
  /// looks wrong on a board.
  final String? error;

  bool get isEmpty => ads.isEmpty;
}

/// The signed-in user's own announcements, in every status.
class SponsoredMineState extends SponsoredStates {
  SponsoredMineState({
    required this.ads,
    required this.completed,
    this.loadingMore = false,
    this.error,
  });

  final List<SponsoredAd> ads;

  /// No further pages on the server.
  final bool completed;

  /// A page request is in flight below the already-rendered rows.
  final bool loadingMore;

  /// Separates "there is genuinely nothing more" from "the fetch blew up",
  /// which [completed] alone conflates — an offline list and a finished one
  /// look identical without it.
  final String? error;

  bool get isEmpty => ads.isEmpty;
  bool get hasError => error != null;
}

/// The admin panel's list, for whichever [filter] is selected.
class SponsoredAdminState extends SponsoredStates {
  SponsoredAdminState({
    required this.ads,
    required this.filter,
    required this.completed,
    this.loadingMore = false,
    this.error,
  });

  final List<SponsoredAd> ads;

  /// Which review state this list was fetched for. Carried on the state so a
  /// page arriving after the admin has already switched tabs can be recognised
  /// as stale by the widget rather than rendered under the wrong heading.
  final SponsoredAdFilter filter;

  final bool completed;
  final bool loadingMore;
  final String? error;

  bool get isEmpty => ads.isEmpty;
  bool get hasError => error != null;
}

/// A write landed: an ad was published, decided on, paused or deleted.
///
/// Its own state rather than a return value so every listening surface can
/// react to a change made on another one — an admin approving from the panel
/// has to be able to update the strip behind it.
class SponsoredActionSuccessState extends SponsoredStates {
  SponsoredActionSuccessState({required this.operation, this.message});

  /// Which cubit method succeeded, for choosing the toast.
  final String operation;

  /// Ready-to-show Arabic, when the operation has something worth saying.
  final String? message;
}

/// A write failed.
///
/// Surfaced rather than swallowed in a bare `catch (e) {}`, so the UI can tell
/// the user their ad did not publish instead of returning them to a list that
/// silently does not contain it.
class SponsoredActionFailureState extends SponsoredStates {
  SponsoredActionFailureState({required this.operation, required this.error});

  final String operation;

  /// The API's refusal by its reason or code where there is one
  /// (`SponsoredCubit._describeError`), otherwise the exception text.
  final String error;
}
