// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/rate__model.dart';
import '../models/service_application_model.dart';

/// A customer's review of the contractor they hired, for ONE project (H6): whether it is written,
/// and writing it — from the project's own page, once the hire has ended, done or cancelled (the
/// owner, 9 Nov, item 13; 0389). `ReviewsApi` implements it against the API, by the contractor's
/// ACCOUNT and the project's address (F1, F2); a seam, so a test hands the cubit a store of its
/// own.
///
/// The API cannot address a quote without the contractor's account. [canAddress] says which
/// quotes this store can review, and the page offers the review only for those. The entitlement
/// itself — hired for this project, not reviewed yet — is the store's to decide, never the page's.
abstract class ProjectReviews {
  /// Whether [quote] carries the address this store keys a review by.
  bool canAddress(ServiceApplication quote);

  /// Where the caller stands on reviewing [quote]'s contractor for [project]: whether their review
  /// is written (and shown), and whether one may be written now.
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote);

  /// Writes [review] of [quote]'s contractor for [project]. Throws `AlreadyReviewedException` when
  /// the store says it is written already; any other refusal is the store's to raise.
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review);
}

/// The contractor's review of the CUSTOMER who hired them, for ONE project (C2): offered on the
/// project's own page once the hire has ended, done or cancelled (owner, 9 Nov, item 13; 0389).
/// `ReviewsApi` implements it by the project's address alone — F5 to ask where the caller stands,
/// F4 to write it. Neither names an account, in or out: the server finds the other party from the
/// caller's own row on that project's hire. A seam, so a test hands the cubit a store of its own.
abstract class PartyReviews {
  /// Where the caller stands on reviewing the other party of [project]'s hire: whether their review
  /// is written (and shown), and whether one may be written now. Throws the store's refusal — on
  /// the API, `not_found` for a project the caller was never hired on.
  Future<ReviewStanding> partyStanding(AskedService project);

  /// Writes [review] of the other party of [project]'s hire. Throws `AlreadyReviewedException` when
  /// the store says it is written already; any other refusal is the store's to raise.
  Future<void> reviewParty(AskedService project, RateModel review);
}

/// The rest of a project customer's ratings as a customer (G2's list, 0391; the owner, 9 Nov,
/// items 15 and 17), behind the three D2 sends: the project page's «عرض المزيد». `ReviewsApi`
/// implements it, read as whoever is signed in, as D2 is. A seam, so a test hands the cubit its own.
abstract class PosterReviewsReads {
  /// The page of [project]'s customer's ratings after [cursor] — null when the project is no
  /// longer one the caller may open. Throws the store's refusal: on the API, `bad_cursor` for a
  /// cursor it did not mint.
  Future<PosterReviewsPage?> posterReviewsAfter(AskedService project, String cursor);
}

/// Two facts about one customer's review of one hire, each the store's own (rev, H6-1): whether
/// their review is WRITTEN — there to thank them for — and whether one MAY be written now. They are
/// not each other's negation: after a moderator took a review down, it is not shown and another may
/// not be written (0313 — a review taken down is still the job's one review), and the page then
/// says neither "thank you" nor "rate them".
class ReviewStanding {
  const ReviewStanding({required this.written, required this.mayWrite});

  /// For a store that kept ONE review document per project and rater (Firestore's): written meant
  /// shown, and none written meant one may be — a moderator's delete removed the document there,
  /// so the same review could be written again.
  factory ReviewStanding.oneDocument({required bool written}) => ReviewStanding(written: written, mayWrite: !written);

  final bool written;
  final bool mayWrite;

  /// Nothing to show and nothing to offer — a quote the store cannot address, or a store that
  /// could not be asked.
  static const ReviewStanding none = ReviewStanding(written: false, mayWrite: false);
}

/// Raised when the API refuses a review because one already exists for that
/// project (`already_reviewed`).
///
/// That is a different thing to say to a customer from "you are not allowed to
/// review this person at all", so it is raised by name and only for that code.
class AlreadyReviewedException implements Exception {
  const AlreadyReviewedException();
  @override
  String toString() => 'AlreadyReviewedException';
}
