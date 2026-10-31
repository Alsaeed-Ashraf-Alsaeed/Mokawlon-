import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/web_services/users_firestore/sponsored_ads_firestore.dart' show SponsoredAdsPage;
import 'package:real_state/data.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/pages/sponsored_admin_page.dart';
import 'package:real_state/data/models/company_model.dart';

// The three screens that only exist once there is data, rendered with data.
//
// These are the surfaces a screenshot run cannot reach: the admin queue needs
// an account in `Moderators.phones` (a real WhatsApp code), and the author's
// screens sat behind the modal commission pledge until the owner removed it
// (24 Oct 2026). Everything here is the same
// widget tree the app builds, driven from a seeded cubit state rather than
// from Firestore.
//
// What they are actually checking is that the *distinctions* survive to the
// screen. An ad can fail to be showing for four different reasons — refused,
// paused, expired, still in review — and every one of them looks identical
// from the home feed. If this app tells an author "منشور" for an ad nobody can
// see, the feature has failed at the only job its status field has.

const String _admin = '+966559020008';
const String _author = '+966500000001';

Future<void> _pump(WidgetTester tester, Widget child) {
  return tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(textDirection: TextDirection.rtl, child: child),
      ),
    ),
  );
}

SponsoredAd _ad({
  String id = 'ad1',
  String title = 'مقاول تشطيبات',
  SponsoredAdStatus status = SponsoredAdStatus.pending,
  String reviewNote = '',
  bool isActive = true,
  String expiresAt = '2999-01-01 00:00:00.000000',
  int views = 0,
}) {
  return SponsoredAd(
    id: id,
    title: title,
    details: 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
    publisherPhone: _author,
    publisherName: 'السعيد',
    location: 'الرياض',
    price: '5000',
    status: status,
    reviewNote: reviewNote,
    isActive: isActive,
    expiresAt: expiresAt,
    views: views,
    date: '2026-08-31 10:00:00.000000',
  );
}

