import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'sponsored_chat_support.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

// The author's screens, which only exist once there is data, rendered with data.
//
// These are surfaces a screenshot run could not reach: they sat behind the
// modal commission pledge until the owner removed it (24 Oct 2026). Everything
// here is the same widget tree the app builds, driven from a seeded cubit
// state rather than from the API.
//
// What they are actually checking is that the *distinctions* survive to the
// screen. An ad can fail to be showing for four different reasons — refused,
// paused, expired, still in review — and every one of them looks identical
// from the home feed. If this app tells an author "منشور" for an ad nobody can
// see, the feature has failed at the only job its status field has.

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
  String publisherName = 'السعيد',
  String price = '5000',
}) {
  return SponsoredAd(
    id: id,
    title: title,
    details: 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات.',
    publisherPhone: _author,
    publisherName: publisherName,
    location: 'الرياض',
    price: price,
    status: status,
    reviewNote: reviewNote,
    isActive: isActive,
    expiresAt: expiresAt,
    views: views,
    date: '2026-08-31 10:00:00.000000',
  );
}

void main() {
  // `userPhone` and `isGuestUser` are app-wide globals that these screens read
  // to decide whose ad this is. Restored after every test so one case cannot
  // leak an identity into the next.
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('the ad detail page', () {
    Future<void> pumpAd(WidgetTester tester, SponsoredAd ad,
        {required String viewer, UsersCubit? signedIn}) async {
      userPhone = viewer;
      isGuestUser = false;
      final SponsoredCubit sponsored = SponsoredCubit();
      final UsersCubit users = signedIn ?? UsersCubit();
      sponsored.bind(viewer);
      addTearDown(sponsored.close);
      addTearDown(users.close);

      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: openChatCubit()),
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

    testWidgets('names the advertiser by their display name, and «أحد المستخدمين» only for an account that set none (pathwalk item 37)',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved), viewer: '+966500000009');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('adPublisherName'))).data, 'السعيد');
      expect(find.text('المعلن:'), findsOneWidget);
      expect(find.text('أحد المستخدمين'), findsNothing);
      // A page pumped again in the same tree keeps its State (and the advert it was handed): clear it first.
      await tester.pumpWidget(const SizedBox.shrink());
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved, publisherName: '   '), viewer: '+966500000009');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('adPublisherName'))).data, 'أحد المستخدمين');
    });

    testWidgets('says the price as the app\'s other prices do — grouped digits and «ريال» — and leaves the author\'s own words alone (pathwalk item 38)',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved, price: '25'), viewer: '+966500000009');
      expect(find.text('25 ريال'), findsOneWidget);
      expect(find.text('25'), findsNothing, reason: 'the bare number is what the walk read');
      await tester.pumpWidget(const SizedBox.shrink());
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved, price: '1250000'), viewer: '+966500000009');
      expect(find.text('1,250,000 ريال'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved, price: 'حسب الاتفاق'), viewer: '+966500000009');
      expect(find.text('حسب الاتفاق'), findsOneWidget);
      expect(find.textContaining('ريال'), findsNothing);
    });

    testWidgets('the share line says the price as the page does — «السعر: 25 ريال» — and the author\'s own words as typed (pathwalk item 38)',
        (WidgetTester tester) async {
      final List<String> launched = <String>[];
      const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
        if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}');
        return true;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
      for (final (String typed, String said) in <(String, String)>[('25', 'السعر: 25 ريال'), ('حسب الاتفاق', 'السعر: حسب الاتفاق')]) {
        launched.clear();
        await tester.pumpWidget(const SizedBox.shrink());
        await pumpAd(tester, _ad(status: SponsoredAdStatus.approved, price: typed), viewer: '+966500000009');
        await tester.tap(find.byTooltip('مشاركة الإعلان'));
        for (int i = 0; i < 6; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(launched, hasLength(1), reason: 'the share opened WhatsApp, or nothing below proves anything');
        expect(Uri.parse(launched.single).queryParameters['text'] ?? '', contains(said), reason: "'$typed'");
      }
    });

    for (final (int days, String said) in <(int, String)>[
      (1, 'يوم واحد'), (2, 'يومان'), (5, '5 أيام'), (11, '11 يومًا'), (30, '30 يومًا'),
    ]) {
      testWidgets('the author\'s own page counts the days left in Arabic: $days → «$said»', (WidgetTester tester) async {
        await pumpAd(
          tester,
          _ad(status: SponsoredAdStatus.approved, expiresAt: DateTime.now().add(Duration(days: days)).toString()),
          viewer: _author,
        );
        expect(find.text('هذا إعلانك، وهو معروض الآن. متبقٍ $said.'), findsOneWidget);
      });
    }

    testWidgets('the author\'s own page, with no end date, says it is shown between the listings (the owner, 27 Nov 2026), not on the home page',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved, expiresAt: ''), viewer: _author);
      expect(find.text('هذا إعلانك، وهو معروض الآن بين العقارات والمشاريع والمنتجات.'), findsOneWidget);
      expect(find.textContaining('الصفحة الرئيسية'), findsNothing);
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

    testWidgets('a reader is not offered delete — nor, yet, report or block: O1 and M2 name the author by account, which an advert does not carry',
        (WidgetTester tester) async {
      // Guideline 1.2: an ad is user-written text placed above every feed, so
      // it owes the same controls every other public surface has. OUTSTANDING
      // (rev22, 27 Oct): O1 needs `reportedUserId`, and an advert names no
      // account (owner, 27 Oct). When O1 takes an advert by its id, this flips.
      await pumpAd(tester, _ad(status: SponsoredAdStatus.approved),
          viewer: '+966500000009');
      expect(find.byIcon(Icons.delete_outline), findsNothing);
      expect(find.byIcon(Icons.more_vert), findsNothing,
          reason: 'OUTSTANDING 1.2: the menu hides itself with no account to name');
    });

    // The menu hands the dialog and the toast the name the ad page gives it. «حظر أحد المستخدمين» is not a title: with no name the page gives
    // the menu none, and the menu says «حظر هذا الحساب» / «تم حظر هذا الحساب» as it does on every page that names nobody (M review F4).
    for (final (String name, String dialog, String toast) in <(String, String, String)>[
      ('مؤسسة النور', 'حظر \u2068مؤسسة النور\u2069', 'تم حظر \u2068مؤسسة النور\u2069'),
      ('  مؤسسة النور ', 'حظر \u2068مؤسسة النور\u2069', 'تم حظر \u2068مؤسسة النور\u2069'),
      ('', 'حظر هذا الحساب', 'تم حظر هذا الحساب'),
      ('   ', 'حظر هذا الحساب', 'تم حظر هذا الحساب'),
    ]) {
      testWidgets("blocking the advertiser named '$name': the dialog says «$dialog» and the toast «$toast»", (WidgetTester tester) async {
        const String viewer = '+966500000009';
        SharedPreferences.setMockInitialValues(<String, Object>{});
        BlockedUsers.instance.remoteForTesting = _BlockRemote();
        BlockedUsers.instance.clearInMemory();
        addTearDown(() {
          BlockedUsers.instance.remoteForTesting = null;
          BlockedUsers.instance.clearInMemory();
        });
        await BlockedUsers.instance.load(owner: viewer);
        final UsersCubit signedIn = UsersCubit()
          ..currentUserModel = UserModel(
            name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
            comments: <dynamic>[], phone: viewer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
            assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
            apiId: '00000000-0000-4000-8000-0000000000aa',
          );
        await pumpAd(tester, _ad(id: '00000000-0000-4000-8000-0000000000bb', status: SponsoredAdStatus.approved, publisherName: name),
            viewer: viewer, signedIn: signedIn);
        await tester.tap(find.byIcon(Icons.more_vert));
        await tester.pumpAndSettle();
        await tester.tap(find.text('حظر هذا الحساب'));
        await tester.pumpAndSettle();
        expect(find.widgetWithText(AlertDialog, dialog), findsOneWidget);
        await tester.tap(find.text('حظر'));
        await tester.pumpAndSettle();
        expect(find.text(toast), findsOneWidget);
        await tester.pump(const Duration(seconds: 5)); // the toast, gone
      });
    }

    testWidgets('the author is offered delete, not report on themselves',
        (WidgetTester tester) async {
      await pumpAd(tester, _ad(), viewer: _author);
      expect(find.byIcon(Icons.delete_outline), findsOneWidget);
      expect(find.byIcon(Icons.more_vert), findsNothing);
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
            BlocProvider<ChatCubit>.value(value: openChatCubit()),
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
      expect(find.textContaining('متبقٍ 9 أيام'), findsOneWidget);
    });

    for (final (int days, String said) in <(int, String)>[
      (1, 'يوم واحد'), (2, 'يومان'), (5, '5 أيام'), (11, '11 يومًا'), (30, '30 يومًا'),
    ]) {
      testWidgets('«إعلاناتي» counts the days left in Arabic — «معروض · متبقٍ $said» for $days (pathwalk item 39: it read «30 يوم»)',
          (WidgetTester tester) async {
        await pumpMine(tester, <SponsoredAd>[
          _ad(status: SponsoredAdStatus.approved, expiresAt: DateTime.now().add(Duration(days: days)).toString()),
        ]);
        expect(find.text('معروض · متبقٍ $said'), findsOneWidget);
      });
    }

    testWidgets('the card says the advertiser\'s name and the price in riyals (pathwalk items 37 and 38)', (WidgetTester tester) async {
      await pumpMine(tester, <SponsoredAd>[_ad(status: SponsoredAdStatus.approved, price: '25')]);
      expect(find.descendant(of: find.byType(SponsoredAdCard), matching: find.text('السعيد')), findsOneWidget);
      expect(find.descendant(of: find.byType(SponsoredAdCard), matching: find.text('25 ريال')), findsOneWidget);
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
      // every sponsored surface at the owner's request. The placement is between the listings of the three boards, not
      // the home page (the owner, 27 Nov 2026, «2-appproved»).
      expect(find.textContaining('الإعلان الممول يظهر لكل المستخدمين بين العقارات والمشاريع والمنتجات.'), findsOneWidget);
      expect(find.textContaining('الصفحة الرئيسية'), findsNothing);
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
            BlocProvider<ChatCubit>.value(value: openChatCubit()),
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
      // The run is the moderator's to choose at his approval (pathwalk item 39), so the question promises no number of days.
      expect(find.textContaining('وبعد اعتماده يُعرض للمدة التي يحددها المشرف'), findsOneWidget);
      expect(find.textContaining('30 يومًا'), findsNothing);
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

/// The block list's server, as far as blocking an advertiser by the advert asks it.
class _BlockRemote implements BlockedRemote {
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => <BlockedAccount>[];

  @override
  Future<String> blockByContent(ContentRef content) async => '00000000-0000-4000-8000-0000000000cc';

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
