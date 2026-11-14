// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PORTFOLIO-GALLERY, the app's display half (main2's server and site half, bff69ca3): a past project
// holds up to ten pictures, the cover first. The contractor page's tile and the owner's own list say
// how many in the site's words («صورتان», «N صور»; one says nothing), and the project's page swipes
// through them with a «2 / 5» count — from the album C2 carried, else from C8, read once on open.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_api.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/ideas_api.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/photo_uploads.dart' show PickedPhoto;
import 'package:real_state/data/api/portfolio_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/idea_photo_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart';

const String _row = '01a0c1d2-0000-7000-8000-00000000d001';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc72';
List<String> _pics(int n) => <String>[for (int i = 1; i <= n; i++) 'https://files.example.invalid/p/$i.webp'];

class _NoStanding implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => null;
  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) => throw UnimplementedError();
  @override
  Future<void> replyTo(String reviewId, String reply) => throw UnimplementedError();
}

class _Reads implements ContractorsReads {
  _Reads(this.profile);
  final UserModel profile;
  @override
  Future<UserModel?> fetchProfile(String address) async => profile;
  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async => ReviewsPage.end;

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async => PortfolioPage.end;
  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async => QueryPage.end;
}

class _Store implements PortfolioStore {
  _Store(this.rows);
  final List<PortfolioEntry> rows;
  @override
  Future<List<PortfolioEntry>> fetch() async => rows;
  @override
  Future<void> add({required List<String> uploadIds, required String title, required String note}) async {}
  @override
  Future<void> remove(String id) async {}
  @override
  Future<void> setPhotos(String id, List<PickedPhoto> photos) async {}
}

IdeaPhoto _photo({List<String> album = const <String>[], String portfolioId = ''}) => IdeaPhoto(
      imageUrl: _pics(1).first,
      title: 'مجلس',
      note: '',
      contractorPhone: '',
      contractorName: 'مقاول الاختبار',
      contractorImageUrl: '',
      contractorLocation: 'الخرج',
      contractorId: _c1,
      portfolioId: portfolioId,
      album: album,
    );

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pumpIdea(WidgetTester tester, IdeaPhoto photo, {Future<List<String>> Function(String)? load}) async {
  final UsersCubit cubit = UsersCubit();
  addTearDown(cubit.close);
  await tester.pumpWidget(const SizedBox.shrink()); // a fresh page each time, never the last one's state
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(value: cubit, child: IdeaPhotoPage(photo: photo, loadAlbum: load)),
        ),
      ),
    ),
  ));
  await _settle(tester);
}

List<String> _drawn(WidgetTester tester) =>
    <String>[for (final RemoteImage i in tester.widgetList<RemoteImage>(find.byType(RemoteImage, skipOffstage: false))) i.url];

