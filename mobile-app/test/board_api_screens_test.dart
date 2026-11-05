// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The projects board's screens on a row the API answered (H5-0b-2c): no customer, and the description
// as everyone reads it (0316, the owner's answer of 29 September 2026). The card names the job, shows
// the description and counts the photos it cannot show; the page reads the whole project once, takes
// D2's description, shows no person and reads none, and offers the report menu by the request's id
// (REPORT-BY-CONTENT: O1b and M2b; the server finds whom), never on the viewer's own request.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';

const String _id = '01a0c1d2-0000-7000-8000-00000000dd01';
const String _brief = 'ترميم مطبخ كامل مع تغيير البلاط';
// The lines 0305 made the app say where the description was withheld. Written out, so a test can
// say they are gone rather than trusting a widget that no longer exists to have taken them along.
const String _guestLine = 'سجّل دخولك كمقاول لقراءة وصف المشروع';
const String _customerLine = 'وصف المشروع يظهر للمقاولين فقط';

/// A row as `RequestsApi` builds one from D1: no customer, the API's address, the description.
AskedService _row({String details = _brief, List<String> services = const <String>['سباكة', 'كهرباء'], String poster = ''}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'posterFirstName': poster,
      'serviceDetails': details,
      'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': services, 'photoCount': 3, 'budgetMin': 5000, 'budgetMax': 15000,
    });

/// The cubit, with the one read the page makes and the one write it would make stubbed.
class _Cubit extends UsersCubit {
  _Cubit({this.whole});
  final AskedService? whole;
  final List<String> loaded = <String>[];
  int viewsRegistered = 0;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    loaded.add(apiId);
    return whole;
  }

  @override
  Future<void> registerAskedServiceView(AskedService askedService) async => viewsRegistered++;

  /// Every poster the page asked for — an API row has none to read.
  final List<String> posterReads = <String>[];
  @override
  Future<UserModel?> loadProfile(String address) async {
    posterReads.add(address);
    throw StateError('no poster in this test');
  }
}

/// A contractor signed in on an API build: their own quote asked of a seam that has none yet, and
/// `phone` named here, since it reads Firebase Auth's session in the app (declared in
/// backend/etl/fixtures/known-numbers.txt).
class _Quotes implements ContractorQuotes {
  final List<String> asked = <String>[];
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    asked.add(project.apiId);
    return null;
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
      QueryPage.end;

  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _ContractorCubit extends _Cubit {
  _ContractorCubit(this.quotes) : super(whole: _row()) {
    contractorQuotes = quotes;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: '+966552160052', stars: '0', wasCustomer: false, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final _Quotes quotes;
  @override
  String get phone => '+966552160052';
}

/// A customer signed in on the API (account [_viewer], declared number): the board's row names nobody, so the page
/// asks their own door (D10) whether the request is theirs, answered [status] (0 is no network), each ask recorded.
const String _viewer = '01a0c1d2-0000-7000-8000-00000000cc53';
const String _viewerPhone = '+966552160053';

class _Viewer extends _Cubit {
  _Viewer(int status) : super(whole: _row()) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': _viewer, 'name': 'عميل', 'phone': _viewerPhone, 'wasCustomer': true});
    ownAdvert = OwnAdvertCheck(ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: _viewer, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
          refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
      client: MockClient((http.Request req) async {
        asked.add('${req.method} ${req.url.path} ${req.headers['authorization'] ?? 'unsigned'}');
        if (status == 0) throw http.ClientException('offline');
        return http.Response(
            jsonEncode(status == 200 ? <String, dynamic>{'id': _id} : <String, dynamic>{'error': <String, dynamic>{'code': status == 404 ? 'not_found' : 'internal'}}),
            status,
            headers: <String, String>{'content-type': 'application/json; charset=utf-8'});
      }),
    ));
  }
  final List<String> asked = <String>[];
  @override
  String get phone => _viewerPhone;
}

/// The page's report menu, and what it files by.
ModerationMenu _theMenu(WidgetTester tester) => tester.widget<ModerationMenu>(find.byType(ModerationMenu));