void main() {

  // A moderator now needs two factors: the phone number, and a live `modUntil`
  // claim written by `elevateModerator` after a TOTP check. `Moderators
  // .canModerate` — which every admin control reads — requires both, so a test
  // exercising an admin control has to stand the second one up. See
  // `ModeratorSession` in `lib/data.dart`.
  setUp(() {
    ModeratorSession.instance.elevatedUntilForTest =
        DateTime.now().add(const Duration(hours: 1));
  });
  tearDown(() => ModeratorSession.instance.elevatedUntilForTest = null);
  // `userPhone` and `isGuestUser` are app-wide globals that these screens read
  // to decide whose ad this is. Restored after every test so one case cannot
  // leak an identity into the next.
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('the admin queue', () {
    Future<SponsoredCubit> pumpPanel(
      WidgetTester tester,
      List<SponsoredAd> ads, {
      SponsoredAdFilter filter = SponsoredAdFilter.pending,
    }) async {
      userPhone = _admin;
      isGuestUser = false;
      final SponsoredCubit sponsored = SponsoredCubit();
      final UsersCubit users = UsersCubit();
      sponsored.bind(_admin);
      addTearDown(sponsored.close);
      addTearDown(users.close);

      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: const SponsoredAdminPage(),
        ),
      );
      // `initState` fires a real query that cannot reach Firebase in a test; the
      // cubit catches it and emits an error state, which is then replaced here.
      await tester.pump();
      sponsored.emit(SponsoredAdminState(
        ads: ads,
        filter: filter,
        completed: true,
      ));
      // Twice, and it matters. A cubit delivers state over a stream, so the
      // first pump runs the listener — which only calls `setState` — and the
      // second is the frame that actually rebuilds with it. Pumping once leaves
      // the previous state on screen and every assertion below reads the empty
      // list rather than the seeded one.
      await tester.pump();
      await tester.pump();
      return sponsored;
    }

    testWidgets('offers approve, refuse and delete on a waiting ad',
        (WidgetTester tester) async {
      await pumpPanel(tester, <SponsoredAd>[_ad()]);

      expect(find.text('اعتماد ونشر'), findsOneWidget);
      expect(find.text('رفض'), findsOneWidget);
      expect(find.text('حذف'), findsOneWidget);
      expect(find.text('قيد المراجعة'), findsWidgets);
      expect(tester.takeException(), isNull);
    });

    testWidgets('does not offer to approve an ad that is already approved',
        (WidgetTester tester) async {
      // A queue that keeps offering a decision already taken is a queue an
      // admin cannot work through.
      await pumpPanel(
        tester,
        <SponsoredAd>[_ad(status: SponsoredAdStatus.approved)],
        filter: SponsoredAdFilter.approved,
      );
      expect(find.text('اعتماد ونشر'), findsNothing);
      expect(find.text('رفض'), findsOneWidget);
    });

    testWidgets('shows the refusal reason back to the admin',
        (WidgetTester tester) async {
      await pumpPanel(
        tester,
        <SponsoredAd>[
          _ad(status: SponsoredAdStatus.rejected, reviewNote: 'صورة غير واضحة'),
        ],
        filter: SponsoredAdFilter.rejected,
      );
      expect(find.textContaining('صورة غير واضحة'), findsOneWidget);
      expect(find.text('رفض'), findsNothing,
          reason: 'an already-refused ad has nothing left to refuse');
    });

    testWidgets('an empty queue says so in the words of its own filter',
        (WidgetTester tester) async {
      await pumpPanel(tester, const <SponsoredAd>[]);
      expect(find.textContaining('بانتظار المراجعة'), findsOneWidget);
    });

    testWidgets('every filter is reachable', (WidgetTester tester) async {
      await pumpPanel(tester, const <SponsoredAd>[]);
      for (final SponsoredAdFilter filter in SponsoredAdFilter.values) {
        expect(find.text(filter.label), findsWidgets,
            reason: '${filter.name} has no chip');
      }
    });

    testWidgets('a non-admin gets an empty panel, not other people\'s ads',
        (WidgetTester tester) async {
      // The panel is drawn from the tab list, which already checks this — but a
      // cubit bound to a non-admin must refuse to fetch as well, so a mis-wired
      // route cannot become a data leak.
      final SponsoredCubit sponsored = SponsoredCubit();
      addTearDown(sponsored.close);
      sponsored.bind(_author);
      expect(sponsored.isAdmin, isFalse);

      await sponsored.loadAdmin(filter: SponsoredAdFilter.pending);
      final SponsoredStates state = sponsored.state;
      expect(state, isA<SponsoredAdminState>());
      expect((state as SponsoredAdminState).ads, isEmpty);
    });
  });

  group('the ad detail page', () {
    Future<void> pumpAd(WidgetTester tester, SponsoredAd ad,
        {required String viewer}) async {
      userPhone = viewer;
      isGuestUser = false;
      final SponsoredCubit sponsored = SponsoredCubit();
      final UsersCubit users = UsersCubit();
      sponsored.bind(viewer);
      addTearDown(sponsored.close);
      addTearDown(users.close);

      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: SponsoredAdPage(ad: ad),
        ),
      );
      await tester.pump();
    }

    testWidgets('states in words that it is an ad and not a recommendation',
        (WidgetTester tester) async {
      // A reader arriving from a notification never saw the card's badge, so
      // this is the only place the app explains what a sponsored ad is.
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved),
          viewer: '+966500000009');
      expect(find.textContaining('وليس توصية من مقاولون'), findsOneWidget);
    });

    testWidgets('a reader gets contact buttons and the publisher row',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved),
          viewer: '+966500000009');
      expect(find.text('اتصال'), findsOneWidget);
      expect(find.text('واتساب'), findsOneWidget);
      expect(find.text('عرض حساب المعلن'), findsOneWidget,
          reason: 'the avatar row is the route to the publisher\'s account');
    });

    testWidgets('the author gets a status line instead of calling themselves',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(), viewer: _author);
      expect(find.text('اتصال'), findsNothing);
      expect(find.textContaining('قيد المراجعة'), findsOneWidget);
    });

    testWidgets('the author is told why a refused ad is not showing',
        (WidgetTester tester) async {
      await pumpAd(
        tester,
        _ad(status: SponsoredAdStatus.rejected, reviewNote: 'صورة غير واضحة'),
        viewer: _author,
      );
      expect(find.textContaining('صورة غير واضحة'), findsOneWidget);
    });

    testWidgets('the author is told when an ad is paused, not that it is live',
        (WidgetTester tester) async {
      await pumpAd(
        tester,
        _ad(status: SponsoredAdStatus.approved, isActive: false),
        viewer: _author,
      );
      expect(find.textContaining('متوقف'), findsOneWidget);
    });

    testWidgets('the author of an ended run the sweep switched off is told it ended, not that it is paused',
        (WidgetTester tester) async {
      // The new backend's sweep (retire_expired_ads, 0100) switches every ended run off.
      await pumpAd(
        tester,
        _ad(
          status: SponsoredAdStatus.approved,
          isActive: false,
          expiresAt: '2000-01-01 00:00:00.000000',
        ),
        viewer: _author,
      );
      expect(find.textContaining('انتهت مدة'), findsOneWidget);
      expect(find.textContaining('متوقف'), findsNothing);
    });

    testWidgets('the author is told when an ad has run out of time',
        (WidgetTester tester) async {
      await pumpAd(
        tester,
        _ad(
          status: SponsoredAdStatus.approved,
          expiresAt: '2000-01-01 00:00:00.000000',
        ),
        viewer: _author,
      );
      expect(find.textContaining('انتهت مدة'), findsOneWidget);
    });

    testWidgets('a reader is offered report and block, not delete',
        (WidgetTester tester) async {
      // Guideline 1.2: an ad is user-written text placed above every feed, so
      // it carries the same controls every other public surface does.
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved),
          viewer: '+966500000009');
      expect(find.byIcon(Icons.more_vert), findsOneWidget);
      expect(find.byIcon(Icons.delete_outline), findsNothing);
    });

    testWidgets('the author is offered delete, not report on themselves',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(), viewer: _author);
      expect(find.byIcon(Icons.delete_outline), findsOneWidget);
      expect(find.byIcon(Icons.more_vert), findsNothing);
    });

    testWidgets('an admin is offered delete on somebody else\'s ad',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved),
          viewer: _admin);
      expect(find.byIcon(Icons.delete_outline), findsOneWidget);
    });
  });

  group('إعلاناتي', () {
    Future<void> pumpMine(
        WidgetTester tester, List<SponsoredAd> ads) async {
      userPhone = _author;
      isGuestUser = false;
      final SponsoredCubit sponsored = SponsoredCubit();
      final UsersCubit users = UsersCubit();
      sponsored.bind(_author);
      addTearDown(sponsored.close);
      addTearDown(users.close);

      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MySponsoredAdsPage(
            user: UserModel.fromJson(<String, dynamic>{
              'name': 'السعيد',
              'phone': _author,
              'location': 'الرياض',
              'wasCustomer': false,
            }),
          ),
        ),
      );
      await tester.pump();
      sponsored.emit(SponsoredMineState(ads: ads, completed: true));
      // See the note in the admin panel's helper: two pumps, one to deliver
      // the state and one to render it.
      await tester.pump();
      await tester.pump();
    }

    testWidgets('tells the four not-showing states apart',
        (WidgetTester tester) async {
      // The whole reason this screen exists. From the home feed all four look
      // the same — the ad simply is not there.
      //
      // One ad per pump rather than four in a list: four cards do not fit an
      // 800pt viewport, so the fourth would never be built and its assertion
      // would pass or fail on scroll position rather than on the label. Pumping
      // them separately also lets each case assert that the other three labels
      // are *absent*, which is the part that actually proves they are told
      // apart rather than merely all present somewhere.
      const Map<String, String> cases = <String, String>{
        'قيد المراجعة': 'pending',
        'مرفوض': 'rejected',
        'متوقف مؤقتًا': 'paused',
        'انتهت المدة': 'expired',
      };

      final Map<String, SponsoredAd> ads = <String, SponsoredAd>{
        'قيد المراجعة': _ad(),
        'مرفوض': _ad(
            status: SponsoredAdStatus.rejected, reviewNote: 'مخالف'),
        'متوقف مؤقتًا':
            _ad(status: SponsoredAdStatus.approved, isActive: false),
        'انتهت المدة': _ad(
          status: SponsoredAdStatus.approved,
          expiresAt: '2000-01-01 00:00:00.000000',
        ),
      };

      for (final String label in cases.keys) {
        await pumpMine(tester, <SponsoredAd>[ads[label]!]);

        expect(find.text(label), findsOneWidget,
            reason: 'the ${cases[label]} ad does not say "$label"');
        for (final String other in cases.keys) {
          if (other == label) continue;
          expect(find.text(other), findsNothing,
              reason: 'the ${cases[label]} ad also reads as "$other"');
        }
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('a refusal carries its reason, not just its verdict',
        (WidgetTester tester) async {
      await pumpMine(tester, <SponsoredAd>[
        _ad(status: SponsoredAdStatus.rejected, reviewNote: 'مخالف'),
      ]);
      expect(find.textContaining('سبب الرفض: مخالف'), findsOneWidget);
    });

    testWidgets('a running ad says how long it has left',
        (WidgetTester tester) async {
      await pumpMine(tester, <SponsoredAd>[
        _ad(
          status: SponsoredAdStatus.approved,
          expiresAt: DateTime.now().add(const Duration(days: 9)).toString(),
        ),
      ]);
      expect(find.textContaining('متبقٍ 9 يوم'), findsOneWidget);
    });

    testWidgets('offers pause only on an ad that is actually running',
        (WidgetTester tester) async {
      await pumpMine(tester,
          <SponsoredAd>[_ad(status: SponsoredAdStatus.approved)]);
      expect(find.text('إيقاف مؤقت'), findsOneWidget);

      await pumpMine(tester, <SponsoredAd>[_ad()]);
      expect(find.text('إيقاف مؤقت'), findsNothing,
          reason: 'pausing an ad still in review is a switch with nothing '
              'behind it');
      expect(find.text('تعديل'), findsOneWidget,
          reason: 'but editing it is exactly what a refusal asks for');
    });

    testWidgets(
        'an ended run the sweep switched off reads «انتهت المدة», not '
        '«متوقف مؤقتًا», and offers «إعادة النشر» with no switch',
        (WidgetTester tester) async {
      await pumpMine(tester, <SponsoredAd>[
        _ad(
          status: SponsoredAdStatus.approved,
          isActive: false,
          expiresAt: '2000-01-01 00:00:00.000000',
        ),
      ]);
      expect(
          <int>[
            find.text('انتهت المدة').evaluate().length,
            find.text('متوقف مؤقتًا').evaluate().length,
            find.text('إعادة النشر').evaluate().length,
            find.text('تشغيل').evaluate().length,
            find.text('إيقاف مؤقت').evaluate().length,
          ],
          <int>[1, 0, 1, 0, 0]);
    });

    testWidgets('shows the view count once there is one',
        (WidgetTester tester) async {
      await pumpMine(tester, <SponsoredAd>[
        _ad(status: SponsoredAdStatus.approved, views: 42),
      ]);
      expect(find.text('42 مشاهدة'), findsOneWidget);
    });

    testWidgets('an empty list invites the first ad rather than sitting blank',
        (WidgetTester tester) async {
      await pumpMine(tester, const <SponsoredAd>[]);
      expect(find.text('أنشئ إعلانك الأول'), findsOneWidget);
      // The pitch names the placement, not a price: "free" was removed from
      // every sponsored surface at the owner's request.
      expect(find.textContaining('أعلى الصفحة الرئيسية'), findsOneWidget);
      expect(find.textContaining('مجاني'), findsNothing);
    });
  });

  group('إعلاناتي on the API: «إعادة النشر» (I12, R22-W13-2)', () {
    SponsoredAd ended() => _ad(
          status: SponsoredAdStatus.approved,
          isActive: false,
          expiresAt: '2000-01-01 00:00:00.000000',
        );

    Future<void> settle(WidgetTester tester) async {
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    Future<void> pumpApi(WidgetTester tester, _Door door, _Mine mine) async {
      userPhone = _author;
      isGuestUser = false;
      final SponsoredCubit sponsored =
          SponsoredCubit(adsWrites: door, adsOwner: mine);
      final UsersCubit users = UsersCubit();
      sponsored.bind(_author);
      addTearDown(sponsored.close);
      addTearDown(users.close);
      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MySponsoredAdsPage(
            user: UserModel.fromJson(<String, dynamic>{
              'name': 'السعيد',
              'phone': _author,
              'location': 'الرياض',
              'wasCustomer': false,
            }),
          ),
        ),
      );
      await settle(tester);
    }

    Future<void> renew(WidgetTester tester) async {
      await tester.tap(find.text('إعادة النشر'));
      await settle(tester);
      await tester.tap(find.text('إعادة النشر').last);
      await settle(tester);
    }

    testWidgets(
        'asks first, then renews by the door: said sent, and the ad reads '
        '«قيد المراجعة» with nothing read again', (WidgetTester tester) async {
      final _Door door = _Door();
      final _Mine mine = _Mine(<SponsoredAd>[ended()]);
      await pumpApi(tester, door, mine);
      expect(find.text('انتهت المدة'), findsOneWidget);
      await tester.tap(find.text('إعادة النشر'));
      await settle(tester);
      expect(door.renewed, isEmpty,
          reason: 'nothing is sent before the confirmation');
      await tester.tap(find.text('إعادة النشر').last);
      await settle(tester);
      expect(<Object>[
        door.renewed,
        find.text('أُرسل إعلانك للمراجعة، وسيُعرض بعد اعتماده').evaluate().length,
        find.text('قيد المراجعة').evaluate().length,
        find.text('إعادة النشر').evaluate().length,
        mine.reads,
      ], <Object>[
        <String>['ad1'], 1, 1, 0, 1,
      ]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets(
        'not_renewable — renewed from another device — is said in the shared '
        'table\'s sentence, and the list is read again (R22-W13-2a-1)',
        (WidgetTester tester) async {
      final _Door door = _Door()
        ..refuse = const ApiException(409, 'conflict',
            extra: <String, dynamic>{'reason': 'not_renewable'});
      final _Mine mine = _Mine(<SponsoredAd>[ended()]);
      await pumpApi(tester, door, mine);
      mine.ads = <SponsoredAd>[_ad()];
      await renew(tester);
      expect(<Object>[
        find.text('هذا الإعلان أُرسل للمراجعة أو لم تنتهِ مدته بعد').evaluate().length,
        mine.reads,
        find.text('قيد المراجعة').evaluate().length,
        find.text('انتهت المدة').evaluate().length,
      ], <Object>[1, 2, 1, 0]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets(
        'a 404 — withdrawn from another device — says it is gone, and the '
        'list is read again', (WidgetTester tester) async {
      final _Door door = _Door()..refuse = const ApiException(404, 'not_found');
      final _Mine mine = _Mine(<SponsoredAd>[ended()]);
      await pumpApi(tester, door, mine);
      mine.ads = <SponsoredAd>[];
      await renew(tester);
      expect(<Object>[
        find.text('لم يعد هذا الإعلان موجودًا').evaluate().length,
        mine.reads,
        find.text('أنشئ إعلانك الأول').evaluate().length,
      ], <Object>[1, 2, 1]);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets(
        'a 503 is said in the API\'s words, and the list is left as it is',
        (WidgetTester tester) async {
      final _Door door = _Door()..refuse = const ApiException(503, 'unavailable');
      final _Mine mine = _Mine(<SponsoredAd>[ended()]);
      await pumpApi(tester, door, mine);
      await renew(tester);
      expect(<Object>[
        find.text(kApiMessages['unavailable']!).evaluate().length,
        mine.reads,
        find.text('انتهت المدة').evaluate().length,
      ], <Object>[1, 1, 1]);
      await tester.pump(const Duration(seconds: 5));
    });
  });
}

/// The API's renewal door, as the page reaches it through the cubit.
class _Door implements SponsoredAdsWrites {
  ApiException? refuse;
  final List<String> renewed = <String>[];
  @override
  bool get renewsByDoor => true;
  @override
  Future<void> renew(String id) async {
    if (refuse != null) throw refuse!;
    renewed.add(id);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// I8: what the server holds now — a test moves it to stand for the row moving.
class _Mine implements SponsoredAdsOwnerReads {
  _Mine(this.ads);
  List<SponsoredAd> ads;
  int reads = 0;
  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone,
      {PageCursor? startAfter, int? limit}) async {
    reads++;
    return SponsoredAdsPage(
        ads: <SponsoredAd>[...ads], cursor: null, exhausted: true);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
