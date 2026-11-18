// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «إعلاناتي» and an advertisement hidden by its broker's FAL ending (0484; the owner, 18 Nov 2026, first-hand: «hide them
// and tell him and put a status on them hidden till you renew»): the status, the box that says how it comes back, no switch
// to bring it back by hand, and «تحقق من رخصة فال», whose valid check is the renewal; the list then reads again.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart' show PropertiesPage;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/rega/rega_checks.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart' show kFalHiddenStatus;

const String _seller = '+966500000001';

class _Rega extends RegaChecks {
  final List<String> checked = <String>[];

  @override
  Future<AdLicenceCheck> adLicence(
          {required String number, required String propertyType, required String city, String? propertyId}) =>
      throw UnimplementedError();

  @override
  Future<FalView> fal() async => const FalView(number: '1100012345', expiresOn: '2026-11-10', lapsed: true);

  @override
  Future<FalCheck> checkFal(String number) async {
    checked.add(number);
    return const FalCheck(status: 'verified', fal: FalView(number: '1100012345', current: true, expiresOn: '2027-11-10'));
  }
}

class _Mine implements PropertiesOwnerReads {
  _Mine(this.rows);
  final List<Property> rows;
  int reads = 0;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit, String? deal}) async {
    reads++;
    return PropertiesPage(properties: rows, cursor: null, exhausted: true);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Property _ad({bool falHidden = true}) => Property(
      id: 'p1', title: 'شقة للاختبار', description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.', ownerPhone: _seller,
      ownerName: 'السعيد', date: '2026-08-31 10:00:00.000000', propertyType: 'apartment', city: 'الرياض',
      district: 'النرجس', area: 180, price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: '2999-01-01',
      expiresAt: '2999-01-01 00:00:00.000000', status: PropertyStatus.approved, isActive: !falHidden,
      advertiserRole: AdvertiserRole.broker, falHidden: falHidden,
    );

UserModel _user() => UserModel.fromJson(<String, dynamic>{'phone': _seller, 'name': 'السعيد', 'location': 'الرياض'});

void main() {
  late String? wasPhone;
  late bool wasGuest;
  late _Rega rega;
  setUp(() {
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    rega = _Rega();
    RegaChecks.debugOverride = rega;
  });
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    RegaChecks.debugOverride = null;
  });

  Future<_Mine> open(WidgetTester tester, Property ad) async {
    userPhone = _seller;
    isGuestUser = false;
    final _Mine mine = _Mine(<Property>[ad]);
    final PropertiesCubit properties = PropertiesCubit(propertiesOwner: mine);
    final UsersCubit users = UsersCubit();
    properties.bind(_seller);
    addTearDown(properties.close);
    addTearDown(users.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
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
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    if (properties.state is! PropertiesMineState) {
      properties.emit(PropertiesMineState(properties: <Property>[ad], completed: true));
      await tester.pump();
    }
    expect(find.text('شقة للاختبار'), findsOneWidget, reason: 'CONTROL: the row is drawn');
    return mine;
  }

  testWidgets('a FAL-hidden advertisement reads «مخفي حتى تجديد رخصة فال», says how it comes back, and offers no switch',
      (WidgetTester tester) async {
    await open(tester, _ad());
    expect(find.text(kFalHiddenStatus), findsOneWidget);
    expect(find.text(MyPropertiesFalText.hidden), findsOneWidget);
    await tester.tap(find.byTooltip('إجراءات'));
    await tester.pumpAndSettle();
    expect(<int>[find.text('إيقاف مؤقت').evaluate().length, find.text('إعادة التشغيل').evaluate().length], <int>[0, 0],
        reason: 'the server refuses it (fal_hidden) until the renewal');
  });

  testWidgets('one not hidden has no such box', (WidgetTester tester) async {
    await open(tester, _ad(falHidden: false));
    expect(find.text(kFalHiddenStatus), findsNothing);
    expect(find.text(MyPropertiesFalText.hidden), findsNothing);
  });

  testWidgets('«تحقق من رخصة فال»: the FAL card in a sheet; a valid check closes it, says the adverts are back, and the '
      'list reads again', (WidgetTester tester) async {
    final _Mine mine = await open(tester, _ad());
    final int before = mine.reads;
    await tester.tap(find.byKey(const ValueKey<String>('myPropertyFalRenew-p1')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey<String>('falCard')), findsOneWidget);
    expect(find.textContaining('انتهت رخصة فال'), findsWidgets);
    await tester.tap(find.byKey(const ValueKey<String>('falCheck')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    expect(rega.checked, <String>['1100012345'], reason: "the account's own number, as GET /rega/fal gave it");
    expect(find.byKey(const ValueKey<String>('falCard')), findsNothing, reason: 'the sheet stayed open');
    expect(find.text(MyPropertiesFalText.renewed), findsOneWidget);
    expect(mine.reads, greaterThan(before), reason: 'the list did not read again');
    await tester.pump(const Duration(seconds: 5));
  });
}