void main() {
  group('THE READS', () {
    test('an album is the addresses in order: a blank, a repeat and a non-string left out, at most ten; anything but a list is none', () {
      expect(albumFrom(<Object?>[' a ', '', null, 7, 'b', 'a', '  ']), <String>['a', 'b']);
      expect(albumFrom(_pics(11)), _pics(10));
      expect(albumFrom('a'), isEmpty);
      expect(albumFrom(null), isEmpty);
    });

    test('the count is the site\'s words: nothing for one or none, «صورتان» for two, «N صور» to ten', () {
      expect(<String>[for (final int n in <int>[0, 1, 2, 3, 10]) projectPhotosLabel(n)], <String>['', '', 'صورتان', '3 صور', '10 صور']);
    });

    test('C2\'s project carries its album to the page that opens it; the owner\'s list carries it too', () {
      final Map<String, dynamic> json = contractorJsonFromApi(<String, dynamic>{
        'id': _c1, 'slug': 's', 'name': 'م', 'imageUrl': '', 'aboutMe': '', 'tradeIds': <int>[], 'cityId': null, 'regionId': null,
        'portfolio': <Object>[
          <String, dynamic>{'id': _row, 'title': 'فيلا', 'note': '', 'imageUrl': _pics(1).first, 'photos': _pics(3), 'completedOn': null},
        ],
      }, PlaceNames.fromJson(const <String, dynamic>{'cities': <Object>[], 'regions': <Object>[]}),
          TradeNames.fromJson(const <String, dynamic>{'items': <Object>[]}), detail: true);
      final ProjectModel project = ProjectModel.fromJson((json['projects'] as List).single as Map);
      expect(<Object>[project.id, project.photos], <Object>[_row, _pics(3)]);
      final UserModel user = UserModel.fromJson(<String, dynamic>{...json, 'wasCustomer': false});
      expect(IdeaPhoto.fromContractor(user).single.album, _pics(3));
      expect(PortfolioEntry.fromJson(<String, dynamic>{'id': _row, 'title': 't', 'photos': _pics(2)})!.photos, _pics(2));
    });

    test('C8 is asked by the row\'s id for the album; a project gone (404) has none; another failure is the caller\'s', () async {
      final List<String> asked = <String>[];
      ApiClient client(int status) => ApiClient(
            baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(null),
            client: MockClient((http.Request req) async {
              asked.add('${req.method} ${req.url.path}');
              return status == 200
                  ? http.Response(jsonEncode(<String, dynamic>{'id': _row, 'photos': _pics(4)}), 200, headers: <String, String>{'content-type': 'application/json'})
                  : http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'x'}}), status, headers: <String, String>{'content-type': 'application/json'});
            }));
      expect(await readIdeaAlbum(_row, client: client(200)), _pics(4));
      expect(asked, <String>['GET /api/v1/ideas/$_row']);
      expect(await readIdeaAlbum(_row, client: client(404)), isEmpty);
      await expectLater(readIdeaAlbum(_row, client: client(500)), throwsA(isA<ApiException>()));
    });
  });

  group('THE PROJECT\'S PAGE', () {
    testWidgets('an album carried swipes picture by picture with «1 / 3», and nothing is read', (WidgetTester tester) async {
      final List<String> asked = <String>[];
      await _pumpIdea(tester, _photo(album: _pics(3), portfolioId: _row), load: (String id) async { asked.add(id); return _pics(5); });
      expect(find.byKey(const ValueKey<String>('idea-album')), findsOneWidget);
      expect(find.text('\u20661 / 3\u2069'), findsOneWidget);
      expect(asked, isEmpty);
      await tester.drag(find.byKey(const ValueKey<String>('idea-album')), const Offset(500, 0));
      await _settle(tester);
      expect(find.text('\u20662 / 3\u2069'), findsOneWidget, reason: 'a right-to-left page turns forward to the left');
      expect(_drawn(tester), contains(_pics(3)[1]));
    });

    testWidgets('a photograph without its album asks C8 once, by its row, and then swipes', (WidgetTester tester) async {
      final List<String> asked = <String>[];
      await _pumpIdea(tester, _photo(portfolioId: _row), load: (String id) async { asked.add(id); return _pics(2); });
      expect(asked, <String>[_row]);
      expect(find.text('\u20661 / 2\u2069'), findsOneWidget);
    });

    testWidgets('one picture, none answered, a failed read, or no row on the API: the cover alone, as before', (WidgetTester tester) async {
      for (final (IdeaPhoto photo, Future<List<String>> Function(String) load, int asks) in <(IdeaPhoto, Future<List<String>> Function(String), int)>[
        (_photo(album: _pics(1), portfolioId: _row), (String _) async => _pics(3), 0),
        (_photo(portfolioId: _row), (String _) async => _pics(1), 1),
        (_photo(portfolioId: _row), (String _) async => throw Exception('offline'), 1),
        (_photo(portfolioId: ''), (String _) async => _pics(3), 0),
      ]) {
        int asked = 0;
        await _pumpIdea(tester, photo, load: (String id) { asked++; return load(id); });
        expect(<Object>[find.byKey(const ValueKey<String>('idea-album')).evaluate().length, asked], <Object>[0, asks]);
        expect(_drawn(tester), contains(_pics(1).first));
      }
    });
  });

  group('THE COUNTS', () {
    testWidgets('the owner\'s card says «3 صور»; a one-picture project says nothing', (WidgetTester tester) async {
      final UsersCubit cubit = UsersCubit()
        ..portfolioStore = _Store(<PortfolioEntry>[
          PortfolioEntry(id: _row, title: 'فيلا', note: '', imageUrl: _pics(1).first, photos: _pics(3)),
          PortfolioEntry(id: '${_row}x', title: 'مسبح', note: '', imageUrl: _pics(1).first, photos: _pics(1)),
        ])
        ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول', 'phone': '', 'wasCustomer': false});
      addTearDown(cubit.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(textDirection: TextDirection.rtl, child: ProfileProjectsPage(cubit: cubit)),
        ),
      ));
      await tester.pump();
      await tester.pump();
      expect(find.text('3 صور'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('portfolio-count-${_row}x')), findsNothing);
    });

    testWidgets('the contractor page\'s tile says «صورتان»; a one-picture project says nothing', (WidgetTester tester) async {
      final UserModel profile = UserModel.fromJson(<String, dynamic>{
        'apiId': _c1, 'slug': 's', 'name': 'مقاول الاختبار', 'phone': '', 'wasCustomer': false, 'publicProfile': true,
        'projects': <Object>[
          <String, dynamic>{'name': 'فيلا', 'comment': '', 'imageUrl': _pics(2).first, 'date': '', 'id': _row, 'photos': _pics(2)},
          <String, dynamic>{'name': 'مسبح', 'comment': '', 'imageUrl': _pics(3).last, 'date': '', 'id': '${_row}x', 'photos': <String>[_pics(3).last]},
        ],
      });
      final UsersCubit cubit = UsersCubit()
        ..contractorsReads = _Reads(profile)
        ..contractorReviews = _NoStanding();
      await tester.pumpWidget(BlocProvider<NotificationsCubit>(
        create: (_) => NotificationsCubit(),
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: BlocProvider<UsersCubit>.value(value: cubit, child: EachWorkerPage(worker: profile)),
            ),
          ),
        ),
      ));
      await _settle(tester);
      expect(find.text('صورتان', skipOffstage: false), findsOneWidget);
      expect(find.text('1 صور', skipOffstage: false), findsNothing);
      await tester.pump(const Duration(seconds: 6));
      await cubit.close();
    });
  });
}