Future<void> _pump(WidgetTester tester, Widget child, {UsersCubit? cubit}) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>(create: (_) => cubit ?? _Cubit(), child: child),
      ),
    ),
  ));
  await tester.pump();
}

void main() {
  late bool wasGuest;
  setUp(() => wasGuest = isGuestUser);
  tearDown(() => isGuestUser = wasGuest);

  group('the board card', () {
    testWidgets('THE POSTER\'S FIRST NAME (0318) heads an API card and its page — no photo, the job still on the card\'s chips — and the page takes D2\'s name over the card\'s', (WidgetTester tester) async {
      isGuestUser = true;
      await _pump(tester, Scaffold(body: ProjectCard(askedService: _row(poster: 'سارة'), onTap: () {})));
      expect(find.text('سارة'), findsOneWidget, reason: 'the card is not headed by the poster\'s first name');
      expect(find.text('سباكة · كهرباء'), findsNothing, reason: 'the job still heads a card that has a name to show');
      expect(find.text('سباكة'), findsWidgets, reason: 'the job left the card with the heading');
      // The page: D2 says the account has been renamed since the card was read.
      final _Cubit cubit = _Cubit(whole: _row(poster: 'نورة'));
      await _pump(tester, FullAskedServcePoge(askedService: _row(poster: 'سارة')), cubit: cubit);
      await tester.pump();
      expect(find.text('نورة'), findsWidgets, reason: 'the page kept the card\'s name over D2\'s');
      expect(find.text('سارة'), findsNothing);
    });

    testWidgets('A GUEST\'s card: the job named where the customer was, the description itself, no withheld line, and the photos COUNTED though none can show', (WidgetTester tester) async {
      isGuestUser = true;
      await _pump(tester, Scaffold(body: ProjectCard(askedService: _row(), onTap: () {})));
      expect(find.text('سباكة · كهرباء'), findsOneWidget, reason: 'the heading names the job — the API sends no person');
      expect(find.text(_brief), findsOneWidget, reason: 'the description is everyone\'s since 0316');
      expect(find.text(_guestLine), findsNothing);
      expect(find.text(_customerLine), findsNothing);
      expect(find.text('3 صور'), findsOneWidget, reason: 'D1 carries a count and no photo; the chip shows it');
    });
  });

  group('the project page', () {
    testWidgets('A GUEST on an API row: the page reads the whole project once, shows the description, shows no person, offers the bookmark (L1–L3) and the report alone, by the request\'s id, and is offered no quote', (WidgetTester tester) async {
      isGuestUser = true;
      final _Cubit cubit = _Cubit(whole: _row());
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(cubit.loaded, <String>[_id], reason: 'D2 is read once, by the address');
      expect(cubit.posterReads, isEmpty, reason: 'an API row has no poster to read');
      expect(find.text(_brief), findsOneWidget);
      expect(find.text(_guestLine), findsNothing);
      expect(find.text('سباكة · كهرباء'), findsWidgets, reason: 'the poster card names the job, not a person');
      expect(find.byType(SaveRequestButton), findsOneWidget, reason: 'the bookmark saves under the API\'s id since L1–L3 were wired');
      // REPORT-BY-CONTENT: the report by the request's id (O1b), which a guest may file; no block, which is an account's.
      expect(_theMenu(tester).content?.body, <String, String>{'requestId': _id});
      await tester.tap(find.byIcon(Icons.more_vert));
      await tester.pumpAndSettle();
      expect(find.text('الإبلاغ عن طلب خدمة'), findsOneWidget);
      expect(find.text('حظر هذا الحساب'), findsNothing);
      await tester.tapAt(Offset.zero);
      await tester.pumpAndSettle();
      // The quote section is on an API row since H5-1b-3 (a contractor's own quote, through the
      // seam) — and draws nothing for a guest.
      expect(find.text('تقديم عرض سعر'), findsNothing);
    });

    testWidgets('A CONTRACTOR on an API row is offered «تقديم عرض سعر» on the page itself — the quote section is there, asking the seam by the project\'s address (H5-1b-3)', (WidgetTester tester) async {
      isGuestUser = false;
      final _ContractorCubit cubit = _ContractorCubit(_Quotes());
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      await tester.scrollUntilVisible(find.text('تقديم عرض سعر'), 200);
      expect(find.text('تقديم عرض سعر'), findsOneWidget);
      expect(cubit.quotes.asked, <String>[_id]);
    });

    testWidgets("THE VIEWER'S OWN REQUEST, by the server's word (D10's 200): no report menu; their own door asked once, signed", (WidgetTester tester) async {
      isGuestUser = false;
      final _Viewer cubit = _Viewer(200);
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(find.byType(ModerationMenu), findsNothing);
      expect(cubit.asked, <String>['GET /api/v1/me/requests/$_id Bearer acc']);
    });

    for (final int status in <int>[404, 500, 0]) {
      testWidgets("ANOTHER'S REQUEST, the door answering $status: the menu, report and block, by the request's id", (WidgetTester tester) async {
        isGuestUser = false;
        final _Viewer cubit = _Viewer(status);
        await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
        await tester.pump();
        expect(_theMenu(tester).content?.body, <String, String>{'requestId': _id});
        await tester.tap(find.byIcon(Icons.more_vert));
        await tester.pumpAndSettle();
        expect(find.text('الإبلاغ عن طلب خدمة'), findsOneWidget);
        expect(find.text('حظر هذا الحساب'), findsOneWidget);
        await tester.tapAt(Offset.zero);
        await tester.pumpAndSettle();
        expect(cubit.asked, <String>['GET /api/v1/me/requests/$_id Bearer acc']);
      });
    }

    testWidgets('A GUEST asks nothing of a door that is signed, and keeps the report', (WidgetTester tester) async {
      isGuestUser = true;
      final _Viewer cubit = _Viewer(200)..currentUserModel = null;
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(cubit.asked, isEmpty);
      expect(_theMenu(tester).content?.body, <String, String>{'requestId': _id});
    });

    testWidgets("THE VIEWER'S OWN REQUEST, from «طلباتي» (its phone is theirs): no menu, and nothing asked", (WidgetTester tester) async {
      isGuestUser = false;
      final _Viewer cubit = _Viewer(404);
      final AskedService own = AskedService.fromJson(<String, dynamic>{
        'apiId': _id, 'customerName': 'عميل', 'customerImageUrl': '', 'customerPhone': _viewerPhone, 'serviceDetails': _brief,
        'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
        'services': <String>['سباكة'], 'photoCount': 0, 'budgetMin': 5000, 'budgetMax': 15000,
      });
      await _pump(tester, FullAskedServcePoge(askedService: own), cubit: cubit);
      await tester.pump();
      expect(find.byType(ModerationMenu), findsNothing);
      expect(cubit.asked, isEmpty);
    });

    testWidgets('A SIGNED-IN CUSTOMER browsing reads the description, as a guest does — no line about who may', (WidgetTester tester) async {
      isGuestUser = false;
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: _Cubit(whole: _row()));
      await tester.pump();
      expect(find.text(_brief), findsOneWidget);
      expect(find.text(_customerLine), findsNothing);
    });

    testWidgets('A PARTY opening a project that has since been finished: D2 says so, and the page shows its state, not the card\'s «open» (H5-1b-2)', (WidgetTester tester) async {
      isGuestUser = false;
      final AskedService finished = _row()..status = AskedServiceStatus.completed;
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: _Cubit(whole: finished));
      await tester.pump();
      expect(find.text('مكتمل'), findsOneWidget, reason: 'the badge still reads the card\'s state');
      expect(find.text('مفتوح'), findsNothing);
    });

    testWidgets('THE PAGE TAKES D2\'s DESCRIPTION: a text the customer edited since the card was read replaces the card\'s', (WidgetTester tester) async {
      isGuestUser = false;
      const String edited = 'ترميم مطبخ كامل مع تغيير البلاط والخزائن العلوية';
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: _Cubit(whole: _row(details: edited)));
      await tester.pump();
      expect(find.text(edited), findsOneWidget);
      expect(find.text(_brief), findsNothing);
    });
  });
}
