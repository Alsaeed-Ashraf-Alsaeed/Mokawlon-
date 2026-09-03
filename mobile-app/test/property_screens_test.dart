import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/properties_admin_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';

/// The property screens, rendered at the 400x800 design size with seeded
/// cubits — the same discipline as `sponsored_screens_test.dart`, plus one
/// check nothing else can make: the five-step form must lay out without
/// overflow for the *widest* type in the catalogue, because step three is
/// generated and nobody hand-checked forty variants.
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

Property _property({
  String id = 'p1',
  String title = 'شقة 3 غرف حي النرجس',
  PropertyStatus status = PropertyStatus.pending,
  String reviewNote = '',
  PropertyOfferType offerType = PropertyOfferType.sale,
  bool isActive = true,
}) {
  return Property(
    id: id,
    title: title,
    description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
    ownerPhone: _author,
    ownerName: 'السعيد',
    date: '2026-08-31 10:00:00.000000',
    propertyType: 'apartment',
    offerType: offerType,
    city: 'الرياض',
    district: 'النرجس',
    area: 180,
    price: 850000,
    specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد'},
    adLicenseNumber: '7200012345',
    adLicenseExpiry: '2999-01-01 00:00:00.000000',
    expiresAt: '2999-01-01 00:00:00.000000',
    status: status,
    reviewNote: reviewNote,
    isActive: isActive,
  );
}

UserModel _user() => UserModel(
      name: 'السعيد',
      location: 'الرياض',
      date: '',
      serial: '',
      services: <dynamic>[],
      comments: <dynamic>[],
      phone: _author,
      stars: '',
      wasCustomer: true,
      jobsDone: <dynamic>[],
      assessments: <dynamic>[],
      imageUrl: '',
      hourlyRate: '',
      goods: <dynamic>[],
      projects: <dynamic>[],
      aboutMe: '',
    );

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('PropertyCard', () {
    testWidgets('renders the REGA licence line and the price', (tester) async {
      await _pump(
        tester,
        Center(
          child: SizedBox(
            width: 380,
            child: PropertyCard(property: _property(), onTap: () {}),
          ),
        ),
      );
      expect(find.textContaining('ترخيص الإعلان'), findsOneWidget);
      expect(find.textContaining('850,000'), findsOneWidget);
      expect(find.textContaining('النرجس'), findsWidgets);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a wanted post with no photos or licence still lays out',
        (tester) async {
      final Property wanted = _property(
        offerType: PropertyOfferType.wantedRent,
      )
        ..images.clear()
        ..adLicenseNumber = ''
        ..price = 0;
      await _pump(
        tester,
        Center(
          child: SizedBox(
            width: 380,
            child: PropertyCard(property: wanted, onTap: () {}),
          ),
        ),
      );
      // No licence line, and the unstated price reads as على السوم.
      expect(find.textContaining('ترخيص الإعلان'), findsNothing);
      expect(find.text('على السوم'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('the five-step form', () {
    Future<PropertiesCubit> pumpForm(WidgetTester tester) async {
      userPhone = _author;
      isGuestUser = false;
      final PropertiesCubit properties = PropertiesCubit();
      final UsersCubit users = UsersCubit();
      properties.bind(_author);
      addTearDown(properties.close);
      addTearDown(users.close);
      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: PropertyFormPage(user: _user(), cubit: users),
        ),
      );
      await tester.pump();
      return properties;
    }

    testWidgets('step one shows the groups and refuses to advance untyped',
        (tester) async {
      await pumpForm(tester);
      expect(find.text('التصنيف'), findsOneWidget);
      expect(find.text('سكني'), findsWidgets);
      await tester.tap(find.text('التالي'));
      await tester.pump();
      expect(find.text('اختر نوع العقار'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
        'the specs step lays out the WIDEST catalogue form without overflow',
        (tester) async {
      // The villa asks the most questions of any type. If this fits at the
      // design size, every generated form does.
      await pumpForm(tester);
      await tester.tap(find.text('فيلا'));
      await tester.pump();
      await tester.tap(find.text('للبيع').first);
      await tester.pump();
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      // Step 2 (location): the city is prefilled from the account's own —
      // 'الرياض' in the factory — so the gate passes straight through.
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('مواصفات فيلا'), findsOneWidget);
      // Scroll to the bottom of the generated list: overflow throws here.
      await tester.drag(find.byType(ListView).last, const Offset(0, -4000));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });

  group('عقاراتي', () {
    testWidgets('shows the rejection reason and the renew warning',
        (tester) async {
      userPhone = _author;
      isGuestUser = false;
      final PropertiesCubit properties = PropertiesCubit();
      final UsersCubit users = UsersCubit();
      properties.bind(_author);
      addTearDown(properties.close);
      addTearDown(users.close);
      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MyPropertiesPage(user: _user()),
        ),
      );
      await tester.pump();
      properties.emit(PropertiesMineState(
        properties: <Property>[
          _property(
            status: PropertyStatus.rejected,
            reviewNote: 'رقم ترخيص الإعلان مفقود أو غير صحيح',
          ),
        ],
        completed: true,
      ));
      await tester.pump();
      await tester.pump();
      expect(find.textContaining('سبب الرفض'), findsOneWidget);
      expect(find.textContaining('رقم ترخيص الإعلان'), findsWidgets);
      expect(tester.takeException(), isNull);
    });
  });

  group('the admin queue', () {
    testWidgets('renders a pending listing with the compliance facts',
        (tester) async {
      userPhone = _admin;
      isGuestUser = false;
      final PropertiesCubit properties = PropertiesCubit();
      final UsersCubit users = UsersCubit();
      properties.bind(_admin);
      addTearDown(properties.close);
      addTearDown(users.close);
      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: const PropertiesAdminPage(),
        ),
      );
      await tester.pump();
      properties.emit(PropertiesAdminState(
        properties: <Property>[_property()],
        filter: PropertyFilter.pending,
        completed: true,
      ));
      await tester.pump();
      await tester.pump();
      expect(find.text('اعتماد ونشر'), findsOneWidget);
      expect(find.text('رفض'), findsOneWidget);
      expect(find.textContaining('الترخيص: 7200012345'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a lapsed licence is flagged in red before approval',
        (tester) async {
      userPhone = _admin;
      isGuestUser = false;
      final PropertiesCubit properties = PropertiesCubit();
      final UsersCubit users = UsersCubit();
      properties.bind(_admin);
      addTearDown(properties.close);
      addTearDown(users.close);
      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: const PropertiesAdminPage(),
        ),
      );
      await tester.pump();
      final Property lapsed = _property()
        ..adLicenseExpiry = '2020-01-01 00:00:00.000000';
      properties.emit(PropertiesAdminState(
        properties: <Property>[lapsed],
        filter: PropertyFilter.pending,
        completed: true,
      ));
      await tester.pump();
      await tester.pump();
      expect(find.textContaining('ترخيص الإعلان منتهٍ'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
