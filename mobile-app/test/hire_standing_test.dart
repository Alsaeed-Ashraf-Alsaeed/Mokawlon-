// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where a customer stands with a contractor, from the contractor's profile (H6-2), as each store
// answers it. A review is due FROM THE HIRE, finished or not — the owner's decision AI, which the
// database has held since 0070 (rev, H6-2 F1). The API asks B7 once by the contractor's ACCOUNT and
// reads every hire it names: due on the newest one B7 says may be reviewed, and with nothing due
// the newest hire decides. Firestore reads the hire index by phone and the review — and no longer
// the project, which had only decided "still under way". Both write the review through their own
// address and hand back the row as they will serve it.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/reviews_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/hire_record.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/web_services/users_firestore/contractor_reviews_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/reviews_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc61';
const String _r1 = '01a0c1d2-0000-7000-8000-00000000ee61', _r2 = '01a0c1d2-0000-7000-8000-00000000ee62';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';

class _Server {
  _Server({this.answer});
  final http.Response Function(http.Request req)? answer;
  final List<http.Request> requests = <http.Request>[];
  ReviewsApi api() => ReviewsApi(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: MemoryTokenStore(Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2027),
            refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
        client: MockClient((http.Request req) async {
          requests.add(req);
          return answer?.call(req) ?? http.Response(jsonEncode(<String, dynamic>{'hired': false, 'hires': <dynamic>[]}), 200, headers: _json);
        }),
      ));
}

/// One B7 row. Newest first is the caller's order, as B7's.
Map<String, dynamic> _hire(String requestId, {String role = 'customer', bool completed = false, bool cancelled = false, bool canReview = true, String? reviewId}) =>
    <String, dynamic>{
      'engagementId': 'e-$requestId', 'requestId': requestId, 'hiredAt': '2026-09-01T10:00:00.000Z',
      'completedAt': completed ? '2026-09-20T10:00:00.000Z' : null, 'cancelledAt': cancelled ? '2026-09-05T10:00:00.000Z' : null,
      'role': role, 'canReview': canReview, 'reviewId': reviewId, 'projectSummary': 'مشروع $requestId',
    };

HireStanding? _read(List<Map<String, dynamic>> hires) =>
    standingFromApi(<String, dynamic>{'hired': hires.isNotEmpty, 'hires': hires});

/// The three facts the page reads, in one line: the project, and due / reviewed.
String _facts(HireStanding? s) => s == null ? 'none' : '${s.project} due=${s.reviewDue} reviewed=${s.reviewed}';

UserModel _apiContractor({String apiId = _c1, String phone = ''}) =>
    UserModel.fromJson(<String, dynamic>{'apiId': apiId, 'phone': phone, 'name': 'مقاول'});

RateModel _review({String projectDate = ''}) => RateModel(
      rateAdderPhone: _customer, date: '2026-09-27 10:00:00.000', rate: 4, raterName: 'عميل',
      raterImageUrl: 'https://x/me.webp', body: '  أنجز العمل في وقته  ', projectDate: projectDate,
      criteria: <ReviewCriterion, double>{ReviewCriterion.cleanliness: 5},
    );

class _Users implements UsersFirestore {
  _Users({this.hire, this.project, this.projectThrows = false});
  final HireRecord? hire;
  final AskedService? project;
  final bool projectThrows;
  final List<String> reads = <String>[];
  @override
  Future<HireRecord?> fetchHire({required String customerPhone, required String contractorPhone}) async {
    reads.add('hire $customerPhone>$contractorPhone');
    return hire;
  }

