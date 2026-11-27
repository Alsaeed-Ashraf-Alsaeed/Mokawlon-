// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE HOME SCREEN READS NO ADVERT AT LAUNCH (the owner, 27 Nov 2026, first-hand: «add should not be on the top of the home
// page, ads should be with every listing page»). The group of adverts is the boards' to read, when one opens; the shell
// only BINDS the app-wide cubit to whoever is signed in (a guest as ''), as it always did. Before the adverts moved, the
// shell's `initState` asked for the strip, a read on every cold start for every user, so a line put back there would show
// nothing on screen and still cost a read each launch: this is the test that sees it. `board_ads_pages_test.dart` holds
// the feed's own pull and poll; this one holds the shell.
import 'dart:async';

import 'package:firebase_core/firebase_core.dart' show FirebaseException;
import 'package:flutter/foundation.dart' show DebugPrintCallback, debugPrint;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/home_page.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160053';

/// The adverts the app is asked for: counted, and live, so a read that should not happen would also draw something.
class _Ads implements SponsoredAdsReads {
  int strips = 0;

  @override
  Future<SponsoredAdsPage> fetchStrip() async {
    strips++;
    return SponsoredAdsPage(
      ads: <SponsoredAd>[
        SponsoredAd(
          id: 'a0',
          title: 'إعلان',
          details: 'تفاصيل',
          publisherPhone: '',
          publisherName: 'معلن',
          date: '2026-11-01 10:00:00.000',
          status: SponsoredAdStatus.approved,
          expiresAt: '2999-01-01 00:00:00.000000',
        ),
      ],
      cursor: null,
      exhausted: true,
    );
  }

  @override
  Future<SponsoredAd?> fetchById(String id) async => null;
}

/// The account the shell is drawn for, its reads answering nothing so none leaves the test.
class _Me extends UsersCubit {
  @override
  Future<UserModel?> getCurrentUserData(dynamic phone) async => currentUserModel;

  @override
  Future paginateAllAskedServices({
    AskedServiceFilter? filter,
    List<String>? trades,
    PostedSince? since,
    bool reset = false,
    int atLeast = 0,
  }) async {}

  @override
  Future paginateAllWorkersByRatings(bool? reset) async {}

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {}
}

void main() {
  late bool wasGuest;
  late String? wasPhone;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _phone;
  });

  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  /// Draws the shell, lets it settle on the home tab, and hands back the app-wide cubit and its reads. The shell binds push on
  /// open, and Firebase is not started here: its refusal (core/no-app) is raised by a future nobody awaits, and is the one
  /// thing allowed to escape (as in home_projects_board_test.dart).
  Future<(SponsoredCubit, _Ads)> shell(WidgetTester tester) async {
    final _Ads ads = _Ads();
    final SponsoredCubit sponsored = SponsoredCubit()..adsReads = ads;
    final _Me me = _Me();
    final DebugPrintCallback wasDebugPrint = debugPrint;
    debugPrint = (String? message, {int? wrapWidth}) {};
    final List<Object> escaped = <Object>[];
    bool ran = false;
    try {
      await runZonedGuarded<Future<void>>(() async {
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[
              BlocProvider<UsersCubit>.value(value: me),
              BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
              BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
              BlocProvider<SponsoredCubit>.value(value: sponsored),
              BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
              BlocProvider<ListingsCubit>(create: (_) => ListingsCubit()),
            ],
            child: MaterialApp(
              navigatorKey: PushService.instance.navigatorKey,
              home: HomePage(phone: isGuestUser ? '' : _phone),
            ),
          ),
        ));
        // The first frames, the post-frame reads, and a few seconds of whatever else the shell starts.
        await tester.pump(const Duration(milliseconds: 500));
        await tester.pump(const Duration(seconds: 3));
        ran = true;
      }, (Object e, StackTrace _) => escaped.add(e));
      expect(escaped.every((Object e) => e is FirebaseException), isTrue, reason: 'only the push binding\'s refusal may escape: $escaped');
      expect(ran, isTrue, reason: 'the shell never settled; what escaped: $escaped');
    } finally {
      debugPrint = wasDebugPrint;
    }
    addTearDown(() async {
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(milliseconds: 100));
      await me.close();
      await sponsored.close();
    });
    return (sponsored, ads);
  }

  testWidgets('A SIGNED-IN HOME: no advert is read at launch, none is drawn, and the app-wide cubit is bound to the account',
      (WidgetTester tester) async {
    final (SponsoredCubit sponsored, _Ads ads) = await shell(tester);
    expect(find.byType(SponsoredAdCard), findsNothing);
    expect(ads.strips, 0, reason: 'the boards read the group when one opens, never the shell at launch');
    expect(sponsored.phone, _phone, reason: 'the shell still binds the cubit (the advert page and «إعلاناتي» read the phone, and the block list is watched)');
  });

  testWidgets('A GUEST\'S HOME: no advert is read at launch either', (WidgetTester tester) async {
    isGuestUser = true;
    final (SponsoredCubit sponsored, _Ads ads) = await shell(tester);
    expect(find.byType(SponsoredAdCard), findsNothing);
    expect(ads.strips, 0);
    expect(sponsored.phone, '', reason: 'a guest is bound as the empty phone');
  });
}
