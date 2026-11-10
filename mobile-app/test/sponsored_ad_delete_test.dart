// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The public announcement page's delete is its publisher's (H4h-1): offered on their own
// announcement, as «إعلاناتي» opens it, and sent through the writes (I6). A moderator's takedown
// is the queue's (I11), not this page's: on somebody else's announcement, or one whose publisher a
// public read withholds, the page offers no delete at all. These press the real button and read
// which store was asked.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'sponsored_chat_support.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/sponsored_ad_page.dart';

// The moderator phone the other admin-screen tests use (in `Moderators.phones`), and a declared
// fixture for the author — backend/etl/fixtures/known-numbers.txt.
const String _admin = '+966559020008';
const String _author = '+966500000001';

class _AdsApi implements SponsoredAdsWrites {
  final List<String> deleted = <String>[];
  @override
  Future<String> publish(SponsoredAd ad) async => '';
  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async => SponsoredAdStatus.pending;
  @override
  Future<void> setActive({required String id, required bool isActive}) async {}
  @override
  Future<void> delete(String id) async => deleted.add(id);
  @override
  Future<void> renew(String id) async {}
}

/// The providers ABOVE the navigator, so a page pushed as a route — as the app pushes the
/// announcement page — reads them, and its `pop()` after a delete has somewhere to return to.
Future<void> _pump(WidgetTester tester, List<BlocProvider<dynamic>> providers, Widget page, {bool pushed = false}) async {
  await tester.pumpWidget(
    MultiBlocProvider(
      providers: providers,
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: pushed
                ? Builder(
                    builder: (BuildContext ctx) => Scaffold(
                      body: Center(
                        child: ElevatedButton(
                          onPressed: () => Navigator.of(ctx).push(MaterialPageRoute<void>(builder: (_) => page)),
                          child: const Text('افتح'),
                        ),
                      ),
                    ),
                  )
                : page,
          ),
        ),
      ),
    ),
  );
  await tester.pump();
  if (pushed) {
    await tester.tap(find.text('افتح'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
  }
}

/// Confirm the dialog, let the delete land, and drain the toast's four-second timer so no timer
/// outlives the test.
Future<void> _confirm(WidgetTester tester, String confirmText) async {
  await tester.pump(const Duration(milliseconds: 300));
  await tester.tap(find.text(confirmText));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
  await tester.pump(const Duration(seconds: 5));
}

SponsoredAd _ad({String id = 'ad-on-the-page', String publisher = _author}) => SponsoredAd(
      id: id, title: 'مقاول تشطيبات', details: 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
      publisherPhone: publisher, publisherName: 'السعيد', location: 'الرياض', price: '5000',
      status: SponsoredAdStatus.approved, isActive: true, expiresAt: '2999-01-01 00:00:00.000000',
      date: '2026-08-31 10:00:00.000000');

void main() {
  setUp(() => ModeratorSession.instance.elevatedUntilForTest = DateTime.now().add(const Duration(hours: 1)));
  tearDown(() => ModeratorSession.instance.elevatedUntilForTest = null);
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('the public announcement page', () {
    /// An announcement as «إعلاناتي» hands it to the page: the owner view mapped
    /// through the REAL owner reader (my_sponsored_ads_page opens `SponsoredAdPage(ad: ad)` on
    /// exactly this) — not a hand-built ad with the publisher filled in, which the API never
    /// produces and which let the first version of this test pass over rev's H4h-1 H1.
    SponsoredAd fromMine({required String bearer}) {
      final Map<String, dynamic> view = <String, dynamic>{
        'id': 'ad-on-the-page', 'title': 'مقاول تشطيبات', 'details': 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
        'kind': 'offering', 'contactPhone': '', 'cityId': 7, 'tradeIds': <int>[], 'priceText': '5000',
        'photos': <Map<String, dynamic>>[], 'status': 'approved', 'reviewNote': '', 'isActive': true,
        'postedAt': '2026-08-31T10:00:00.000Z', 'expiresAt': '2999-01-01T00:00:00.000Z',
      };
      final PlaceNames names = PlaceNames.fromJson(<String, dynamic>{
        'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
        'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
        'districts': <Map<String, dynamic>>[],
      });
      return SponsoredAd.fromJson(
          adJsonFromMine(view, names, TradeNames.fromJson(<String, dynamic>{'items': <Map<String, dynamic>>[]}),
              adPhotosFromView(view['photos']), phone: bearer),
          id: 'ad-on-the-page');
    }

    /// The same announcement as a PUBLIC read gives it: the publisher withheld.
    SponsoredAd withheld() => _ad(publisher: '');

    /// The page as [viewer] opens it, with the writes it would send a delete to.
    Future<_AdsApi> open(WidgetTester tester, SponsoredAd ad, {required String viewer}) async {
      userPhone = viewer;
      isGuestUser = false;
      final _AdsApi api = _AdsApi();
      final SponsoredCubit cubit = SponsoredCubit(adsWrites: api);
      final UsersCubit users = UsersCubit();
      cubit.bind(viewer);
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _pump(tester, <BlocProvider<dynamic>>[
        BlocProvider<SponsoredCubit>.value(value: cubit),
        BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: openChatCubit()),
      ], SponsoredAdPage(ad: ad), pushed: true);
      return api;
    }

    Future<_AdsApi> pressDelete(WidgetTester tester, SponsoredAd ad, {required String viewer}) async {
      final _AdsApi api = await open(tester, ad, viewer: viewer);
      expect(find.byIcon(Icons.delete_outline), findsOneWidget, reason: 'the viewer was not offered delete on this page');
      await tester.tap(find.byIcon(Icons.delete_outline));
      await _confirm(tester, 'حذف');
      return api;
    }

    testWidgets('the author, on their own announcement as «إعلاناتي» opens it, is offered delete and it goes through the writes — I6', (WidgetTester tester) async {
      final _AdsApi api = await pressDelete(tester, fromMine(bearer: _author), viewer: _author);
      expect(api.deleted, <String>['ad-on-the-page']);
    });

    testWidgets('a MODERATOR on their OWN announcement is its author: the delete goes through the writes (rev, H4h-1 H1)', (WidgetTester tester) async {
      final _AdsApi api = await pressDelete(tester, fromMine(bearer: _admin), viewer: _admin);
      expect(api.deleted, <String>['ad-on-the-page']);
    });

    testWidgets('a moderator on an announcement whose publisher is WITHHELD is offered no delete: the takedown is the queue\'s (I11)', (WidgetTester tester) async {
      final _AdsApi api = await open(tester, withheld(), viewer: _admin);
      expect(<Object>[find.byIcon(Icons.delete_outline).evaluate().length, api.deleted], <Object>[0, <String>[]]);
    });

    testWidgets('a moderator on an announcement KNOWN to be somebody else\'s is offered no delete: the takedown is the queue\'s (I11)', (WidgetTester tester) async {
      final _AdsApi api = await open(tester, _ad(), viewer: _admin);
      expect(<Object>[find.byIcon(Icons.delete_outline).evaluate().length, api.deleted], <Object>[0, <String>[]]);
    });
  });
}
