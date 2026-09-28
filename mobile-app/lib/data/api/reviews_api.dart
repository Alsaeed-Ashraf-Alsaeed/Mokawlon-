// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/rate__model.dart';
import '../models/service_application_model.dart';
import '../web_services/users_firestore/reviews_firestore.dart' show AlreadyReviewedException;
import 'api_client.dart';
import 'project_reviews.dart';
import 'secure_token_store.dart';

/// `ProjectReviews` over the API (H6): F2 to ask whether the caller has written it, F1 to write
/// it — both by the contractor's account (`ServiceApplication.contractorId`) and the project's
/// address. The entitlement — a hire on this project — is the database's (0070's foreign key,
/// 0271's doors), answered by name.
class ReviewsApi implements ProjectReviews {
  ReviewsApi(this._client);

  factory ReviewsApi.fromEnvironment() => ReviewsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  String _reviews(ServiceApplication quote) => '/contractors/${Uri.encodeComponent(quote.contractorId)}/reviews';

  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;

  /// F2's two answers, each read for itself: the caller's review, if there is one to show, and
  /// `canReview` — 0070's `can_review`, which since 0313 counts a review a moderator took down, as
  /// F1's door does. After a takedown the first is absent and the second false.
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async {
    if (project.apiId.isEmpty || !canAddress(quote)) return ReviewStanding.none;
    final Map<String, dynamic> json =
        await _client.getJson('${_reviews(quote)}/mine', query: <String, Object?>{'projectId': project.apiId}, auth: true);
    return ReviewStanding(written: json['review'] is Map, mayWrite: json['canReview'] == true);
  }

  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {
    // Only a project and a contractor the API answered have an address to review by.
    if (project.apiId.isEmpty || !canAddress(quote)) throw StateError('لم يعد هذا المشروع متاحًا');
    try {
      await _client.postJson(_reviews(quote), reviewToApi(project, review), auth: true);
    } on ApiException catch (e) {
      // The page already knows this refusal by name, from Firestore's own.
      if (e.code == 'already_reviewed') throw const AlreadyReviewedException();
      rethrow;
    }
  }
}

/// A review as F1 takes it: the project's address, the stars, the text when there is any, and
/// each criterion by the name the API enumerates — the app's `ReviewCriterion` names, one for one.
Map<String, dynamic> reviewToApi(AskedService project, RateModel review) => <String, dynamic>{
      'projectId': project.apiId,
      'rate': review.rate,
      if (review.body.trim().isNotEmpty) 'body': review.body.trim(),
      if (review.criteria.isNotEmpty)
        'criteria': <String, dynamic>{
          for (final MapEntry<ReviewCriterion, double> e in review.criteria.entries) e.key.name: e.value,
        },
    };
