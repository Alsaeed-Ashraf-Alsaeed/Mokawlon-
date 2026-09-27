// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/company_model.dart';
import '../models/json_parsing.dart';
import '../models/rate__model.dart';
import '../models/service_application_model.dart';
import '../web_services/users_firestore/reviews_firestore.dart' show AlreadyReviewedException;
import 'api_client.dart';
import 'contractor_reviews.dart';
import 'project_reviews.dart';
import 'secure_token_store.dart';

/// `ProjectReviews` and `ContractorReviews` over the API (H6): F2 to ask whether the caller has
/// written it, B7 to ask where the caller stands with a contractor, F1 to write it — all by the
/// contractor's ACCOUNT (`ServiceApplication.contractorId`, `UserModel.apiId`) and the project's
/// address. The entitlement — a hire on this project — is the database's (0070's foreign key,
/// 0271's doors), answered by name.
class ReviewsApi implements ProjectReviews, ContractorReviews {
  ReviewsApi(this._client);

  factory ReviewsApi.fromEnvironment() => ReviewsApi(ApiClient.fromEnvironment(tokens: SecureTokenStore()));

  final ApiClient _client;

  String _reviewsOf(String account) => '/contractors/${Uri.encodeComponent(account)}/reviews';
  String _reviews(ServiceApplication quote) => _reviewsOf(quote.contractorId);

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
    await _file(quote.contractorId, project.apiId, review);
  }

  // ---- ContractorReviews (H6-2): the profile page's review, by the contractor's account.

  @override
  bool canAsk(UserModel contractor) => contractor.apiId.isNotEmpty;

  @override
  Future<HireStanding?> standingWith(UserModel contractor) async {
    if (!canAsk(contractor)) return null;
    final Map<String, dynamic> json =
        await _client.getJson('/me/hires/${Uri.encodeComponent(contractor.apiId)}', auth: true);
    return standingFromApi(json);
  }

  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) async {
    if (!canAsk(contractor) || standing.project.isEmpty) throw StateError('لم يعد هذا المشروع متاحًا');
    final Map<String, dynamic> out = await _file(contractor.apiId, standing.project, review);
    // The row as C3 will serve it back (`rateJsonFromApi`): no phone either way, no picture, and
    // the «موثّق» marker — so the review does not change shape when the list is next read.
    return RateModel(
      id: asString(out['id']),
      rateAdderPhone: '',
      date: review.date,
      rate: review.rate,
      raterName: review.raterName,
      body: review.body.trim(),
      criteria: review.criteria,
      projectDate: 'verified',
    );
  }

  Future<Map<String, dynamic>> _file(String account, String projectId, RateModel review) async {
    try {
      return await _client.postJson(_reviewsOf(account), reviewToApi(projectId, review), auth: true);
    } on ApiException catch (e) {
      // The page already knows this refusal by name, from Firestore's own.
      if (e.code == 'already_reviewed') throw const AlreadyReviewedException();
      rethrow;
    }
  }
}

/// A review as F1 takes it: the project's address, the stars, the text when there is any, and
/// each criterion by the name the API enumerates — the app's `ReviewCriterion` names, one for one.
Map<String, dynamic> reviewToApi(String projectId, RateModel review) => <String, dynamic>{
      'projectId': projectId,
      'rate': review.rate,
      if (review.body.trim().isNotEmpty) 'body': review.body.trim(),
      if (review.criteria.isNotEmpty)
        'criteria': <String, dynamic>{
          for (final MapEntry<ReviewCriterion, double> e in review.criteria.entries) e.key.name: e.value,
        },
    };

/// B7's answer as the profile page reads it, or `null` when the caller never hired this
/// contractor. Only the hires where the caller was the CUSTOMER count — B7 is two-sided, and this
/// page reviews a contractor.
///
/// A review is DUE on the newest hire whose work is done (`completedAt`) and that B7 says may be
/// reviewed (`canReview`: not cancelled, nothing written). `canReview` alone is not enough: the
/// database lets a hire be reviewed before the work ends (0070's `can_review` asks no completion),
/// and the app, on both backends, offers the review only once the project is مكتمل.
///
/// With nothing due, the NEWEST hire decides what the page says, as Firestore's latest-project
/// rule does: reviewed, or still under way (neither completed nor cancelled), or nothing — a
/// cancelled hire is not an entitlement. Unlike Firestore's index, B7 names every hire, so an
/// older finished job is still offered while a newer one is being built.
HireStanding? standingFromApi(Map<String, dynamic> json) {
  final List<Map<String, dynamic>> mine = <Map<String, dynamic>>[
    for (final dynamic h in asList(json['hires']))
      if (h is Map && h['role'] == 'customer') Map<String, dynamic>.from(h),
  ];
  if (mine.isEmpty) return null;
  for (final Map<String, dynamic> h in mine) {
    if (h['canReview'] == true && h['completedAt'] != null) {
      return HireStanding(project: asString(h['requestId']), reviewDue: true);
    }
  }
  final Map<String, dynamic> latest = mine.first;
  final bool reviewed = latest['reviewId'] != null;
  return HireStanding(
    project: asString(latest['requestId']),
    reviewed: reviewed,
    awaitingCompletion: !reviewed && latest['completedAt'] == null && latest['cancelledAt'] == null,
  );
}
