// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/company_model.dart';
import '../models/rate__model.dart';
import 'page.dart';

/// The contractors DIRECTORY as the cubit consumes it — one paginator with a
/// cursor registry keyed by the filter shape, exactly `UsersFirestore`'s —
/// whichever store answers. `UsersFirestore` implements it today;
/// `ContractorsApi` against C1; a build chooses by `ApiConfig.enabled`.
/// The directory feed (54b), the profile and its reviews (54c) are behind
/// this seam; the ideas gallery has its own (`ideas_reads.dart`), and every
/// write stays on `UsersFirestore` until the write flip.
///
/// WHERE THE TWO IMPLEMENTATIONS DIFFER, ON PURPOSE (the list a fourth joins):
///   1. a card from the API carries NO phone (the directory withholds it by
///      design — bulk harvest) and no `jobsDone` list. The blocked-users skip
///      is keyed by phone and stays inert on API rows by design: there the
///      block list is the server's, by account (P-22a), and the directory
///      leaves a blocked person out on the server (the site lane's batch, not
///      yet landed). The save button keys an API row by its account
///      (`SavedContractors.idOf`); the report sheet is keyed by phone, inert on
///      API rows until it files through the API. Stated, not papered.
///   2. `service` is an Arabic label on both; the API twin turns it into a
///      trade id through the catalogue — an unknown label matches NOTHING,
///      as an unknown place does, never the whole directory.
///   3. the rating order: Firestore ignores `service`/`location` under it
///      (no composite index); the API applies them. The API is the intended
///      behaviour; the Firestore one is the index's limit.
///   4. a profile's ADDRESS (54c): Firestore is keyed by the phone, the API
///      by the uuid or the slug; a phone only as a migrated account's legacy
///      address (a 301 the client follows), which an account made on the API
///      does not have — so a phone is a 404 there. The caller hands whichever
///      the model carries: `apiId` first (a profile the API served carries a
///      phone beside its id), else `phone`, else `slug` (`EachWorkerPage`);
///      a gallery photograph from C7
///      carries the slug and no phone (`IdeaPhoto.contractorAddress`). Both
///      answer `null` for an account that is not there (Firestore's
///      StateError is caught into that).
///   5. a review from the API carries NO rater phone and no project date
///      (by design: the rater is a name only); the review's report menu and
///      the reply-notification target, both keyed by the rater's phone, are
///      inert on API rows; «موثّق» comes from `!legacy`, as a sentinel
///      project date that is never fed back to a write. Per-criterion
///      averages are not served (C2 has none): the summary averages the page
///      in hand, which is what it already did when the served map was empty.
///   6. reviews are one page of 15 with no cursor on Firestore; the API pages
///      by cursor. The Firestore twin answers `cursor: null, exhausted: true`.
abstract class ContractorsReads {
  Future<QueryPage> paginateAllWorkers({
    bool? reset,
    String? service,
    String? location,
    bool? byRating,
  });

  /// One contractor by address, or null when there is no such account (or it
  /// is not a contractor the public may see).
  Future<UserModel?> fetchProfile(String address);

  /// A page of a contractor's reviews, newest first.
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter});
}

class ReviewsPage {
  const ReviewsPage({required this.reviews, required this.cursor, required this.exhausted});

  static const ReviewsPage end = ReviewsPage(reviews: <RateModel>[], cursor: null, exhausted: true);

  final List<RateModel> reviews;
  final PageCursor? cursor;
  final bool exhausted;
}
