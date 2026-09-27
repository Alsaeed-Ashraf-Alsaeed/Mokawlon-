// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/rate__model.dart';
import '../models/service_application_model.dart';

/// A customer's review of the contractor they hired, for ONE project, whichever store keeps it
/// (H6): whether it is written, and writing it — from the project's own page, after the hire is
/// done. `ReviewsFirestore` keys it by the contractor's phone and the project's date; `ReviewsApi`
/// by the contractor's ACCOUNT and the project's address (F1, F2); a build chooses by
/// `ApiConfig.enabled`, once, in the cubit.
///
/// WHERE THE TWO DIFFER, ON PURPOSE: a quote from the API carries no phone, so Firestore's store
/// cannot address its contractor; the API's cannot address a quote without the contractor's
/// account. [canAddress] says which quotes this store can review, and the page offers the review
/// only for those. The entitlement itself — hired for this project, not reviewed yet — is the
/// store's to decide, never the page's.
abstract class ProjectReviews {
  /// Whether [quote] carries the address this store keys a review by.
  bool canAddress(ServiceApplication quote);

  /// Whether the caller has already reviewed [quote]'s contractor for [project].
  Future<bool> alreadyReviewed(AskedService project, ServiceApplication quote);

  /// Writes [review] of [quote]'s contractor for [project]. Throws `AlreadyReviewedException` when
  /// the store says it is written already; any other refusal is the store's to raise.
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review);
}
