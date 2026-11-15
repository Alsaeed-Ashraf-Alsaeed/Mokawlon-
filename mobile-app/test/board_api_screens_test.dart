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
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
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
import 'package:real_state/ui/widgets/project_cancelled_banner.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/home/asked_services_carousel.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar;
import 'package:real_state/ui/pages/contractor_reviews_page.dart' show kLoadMore;
import 'package:real_state/ui/widgets/request/budget_chip.dart';
import 'package:real_state/ui/widgets/request/poster_reviews.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:real_state/ui/widgets/own_content_banner.dart';

const String _id = '01a0c1d2-0000-7000-8000-00000000dd01';
const String _brief = 'ترميم مطبخ كامل مع تغيير البلاط';
// The lines 0305 made the app say where the description was withheld. Written out, so a test can
// say they are gone rather than trusting a widget that no longer exists to have taken them along.
const String _guestLine = 'سجّل دخولك كمقاول لقراءة وصف المشروع';
const String _customerLine = 'وصف المشروع يظهر للمقاولين فقط';

/// A row as `RequestsApi` builds one from D1: no customer, the API's address, the description.
AskedService _row({String details = _brief, List<String> services = const <String>['سباكة', 'كهرباء'], String poster = '', num budgetMin = 5000, num budgetMax = 15000}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'posterFirstName': poster,
      'serviceDetails': details,
      'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': services, 'photoCount': 3, 'budgetMin': budgetMin, 'budgetMax': budgetMax,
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

  /// Every «عرض المزيد» the page asked for, as `project cursor`.
  final List<String> posterPages = <String>[];
  @override
  Future<PosterReviewsPage?> loadPosterReviews(AskedService project, String cursor) async {
    posterPages.add('${project.apiId} $cursor');
    return const PosterReviewsPage(items: <PosterReview>[PosterReview(rate: 2, body: 'تقييم أقدم')]);
  }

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
    testWidgets('THE POSTER\'S FIRST NAME (0318) is on an API card (its bottom row, under the job) and heads its page — and the page takes D2\'s name over the card\'s', (WidgetTester tester) async {
      isGuestUser = true;
      await _pump(tester, Scaffold(body: ProjectCard(askedService: _row(poster: 'سارة'), onTap: () {})));
      // Design B (the owner, 15 Nov 2026): the job heads the card, and the poster's first name sits in its bottom row
      // beside the picture.
      expect(find.text('سارة'), findsOneWidget, reason: 'the poster\'s first name is on the card');
      expect(find.text('سباكة · كهرباء'), findsOneWidget, reason: 'the job heads the card, a name to show or not');
      expect(tester.getRect(find.text('سارة')).top, greaterThan(tester.getRect(find.text('سباكة · كهرباء')).bottom),
          reason: 'the name below the heading, in the bottom row');
      expect(find.text('سباكة'), findsWidgets, reason: 'the trades on their chips');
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

    // main2's relay (the site's CARD-WRAP: a pasted 150-letter link widened /me/saved and the board 190px at 390).
    testWidgets('A PASTED LINK OF 150 UNBROKEN LETTERS in the details stays inside the card, on the board and in the carousel, at 360, 390 and 411',
        (WidgetTester tester) async {
      final String link = 'https://example.com/${'a' * 130}';
      expect(link.length, greaterThanOrEqualTo(150));
      final String details = 'للتواصل $link شقة';
      isGuestUser = true;
      // The app's own Arabic font, as complaints_intake_api_test.dart loads it. The test font draws every
      // glyph a full square, and in it the carousel card overflowed with its ordinary short description too
      // (the budget chip's row, the card's column): a measure of that font, not of the link.
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      // At the default text size and the largest (main2's WRAP-SET: both).
      for (final double scale in <double>[1.0, 2.0]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      for (final double width in <double>[360, 390, 411]) {
        for (final bool compact in <bool>[false, true]) {
          tester.view.physicalSize = Size(width * 3, 2400);
          tester.view.devicePixelRatio = 3;
          addTearDown(tester.view.reset);
          // Hosted as each is drawn: the board's card in a vertical list; the carousel's in the carousel's own
          // frame (asked_services_carousel.dart: its height, horizontal, each card 270.w wide), since the
          // compact card fills the height it is handed and has none in a vertical list.
          await _pump(tester, Scaffold(body: Builder(builder: (BuildContext context) => compact
              ? SizedBox(
                  height: AskedServicesCarousel.cardHeight(context),
                  child: ListView(scrollDirection: Axis.horizontal, children: <Widget>[
                    ProjectCard(askedService: _row(details: details), onTap: () {}, compact: true, width: 270.w),
                  ]),
                )
              : ListView(children: <Widget>[
                  ProjectCard(askedService: _row(details: details), onTap: () {}),
                ]))));
          expect(tester.takeException(), isNull, reason: 'compact=$compact at $width');
          final Rect card = tester.getRect(find.byType(ProjectCard));
          expect(card.left, greaterThanOrEqualTo(0), reason: 'compact=$compact at $width');
          expect(card.right, lessThanOrEqualTo(width), reason: 'compact=$compact at $width');
          final Rect text = tester.getRect(find.text(details));
          expect(text.left, greaterThanOrEqualTo(card.left), reason: 'compact=$compact at $width');
          expect(text.right, lessThanOrEqualTo(card.right), reason: 'compact=$compact at $width');
        }
      }
      }
    });

    // main2's WRAP-SET (the site's request page stood 802–869px wider than a 360/390 screen with a poster's long run).
    testWidgets('WRAP-SET: A 120-LETTER RUN WITH NO SPACE in a request\'s details breaks to its box on the request page, at 1.0 and 2.0, 360 wide',
        (WidgetTester tester) async {
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
      final String run = 'https://example.com/${'a' * 100}';
      expect(run.length, 120);
      final String details = 'للتواصل $run شقة';
      isGuestUser = true;
      tester.view.physicalSize = const Size(1080, 2340);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      for (final double scale in <double>[1.0, 2.0]) {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        final _Cubit cubit = _Cubit(whole: _row(details: details));
        await _pump(tester, FullAskedServcePoge(askedService: _row(details: details)), cubit: cubit);
        await tester.pump();
        expect(tester.takeException(), isNull, reason: 'at $scale');
        final List<RenderParagraph> drawn = tester.renderObjectList<RenderParagraph>(find.byType(RichText))
            .where((RenderParagraph p) => p.text.toPlainText().contains('aaaa'))
            .toList();
        expect(drawn, isNotEmpty, reason: 'at $scale: the run is drawn');
        for (final RenderParagraph p in drawn) {
          final Rect r = p.localToGlobal(Offset.zero) & p.size;
          expect(r.left, greaterThanOrEqualTo(-0.5), reason: 'at $scale: it starts inside the screen');
          expect(r.right, lessThanOrEqualTo(360.5), reason: 'at $scale: it ends inside the screen');
        }
      }
    });

    // rev22's F-3 on HOME-LARGE-TEXT: cut to one line, the budget tile read «من 80,000 إلى 12…» at the
    // default size and «من 80,0…» at 2.0, which no overflow sees.
    testWidgets('THE WIDEST BUDGET THE FORM TAKES is drawn whole in the request page\'s facts, at 1.0 and 2.0, 360 and 411',
        (WidgetTester tester) async {
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
      isGuestUser = true;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final AskedService wide = _row(budgetMin: 100000000, budgetMax: 100000000);
      const String budget = 'من 100,000,000 إلى 100,000,000 ريال';
      expect(BudgetChip.describe(wide), budget, reason: 'CONTROL: the form\'s ceiling, both ends');
      for (final double width in <double>[360, 411]) {
        tester.view.physicalSize = Size(width * 3, 2340);
        tester.view.devicePixelRatio = 3;
        for (final double scale in <double>[1.0, 2.0]) {
          tester.platformDispatcher.textScaleFactorTestValue = scale;
          final String at = 'at $scale, $width wide';
          final _Cubit cubit = _Cubit(whole: wide);
          await _pump(tester, FullAskedServcePoge(askedService: wide), cubit: cubit);
          await tester.pump();
          expect(tester.takeException(), isNull, reason: at);
          final List<RenderParagraph> drawn = tester.renderObjectList<RenderParagraph>(find.byType(RichText))
              .where((RenderParagraph p) => p.text.toPlainText() == budget)
              .toList();
          expect(drawn, isNotEmpty, reason: 'the budget is drawn $at');
          for (final RenderParagraph p in drawn) {
            expect(p.didExceedMaxLines, isFalse, reason: 'the budget is drawn whole $at');
          }
        }
      }
    });
  });

  // phone's look at 14b5e4a2 (12 Nov 2026): F1, a project opened from the board drew the stock picture, since the page's read was
  // parsed (S-C3a's posterImageUrl) and then not copied into the row the page draws; F2, your OWN project drew the stock picture
  // while your own property's «المعلن» row drew yours.
  group("THE POSTER'S PICTURE", () {
    const String picture = 'https://files.mokawlon.test/u/poster.webp', mine = 'https://files.mokawlon.test/u/me.webp';
    String avatarUrl(WidgetTester tester, String key) => tester.widget<RemoteAvatar>(find.byKey(ValueKey<String>(key))).url;
    AskedService withPicture(AskedService r, String url) => r..customerImageUrl = url;
    UserModel me() => UserModel.fromJson(<String, dynamic>{'apiId': _viewer, 'name': 'عميل', 'phone': _viewerPhone, 'imageUrl': mine});

    test('the rule: what the row carries; else, on the viewer\'s own project, the viewer\'s picture; else none', () {
      final AskedService own = _row()..customerPhone = _viewerPhone;
      expect(projectPosterPicture(withPicture(_row(), picture), me()), picture);
      expect(projectPosterPicture(own, me()), mine);
      expect(projectPosterPicture(withPicture(_row()..customerPhone = _viewerPhone, picture), me()), picture, reason: 'the row wins');
      expect(projectPosterPicture(_row(), me()), '', reason: 'a board row names nobody: never the viewer\'s picture');
      expect(projectPosterPicture(_row()..customerPhone = '+966552160050', me()), '', reason: 'somebody else\'s project');
      expect(projectPosterPicture(own, null), '', reason: 'nobody signed in');
      // (a mutation round: a rule that let an empty phone match survived: a viewer the app holds no phone for would have
      // had their picture drawn on every board row, which names no phone either)
      final UserModel noPhone = UserModel.fromJson(<String, dynamic>{'apiId': _viewer, 'name': 'عميل', 'phone': '', 'imageUrl': mine});
      expect(projectPosterPicture(_row(), noPhone), '', reason: 'an unknown phone is nobody\'s');
    });

    testWidgets('F1: opened from the board, the page draws the poster\'s picture from its own read (the card carries none)', (WidgetTester tester) async {
      final _Cubit cubit = _Cubit(whole: withPicture(_row(), picture));
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(cubit.loaded, <String>[_id], reason: 'CONTROL: the page read the project');
      expect(avatarUrl(tester, 'requestPosterAvatar'), picture);
    });

    testWidgets('F1: a read with no picture leaves the stock one, and a signed-in stranger never sees their own', (WidgetTester tester) async {
      isGuestUser = false;
      final _Viewer cubit = _Viewer(404)..currentUserModel = me();
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(avatarUrl(tester, 'requestPosterAvatar'), '');
    });

    testWidgets('F2: your own project from «طلباتي» draws your picture, on the page and on its card', (WidgetTester tester) async {
      isGuestUser = false;
      final _Viewer cubit = _Viewer(404)..currentUserModel = me();
      final AskedService own = _row()..customerPhone = _viewerPhone;
      await _pump(tester, FullAskedServcePoge(askedService: own), cubit: cubit);
      await tester.pump();
      expect(find.text(kOwnProjectBanner), findsOneWidget, reason: 'CONTROL: the page knows the project is yours');
      expect(avatarUrl(tester, 'requestPosterAvatar'), mine);
      await _pump(tester, Scaffold(body: ProjectCard(askedService: own, onTap: () {})), cubit: cubit);
      expect(avatarUrl(tester, 'projectCardPosterAvatar'), mine);
      await _pump(tester, Scaffold(body: ProjectCard(askedService: _row(), onTap: () {})), cubit: cubit);
      expect(avatarUrl(tester, 'projectCardPosterAvatar'), '', reason: 'a board card is not yours');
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
      expect(find.text(kOwnProjectBanner), findsOneWidget, reason: '«مشروعك» to its publisher, by the server\'s word');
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
        expect(find.text(kOwnProjectBanner), findsNothing, reason: 'not to a stranger');
      });
    }

    // rev22's F-2: D10 failed, so the owner was drawn the ⋮ on their own request; the server's 409 `self` to a report
    // or a block by content (the menu's onOwnContent) is the word the page then has.
    testWidgets("A REQUEST WHOSE DOOR FAILED: the menu, until the server refuses one's own (409 self) — then none", (WidgetTester tester) async {
      isGuestUser = false;
      final _Viewer cubit = _Viewer(0);
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(find.byIcon(Icons.more_vert), findsOneWidget);
      expect(find.text(kOwnProjectBanner), findsNothing);
      _theMenu(tester).onOwnContent!.call();
      await tester.pump();
      expect(find.byType(ModerationMenu), findsNothing);
      expect(find.text(kOwnProjectBanner), findsOneWidget, reason: 'the 409 self is the word the banner then has');
    });

    testWidgets('A GUEST asks nothing of a door that is signed, and keeps the report', (WidgetTester tester) async {
      isGuestUser = true;
      final _Viewer cubit = _Viewer(200)..currentUserModel = null;
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(cubit.asked, isEmpty);
      expect(_theMenu(tester).content?.body, <String, String>{'requestId': _id});
      expect(find.text(kOwnProjectBanner), findsNothing, reason: 'not to a guest');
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
      expect(find.text(kOwnProjectBanner), findsOneWidget, reason: '«مشروعك» to its publisher, by the row');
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

    testWidgets('THE PROJECT PAGE DRAWS NO RATING OF ITS CUSTOMER (owner, 10 Nov: "remove the ratings from that page it should be in the user details page only"): '
        'neither «تقييم صاحب الطلب» nor «تقييمات المقاولين لصاحب الطلب», to a guest, a party or the poster, even when D2 sends them', (WidgetTester tester) async {
      const PosterReviewsPage list = PosterReviewsPage(items: <PosterReview>[
        PosterReview(rate: 5, body: 'عميل ملتزم بالدفعات', reply: 'شكرًا لك', repliedAt: '2026-11-04T08:00:00.000Z', writtenAt: '2026-11-03T08:00:00.000Z'),
      ], nextCursor: 'pr-2');
      AskedService withRatings({String details = 'نص آخر'}) => _row(details: details)
        ..posterRating = const PosterRating(average: 4.25, count: 3)
        ..posterReviews = list;
      Future<void> open(AskedService row, _Cubit cubit) async {
        await tester.pumpWidget(const SizedBox.shrink()); // a fresh page: the State reads D2 in initState
        await _pump(tester, FullAskedServcePoge(askedService: row), cubit: cubit);
        await tester.pump();
      }

      for (final bool guest in <bool>[true, false]) {
        isGuestUser = guest;
        await open(_row(), _Cubit(whole: withRatings()));
        expect(find.text('تقييم صاحب الطلب'), findsNothing, reason: 'guest=$guest');
        expect(find.text('4.3 · 3 تقييم'), findsNothing, reason: 'guest=$guest');
        expect(find.text(kPosterReviewsTitle), findsNothing, reason: 'guest=$guest');
        expect(find.text('عميل ملتزم بالدفعات'), findsNothing, reason: 'guest=$guest');
        expect(find.text(kLoadMore), findsNothing, reason: 'guest=$guest');
      }
      // The poster's own «طلباتي» row: the page no longer reads D2 for a rating it does not draw.
      isGuestUser = false;
      final _Cubit poster = _Cubit(whole: withRatings());
      await open(_row()..customerPhone = '+966552160053', poster);
      expect(find.text('تقييم صاحب الطلب'), findsNothing, reason: 'the poster sees none either');
      expect(find.text(kPosterReviewsTitle), findsNothing);
      expect(find.text('نص آخر'), findsNothing, reason: 'nothing of D2 replaces the owner\'s row');
      expect(poster.posterPages, isEmpty);
      // CONTROL: the page itself still draws (the row's own description).
      await open(_row(details: 'ترميم مطبخ كامل'), _Cubit(whole: _row(details: 'ترميم مطبخ كامل')));
      expect(find.text('ترميم مطبخ كامل'), findsWidgets, reason: 'CONTROL: the page is there');
    });

    testWidgets('A CANCELLED PROJECT SAYS SO FIRST (owner, 10 Nov: "a status on the top of this project, both sides"): the band «تم إلغاء هذا المشروع» '
        'to a guest, a party and the poster; D2\'s cancelledAt reaches a card that did not carry it; none for a project that is not cancelled', (WidgetTester tester) async {
      AskedService cancelled() => _row()
        ..status = AskedServiceStatus.closed
        ..cancelledAt = '2026-11-09T08:00:00.000Z';
      Future<void> open(AskedService row, AskedService whole) async {
        await tester.pumpWidget(const SizedBox.shrink()); // a fresh page: the State reads D2 in initState
        await _pump(tester, FullAskedServcePoge(askedService: row), cubit: _Cubit(whole: whole));
        await tester.pump();
      }

      for (final bool guest in <bool>[true, false]) {
        isGuestUser = guest;
        await open(cancelled(), cancelled());
        expect(find.text(kProjectCancelledBanner), findsOneWidget, reason: 'guest=$guest');
      }
      isGuestUser = false;
      await open(cancelled()..customerPhone = '+966552160053', cancelled());
      expect(find.text(kProjectCancelledBanner), findsOneWidget, reason: 'the poster sees it too');
      // A board card is read before the project is cancelled; the page's own read brings the word.
      await open(_row(), cancelled());
      expect(find.text(kProjectCancelledBanner), findsOneWidget, reason: 'D2 says cancelled: the page says so');
      // CONTROL: closed without a cancel, and open, draw none.
      await open(_row()..status = AskedServiceStatus.closed, _row()..status = AskedServiceStatus.closed);
      expect(find.text(kProjectCancelledBanner), findsNothing, reason: 'CONTROL: closed is not cancelled');
      await open(_row(), _row());
      expect(find.text(kProjectCancelledBanner), findsNothing, reason: 'CONTROL: an open project');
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
