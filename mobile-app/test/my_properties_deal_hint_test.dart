// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY DEAL IN «عقاراتي» (A-1; owner, 10 Nov 2026: the publisher is told that closing the deal in the chat is what earns a
// rating): the one line under an ad a buyer or tenant can still take, none under the others (paused, closed, run out, waiting for
// review, a «مطلوب» post), and the tip that comes once, until «فهمت», and not again.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/widgets/properties/deal_hint.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

const String _past = '2000-01-01 00:00:00.000000';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

Property _p(
  String id, {
  bool isActive = true,
  PropertyDealStatus deal = PropertyDealStatus.available,
  PropertyOfferType offer = PropertyOfferType.sale,
  PropertyStatus status = PropertyStatus.approved,
  String licence = '2999-01-01',
  String? expiresAt,
}) =>
    Property(
      id: id, title: 'عقار $id', description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.', ownerPhone: _seller, ownerName: 'السعيد',
      date: '2026-08-31 10:00:00.000000', propertyType: 'apartment', city: 'الرياض', district: 'النرجس', area: 180, price: 850000,
      adLicenseNumber: '7200012345', adLicenseExpiry: licence, expiresAt: expiresAt ?? _future, status: status, dealStatus: deal,
      isActive: isActive, offerType: offer,
    );

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Owner implements PropertiesOwnerReads {
  _Owner(this.mine);

  final List<Property> mine;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async =>
      PropertiesPage(properties: <Property>[...mine], cursor: null, exhausted: true);

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

Future<void> _open(WidgetTester tester, List<Property> mine, {double width = 400, double textScale = 1}) async {
  userPhone = _seller;
  isGuestUser = false;
  final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _Writes(), propertiesOwner: _Owner(mine));
  final UsersCubit users = UsersCubit();
  properties.bind(_seller);
  addTearDown(properties.close);
  addTearDown(users.close);
  tester.view.physicalSize = Size(width * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      builder: (BuildContext context, Widget? child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MyPropertiesPage(user: _user()),
        ),
      ),
    ),
  ));
  // The fakes answer at once; the page's spinners never stop, so no pumpAndSettle.
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder _hint = find.byKey(const ValueKey<String>('dealHint'));
final Finder _tip = find.byKey(const ValueKey<String>('dealFirstTip'));

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('which ads carry the hint (showsDealHint)', () {
    test('an ad a buyer or tenant can still take: approved, on, open or reserved, in its run, licence good', () {
      expect(showsDealHint(_p('a')), isTrue);
      expect(showsDealHint(_p('a', deal: PropertyDealStatus.reserved)), isTrue, reason: 'reserved is still on the board');
      expect(showsDealHint(_p('a', offer: PropertyOfferType.yearlyRent)), isTrue);
    });

    test('not one that is paused, closed, run out, licence lapsed, waiting for review or refused', () {
      expect(showsDealHint(_p('a', isActive: false)), isFalse, reason: 'paused');
      expect(showsDealHint(_p('a', deal: PropertyDealStatus.closed)), isFalse, reason: 'closed');
      expect(showsDealHint(_p('a', expiresAt: _past)), isFalse, reason: 'its run is over');
      expect(showsDealHint(_p('a', licence: '2000-01-01')), isFalse, reason: 'its licence lapsed');
      expect(showsDealHint(_p('a', status: PropertyStatus.pending)), isFalse);
      expect(showsDealHint(_p('a', status: PropertyStatus.rejected)), isFalse);
    });

    test('and not a «مطلوب» post, which has no deal and no rating', () {
      expect(showsDealHint(_p('a', offer: PropertyOfferType.wantedBuy)), isFalse);
      expect(showsDealHint(_p('a', offer: PropertyOfferType.wantedRent)), isFalse);
    });
  });

  group('drawn in «عقاراتي»', () {
    testWidgets('THE HINT is under the ads that can be taken, once each, and under no other', (WidgetTester tester) async {
      await _open(tester, <Property>[
        _p('a'),
        _p('b', deal: PropertyDealStatus.reserved),
        _p('paused', isActive: false),
        _p('closed', deal: PropertyDealStatus.closed),
        _p('wanted', offer: PropertyOfferType.wantedBuy),
        _p('pending', status: PropertyStatus.pending),
      ]);
      expect(_hint, findsNWidgets(2), reason: 'the open one and the reserved one');
      expect(find.text('تم الاتفاق؟ أغلق الإعلان من محادثة المهتم لتحصل على تقييم'), findsNWidgets(2));
    });

    testWidgets('no ad can be taken: no hint and no tip, though the tip was never seen', (WidgetTester tester) async {
      await _open(tester, <Property>[_p('paused', isActive: false), _p('closed', deal: PropertyDealStatus.closed)]);
      expect(_hint, findsNothing);
      expect(_tip, findsNothing);
    });

    testWidgets('THE TIP comes first, once: «فهمت» puts it away, and it is not there when «عقاراتي» is opened again', (WidgetTester tester) async {
      await _open(tester, <Property>[_p('a')]);
      expect(_tip, findsOneWidget);
      expect(find.text('أغلق إعلانك عند الاتفاق لتحصل على تقييم يرفع ثقة المهتمين'), findsOneWidget);
      expect(tester.getTopLeft(_tip).dy, lessThan(tester.getTopLeft(_hint).dy), reason: 'above the list');

      await tester.tap(find.byKey(const ValueKey<String>('dealFirstTipOk')));
      await tester.pump();
      expect(_tip, findsNothing);
      expect(_hint, findsOneWidget, reason: 'the line under the ad stays: it is not the tip');
      expect((await SharedPreferences.getInstance()).getBool(kDealTipSeenKey), isTrue, reason: 'remembered on the device');

      await tester.pumpWidget(const SizedBox());
      await _open(tester, <Property>[_p('a')]);
      expect(_tip, findsNothing, reason: 'seen before');
    });

    testWidgets('«فهمت» puts the tip away and leaves the list where the owner had scrolled it', (WidgetTester tester) async {
      await _open(tester, <Property>[for (int i = 0; i < 14; i++) _p('p$i')]);
      expect(_tip, findsOneWidget);
      await tester.drag(find.byType(Scrollable).first, const Offset(0, -1200));
      await tester.pump(const Duration(milliseconds: 400));
      final double scrolled = tester.state<ScrollableState>(find.byType(Scrollable).first).position.pixels;
      expect(scrolled, greaterThan(200), reason: 'the premise: the list was scrolled down');
      await tester.tap(find.byKey(const ValueKey<String>('dealFirstTipOk')));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(_tip, findsNothing);
      expect(tester.state<ScrollableState>(find.byType(Scrollable).first).position.pixels, scrolled,
          reason: 'the tip going away rebuilt the list and threw it back to the top');
    });

    testWidgets('a tip seen on an earlier day is not drawn', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{kDealTipSeenKey: true});
      await _open(tester, <Property>[_p('a')]);
      expect(_tip, findsNothing);
      expect(_hint, findsOneWidget);
    });

    testWidgets('A PHONE\'S WIDTH at a large text size: nothing overflows, the tip\'s button is reachable', (WidgetTester tester) async {
      await _open(tester, <Property>[_p('a'), _p('b')], width: 320, textScale: 1.6);
      expect(tester.takeException(), isNull);
      expect(find.byKey(const ValueKey<String>('dealFirstTipOk')), findsOneWidget);
      expect(_hint, findsNWidgets(2));
    });
  });
}
