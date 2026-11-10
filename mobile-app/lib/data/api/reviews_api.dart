// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart';
import '../models/company_model.dart';
import '../models/json_parsing.dart';
import '../models/rate__model.dart';
import '../models/service_application_model.dart';
import 'api_client.dart';
import 'contractor_reviews.dart';
import 'project_reviews.dart';
import 'secure_token_store.dart';
import 'tokens.dart';

/// `ProjectReviews` and `ContractorReviews` over the API (H6): F2 to ask whether the caller has
/// written it, B7 to ask where the caller stands with a contractor, F1 to write it — all by the
/// contractor's ACCOUNT (`ServiceApplication.contractorId`, `UserModel.apiId`) and the project's
/// address. The entitlement — a hire on this project — is the database's (0070's foreign key,
/// 0271's doors), answered by name.
class ReviewsApi implements ProjectReviews, ContractorReviews, PartyReviews, PosterReviewsReads {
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

  // ---- PartyReviews (C2): the contractor's review of the customer, by the project alone.

  String _projectReviews(AskedService project) => '/requests/${Uri.encodeComponent(project.apiId)}/reviews';

  /// F5's two answers, each read for itself, as F2's are: the caller's review, if there is one to
  /// show, and `canReview` — 0389's `can_review` (the hire ended, done or cancelled, and nothing
  /// written, a review taken down included). A project with no address asks nothing.
  @override
  Future<ReviewStanding> partyStanding(AskedService project) async {
    if (project.apiId.isEmpty) return ReviewStanding.none;
    final Map<String, dynamic> json = await _client.getJson('${_projectReviews(project)}/mine', auth: true);
    return ReviewStanding(written: json['review'] is Map, mayWrite: json['canReview'] == true);
  }

  /// F4: the stars, and the text when there is any — nobody named; the door finds the other party
  /// and tells them (0271), as the plan page's rating (`ApiPlanStore.rate`) does.
  @override
  Future<void> reviewParty(AskedService project, RateModel review) async {
    if (project.apiId.isEmpty) throw StateError('لم يعد هذا المشروع متاحًا');
    try {
      await _client.postJson(_projectReviews(project), partyReviewToApi(review), auth: true);
    } on ApiException catch (e) {
      // The page already knows this refusal by name.
      if (e.code == 'already_reviewed') throw const AlreadyReviewedException();
      rethrow;
    }
  }

  // ---- PosterReviewsReads (0391): G2's list after D2's three, by the project's address.

  /// G2's next page (fifteen, the server's own size), asked as whoever is signed in — the read D2's
  /// three came from — so a project the page would not show lists nothing: its 404 is null.
  @override
  Future<PosterReviewsPage?> posterReviewsAfter(AskedService project, String cursor) async {
    if (project.apiId.isEmpty) return null;
    try {
      final Map<String, dynamic> json = await _client.getJson(
        '/requests/${Uri.encodeComponent(project.apiId)}/poster-reviews',
        query: <String, Object?>{'cursor': cursor},
        authIfSignedIn: true,
      );
      return PosterReviewsPage.fromJson(json) ?? const PosterReviewsPage(items: <PosterReview>[]);
    } on ApiException catch (e) {
      if (e.status == 404) return null;
      rethrow;
    }
  }

  // ---- ContractorReviews (H6-2): the profile page's review, by the contractor's account.

  @override
  bool canAsk(UserModel contractor) => contractor.apiId.isNotEmpty;

  @override
  Future<HireStanding?> standingWith(UserModel contractor) async {
    if (!canAsk(contractor)) return null;
    // Their own profile (rev, H6-2 N2): nobody hires themselves, so B7 could only answer "never" —
    // a request spent on an answer known here. The account comes from the stored tokens, a local
    // read that every signed request makes anyway.
    final Tokens? me = await _client.tokens?.read();
    if (me != null && me.accountId == contractor.apiId) return null;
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

  /// F3: the contractor's answer, once, by the review's id as C3 served it. Refused by name —
  /// `not_found`, `forbidden` (`not_the_subject`), `conflict` (`already_replied`).
  @override
  Future<void> replyTo(String reviewId, String reply) async {
    await _client.postJson('/reviews/${Uri.encodeComponent(reviewId)}/reply', <String, dynamic>{'reply': reply.trim()}, auth: true);
  }

  Future<Map<String, dynamic>> _file(String account, String projectId, RateModel review) async {
    try {
      return await _client.postJson(_reviewsOf(account), reviewToApi(projectId, review), auth: true);
    } on ApiException catch (e) {
      // The page already knows this refusal by name.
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

/// A review as F4 takes it: the stars, the text when there is any, and each criterion by name when
/// there are any — no project in the body (it is the address) and no account.
Map<String, dynamic> partyReviewToApi(RateModel review) => <String, dynamic>{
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
/// A review is DUE on the newest hire B7 says may be reviewed (`canReview`: hired, the hire ended —
/// done or cancelled — and nothing written). That is the owner's answer of 9 November 2026 (item
/// 13), held by the database since 0389; it replaced decision AI (12 September), which opened the
/// review at the hire. The app adds no completion check of its own: a cancelled hire is rated too,
/// so a gate on «مكتمل» would refuse what the server allows.
///
/// With nothing due, the NEWEST hire decides what the page says, as Firestore's latest-project
/// rule did: reviewed, or nothing — a hire still under way, or a review a moderator took down, is
/// not an entitlement. Unlike Firestore's index, B7 names every hire, so an older job is still offered
/// while a newer one has been reviewed.
///
/// The standing names the project it is about by that hire's `projectSummary` (H6-2b) — what the
/// composer shows under the contractor's name; '' when B7 has none (a project since deleted).
HireStanding? standingFromApi(Map<String, dynamic> json) {
  final List<Map<String, dynamic>> mine = <Map<String, dynamic>>[
    for (final dynamic h in asList(json['hires']))
      if (h is Map && h['role'] == 'customer') Map<String, dynamic>.from(h),
  ];
  if (mine.isEmpty) return null;
  for (final Map<String, dynamic> h in mine) {
    if (h['canReview'] == true) {
      return HireStanding(project: asString(h['requestId']), projectSummary: asString(h['projectSummary']), reviewDue: true);
    }
  }
  final Map<String, dynamic> latest = mine.first;
  return HireStanding(
    project: asString(latest['requestId']),
    projectSummary: asString(latest['projectSummary']),
    reviewed: latest['reviewId'] != null,
  );
}