  @override
  Future<AskedService?> fetchAskedService({required String customerPhone, required String serviceDate}) async {
    reads.add('project $customerPhone/$serviceDate');
    if (projectThrows) throw StateError('offline');
    return project;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reviews implements ReviewsFirestore {
  _Reviews({this.written = false});
  final bool written;
  final List<String> reads = <String>[];
  final List<String> created = <String>[];
  @override
  Future<bool> hasReviewed({required String subjectPhone, required String projectDate}) async {
    reads.add('reviewed $subjectPhone|$projectDate');
    return written;
  }

  @override
  Future<RateModel> createReview({required String subjectPhone, required RateModel review}) async {
    created.add('$subjectPhone|${review.projectDate}');
    return review;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A store whose standing read fails, as a refused or offline read does.
class _Failing implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => true;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => throw StateError('offline');
  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) async => review;
  @override
  Future<void> replyTo(String reviewId, String reply) async {}
  @override
  bool get replyTellsReviewer => false;
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const String _date = '2026-09-01 10:00:00.000';
AskedService _project(String status) =>
    AskedService.fromJson(<String, dynamic>{'customerPhone': _customer, 'date': _date, 'status': status});

void main() {
  group('B7, as the profile page reads it', () {
    test('SIGNED, by the contractor\'s ACCOUNT: one request, and a contractor with no account asks nothing', () async {
      final _Server s = _Server(answer: (_) =>
          http.Response(jsonEncode(<String, dynamic>{'hired': true, 'hires': <dynamic>[_hire(_r1, completed: true)]}), 200, headers: _json));
      expect(_facts(await s.api().standingWith(_apiContractor())), '$_r1 due=true reviewed=false');
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['GET', '/api/v1/me/hires/$_c1', 'Bearer acc']);

      final _Server none = _Server();
      expect(await none.api().standingWith(_apiContractor(apiId: '', phone: _contractor)), isNull);
      expect(none.requests, isEmpty);
    });

    test('THEIR OWN PROFILE (rev, H6-2 N2): the signed-in account IS the contractor — no standing, and nothing asked', () async {
      final _Server s = _Server(answer: (_) =>
          http.Response(jsonEncode(<String, dynamic>{'hired': true, 'hires': <dynamic>[_hire(_r1, completed: true)]}), 200, headers: _json));
      expect(await s.api().standingWith(_apiContractor(apiId: 'a')), isNull, reason: "'a' is the account the tokens name");
      expect(s.requests, isEmpty);
      expect(_facts(await s.api().standingWith(_apiContractor())), '$_r1 due=true reviewed=false', reason: 'CONTROL: anyone else is asked');
      expect(s.requests, hasLength(1));
    });

    test('NEVER HIRED — or hired only the other way round (B7 is two-sided; this page reviews a contractor): no standing', () {
      expect(_read(<Map<String, dynamic>>[]), isNull);
      expect(_read(<Map<String, dynamic>>[_hire(_r1, role: 'contractor', completed: true)]), isNull);
    });

    test('DUE on a finished hire B7 says may be reviewed, filed against ITS project', () {
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r1, completed: true)])), '$_r1 due=true reviewed=false');
    });

    test('FROM THE HIRE (the owner\'s decision AI; rev, H6-2 F1): B7\'s `canReview` on work still under way is DUE — the page offers the review, and never waits for a completion the contractor could withhold', () {
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r1, canReview: true)])), '$_r1 due=true reviewed=false');
    });

    test('THE NEWEST HIRE THAT MAY BE REVIEWED is the one offered — an older job is still offered once the newer one is reviewed; B7 names every hire, where Firestore\'s index kept the latest', () {
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r2), _hire(_r1, completed: true)])), '$_r2 due=true reviewed=false',
          reason: 'the newer hire, under way, is due now');
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r2, canReview: false, reviewId: 'v-2'), _hire(_r1, completed: true)])), '$_r1 due=true reviewed=false');
    });

    test('A REVIEW A MODERATOR TOOK DOWN (0313, H6-1 note J): B7 names no review and says none may be written — so nothing is due or written, and the page neither offers a review nor thanks for one', () {
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r1, completed: true, canReview: false)])), '$_r1 due=false reviewed=false');
    });

    test('THE PROJECT IS NAMED from B7 (H6-2b): the due hire\'s summary when one is due, the NEWEST hire\'s otherwise, and nothing when B7 sends none', () {
      expect(_read(<Map<String, dynamic>>[_hire(_r2, canReview: false, reviewId: 'v-2'), _hire(_r1, completed: true)])!.projectSummary, 'مشروع $_r1',
          reason: 'the older job is the one due, so it is the one named — not the newest');
      expect(_read(<Map<String, dynamic>>[_hire(_r2, cancelled: true, canReview: false), _hire(_r1, completed: true, canReview: false, reviewId: 'v-1')])!.projectSummary,
          'مشروع $_r2', reason: 'nothing due: the newest hire decides, and names its own project');
      expect(_read(<Map<String, dynamic>>[_hire(_r1, completed: true)..remove('projectSummary')])!.projectSummary, '');
    });

    test('WITH NOTHING DUE the newest hire decides: reviewed; a cancelled hire is not an entitlement — nothing due or written', () {
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r1, completed: true, canReview: false, reviewId: 'v-1')])),
          '$_r1 due=false reviewed=true');
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r1, cancelled: true, canReview: false)])), '$_r1 due=false reviewed=false');
      expect(_facts(_read(<Map<String, dynamic>>[_hire(_r2, cancelled: true, canReview: false), _hire(_r1, completed: true, canReview: false, reviewId: 'v-1')])),
          '$_r2 due=false reviewed=false', reason: 'the newest decides, not the first reviewed one');
    });
  });

  group('F1, from the profile', () {
    const HireStanding due = HireStanding(project: _r1, reviewDue: true);

    test('by the contractor\'s ACCOUNT and the standing\'s project; the row handed back is C3\'s — its id, no phone, no picture, «موثّق»', () async {
      final _Server s = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'id': 'v-9'}), 200, headers: _json));
      final RateModel stored = await s.api().reviewContractor(_apiContractor(), due, _review(projectDate: _r1));
      final http.Request req = s.requests.single;
      expect(<Object?>[req.method, req.url.path, req.headers['authorization']], <Object?>['POST', '/api/v1/contractors/$_c1/reviews', 'Bearer acc']);
      expect(jsonDecode(req.body), <String, dynamic>{
        'projectId': _r1, 'rate': 4.0, 'body': 'أنجز العمل في وقته', 'criteria': <String, dynamic>{'cleanliness': 5.0},
      });
      expect(<Object?>[stored.id, stored.rateAdderPhone, stored.raterImageUrl, stored.isVerified, stored.body, stored.rate, stored.raterName],
          <Object?>['v-9', '', '', true, 'أنجز العمل في وقته', 4.0, 'عميل']);
    });

    test('"already reviewed" is the exception the page knows; "not hired" is left as the server named it; no address sends nothing', () async {
      final _Server again = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'already_reviewed'}}), 409, headers: _json));
      await expectLater(again.api().reviewContractor(_apiContractor(), due, _review()), throwsA(isA<AlreadyReviewedException>()));
      final _Server stranger = _Server(answer: (_) => http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_hired'}}), 403, headers: _json));
      await expectLater(stranger.api().reviewContractor(_apiContractor(), due, _review()),
          throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_hired')));
      final _Server nowhere = _Server();
      await expectLater(nowhere.api().reviewContractor(_apiContractor(apiId: ''), due, _review()), throwsA(isA<StateError>()));
      await expectLater(nowhere.api().reviewContractor(_apiContractor(), const HireStanding(project: ''), _review()), throwsA(isA<StateError>()));
      expect(nowhere.requests, isEmpty);
    });
  });

  group('Firestore\'s standing — the page\'s two reads, in their order', () {
    FirestoreContractorReviews store(_Users users, _Reviews reviews) =>
        FirestoreContractorReviews(users: users, reviews: reviews, customerPhone: () => _customer);
    final UserModel phoned = UserModel.fromJson(<String, dynamic>{'phone': _contractor, 'name': 'مقاول'});
    const HireRecord hire = HireRecord(contractorPhone: _contractor, serviceDate: _date, projectSummary: 'ترميم مطبخ');

    test('WHICH CONTRACTORS EACH STORE CAN ASK ABOUT: Firestore by phone, the API by account', () {
      final ContractorReviews fs = store(_Users(), _Reviews());
      final ContractorReviews api = _Server().api();
      expect(<bool>[fs.canAsk(phoned), fs.canAsk(_apiContractor())], <bool>[true, false]);
      expect(<bool>[api.canAsk(phoned), api.canAsk(_apiContractor())], <bool>[false, true]);
    });

    test('NOTHING is read for their own profile or a contractor with no phone; no hire, or a hire naming no project, is no standing', () async {
      final _Users users = _Users(hire: hire);
      expect(await FirestoreContractorReviews(users: users, reviews: _Reviews(), customerPhone: () => _contractor).standingWith(phoned), isNull);
      expect(await store(users, _Reviews()).standingWith(_apiContractor()), isNull);
      expect(users.reads, isEmpty);
      expect(await store(_Users(), _Reviews()).standingWith(phoned), isNull);
      expect(await store(_Users(hire: const HireRecord(contractorPhone: _contractor, serviceDate: '')), _Reviews()).standingWith(phoned), isNull);
    });

    test('REVIEWED: said, and the project is not read — the answer would change nothing on screen', () async {
      final _Users users = _Users(hire: hire, project: _project('completed'));
      final _Reviews reviews = _Reviews(written: true);
      expect(_facts(await store(users, reviews).standingWith(phoned)), '$_date due=false reviewed=true');
      expect(<List<String>>[users.reads, reviews.reads], <List<String>>[
        <String>['hire $_customer>$_contractor'], <String>['reviewed $_contractor|$_date'],
      ]);
    });

    test('DUE FROM THE HIRE, whatever the project\'s state — and the project is not read at all: one billed read fewer (rev, H6-2 F1)', () async {
      for (final _Users users in <_Users>[_Users(hire: hire, project: _project('inProgress')), _Users(hire: hire, project: _project('completed')),
                                         _Users(hire: hire), _Users(hire: hire, projectThrows: true)]) {
        expect(_facts(await store(users, _Reviews()).standingWith(phoned)), '$_date due=true reviewed=false');
        expect(users.reads, <String>['hire $_customer>$_contractor'], reason: 'the project was read, and nothing turns on it any more');
      }
      expect((await store(_Users(hire: hire), _Reviews()).standingWith(phoned))!.projectSummary, 'ترميم مطبخ');
    });

    test('THE REVIEW is filed by the contractor\'s phone, under the project date the composer stamped, and handed back as written', () async {
      final _Reviews reviews = _Reviews();
      final RateModel review = _review(projectDate: _date);
      final RateModel stored = await store(_Users(), reviews).reviewContractor(phoned, const HireStanding(project: _date, reviewDue: true), review);
      expect(reviews.created, <String>['$_contractor|$_date']);
      expect(identical(stored, review), isTrue);
    });
  });

  test('A STORE THAT FAILS is no standing, never an error on the page: the cubit answers null — the hire read and the review read are thrown by the store for exactly this', () async {
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell())..contractorReviews = _Failing();
    expect(await cubit.loadHireStanding(_apiContractor()), isNull);
    expect(cubit.canAskHire(_apiContractor()), isTrue, reason: 'CONTROL: the injected store is the one asked');
  });

  test('THE STANDING once written: reviewed, nothing due, the same project', () {
    const HireStanding due = HireStanding(project: _r1, projectSummary: 'ترميم', reviewDue: true);
    expect(<Object>[_facts(due.reviewedNow), due.reviewedNow.projectSummary], <Object>['$_r1 due=false reviewed=true', 'ترميم']);
  });
}
