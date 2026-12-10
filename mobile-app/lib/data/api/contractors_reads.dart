// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/company_model.dart';
import '../models/rate__model.dart';
import 'page.dart';

/// The contractors DIRECTORY as the cubit consumes it — one paginator with a
/// cursor registry keyed by the filter shape. `ContractorsApi` implements it
/// against C1; a seam, so a test hands the cubit a store of its own. The
/// directory feed (54b), the profile and its reviews (54c) are behind this
/// seam; the ideas gallery has its own (`ideas_reads.dart`).
///
/// WHAT THE API ANSWERS, ON PURPOSE:
///   1. a card carries NO phone (the directory withholds it by design — bulk
///      harvest) and no `jobsDone` list. The blocked-users skip is keyed by
///      phone and stays inert on these rows by design: the block list is the
///      server's, by account (P-22a), and the directory leaves a blocked
///      person out on the server (the site lane's batch, not yet landed). The
///      save button keys a row by its account (`SavedContractors.idOf`), and
///      the report menu by account too (O1 and M2 by `UserModel.apiId`,
///      P-22b). Stated, not papered.
///   2. `service` is an Arabic label; `ContractorsApi` turns it into a trade
///      id through the catalogue — an unknown label matches NOTHING, as an
///      unknown place does, never the whole directory.
///   3. the rating order applies `service` and `location` too.
///   4. a profile's ADDRESS (54c): the uuid or the slug; a phone only as a
///      migrated account's legacy address (a 301 the client follows), which an
///      account made on the API does not have — so a phone is a 404 there. The
///      caller hands whichever the model carries: `apiId` first (a profile the
///      API served carries a phone beside its id), else `phone`, else `slug`
///      (`EachWorkerPage`); a gallery photograph from C7 carries the slug and
///      no phone (`IdeaPhoto.contractorAddress`). An account that is not there
///      answers `null`.
///   5. a review carries NO rater phone and no project date (by design: the
///      rater is a name only); the review's report menu and the
///      reply-notification target, both keyed by the rater's phone, are inert
///      on these rows; «موثّق» comes from `!legacy`, as a sentinel project date
///      that is never fed back to a write. Per-criterion averages are not
///      served (C2 has none): the summary averages the page in hand.
///   6. reviews page by cursor, and so does the portfolio past C2's first twelve (C4).
abstract class ContractorsReads {
  /// Rows fetched per page of a list of people or projects.
  static const int pageSize = 15;

  /// The most rows one page of the directory holds: C1's `MAX_LIMIT` (`backend/core/src/contractors.ts`).
  static const int maxPageSize = 50;

  /// A page of the directory. [limit] is the rows to ask for, [pageSize] when not given and never more than
  /// [maxPageSize]: a read again asks for as many rows as the list it replaces (`UsersCubit.readWorkersAgain`).
  /// [minRating] is «الأفضل تقييمًا»'s rating floor (`RatedFilter`): C1's `minRating`. C1's `verified` is never sent (legal
  /// issue 17: the platform's «موثّق» is shown nowhere, a filter included).
  Future<QueryPage> paginateAllWorkers({
    bool? reset,
    String? service,
    String? location,
    bool? byRating,
    int? limit,
    double? minRating,
  });

  /// One contractor by address, or null when there is no such account (or it
  /// is not a contractor the public may see).
  Future<UserModel?> fetchProfile(String address);

  /// A page of a contractor's reviews, newest first.
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter});

  /// A page of a contractor's past works, newest first (C4): «عرض كل الأعمال» past the profile's
  /// first twelve.
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter});
}

/// One page of past works, each in the shape `ProjectModel.fromJson` reads (the profile's
/// `projects` rows), with where the list continues.
class PortfolioPage {
  const PortfolioPage({required this.projects, required this.cursor, required this.exhausted});

  static const PortfolioPage end = PortfolioPage(projects: <Map<String, dynamic>>[], cursor: null, exhausted: true);

  final List<Map<String, dynamic>> projects;
  final PageCursor? cursor;
  final bool exhausted;
}

class ReviewsPage {
  const ReviewsPage({required this.reviews, required this.cursor, required this.exhausted});

  static const ReviewsPage end = ReviewsPage(reviews: <RateModel>[], cursor: null, exhausted: true);

  final List<RateModel> reviews;
  final PageCursor? cursor;
  final bool exhausted;
}
