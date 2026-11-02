import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/session/signed_in.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/properties_admin_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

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
  String propertyType = 'apartment',
  double? lat,
  double? lng,
  bool isActive = true,
  Map<String, dynamic>? specs,
}) {
  return Property(
    id: id,
    title: title,
    description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
    ownerPhone: _author,
    ownerName: 'السعيد',
    date: '2026-08-31 10:00:00.000000',
    propertyType: propertyType,
    offerType: offerType,
    lat: lat,
    lng: lng,
    city: 'الرياض',
    district: 'النرجس',
    area: 180,
    price: 850000,
    specs: specs ?? <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد'},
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

    testWidgets('a lapsed licence is not drawn with the verified mark — the surfaces that show a lapsed advert say the lapse (rev22, Q-N5)', (tester) async {
      for (final (String expiry, int lines) in <(String, int)>[('2020-01-01 00:00:00.000000', 0), ('2099-12-31 00:00:00.000000', 1)]) {
        await _pump(
          tester,
          Center(
            child: SizedBox(
              width: 380,
              child: PropertyCard(property: _property()..adLicenseExpiry = expiry, onTap: () {}),
            ),
          ),
        );
        expect(<int>[find.textContaining('ترخيص الإعلان: 7200012345').evaluate().length, find.byIcon(Icons.verified_outlined).evaluate().length],
            <int>[lines, lines], reason: expiry);
      }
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
    Future<PropertiesCubit> pumpForm(
      WidgetTester tester, {
      Property? existing,
      PropertiesWrites? writes,
    }) async {
      userPhone = _author;
      isGuestUser = false;
      final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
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
          child: PropertyFormPage(
            user: _user(),
            cubit: users,
            existing: existing,
          ),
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

    testWidgets('the location step refuses to advance without a map pin',
        (tester) async {
      // A listing with no pin publishes everywhere except the map — the one
      // place buyers browse — and nothing used to say so. The city being
      // valid is no longer enough.
      await pumpForm(tester);
      await tester.tap(find.text('شقة').first);
      await tester.pump();
      await tester.tap(find.text('للبيع').first);
      await tester.pump();
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();

      // Step 1 is the location step: the city is prefilled from the account's
      // own — 'الرياض' — so the only thing left to refuse on is the pin.
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('حدد موقع العقار على الخريطة'), findsWidgets);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
        'the specs step lays out the WIDEST catalogue form without overflow',
        (tester) async {
      // The villa asks the most questions of any type. If this fits at the
      // design size, every generated form does.
      // Opened on an existing villa, which is the only way past the location
      // step in a widget test: that step now requires a map pin, and the two
      // ways to set one — the Mapbox search and [PinMap] — are a network call
      // and a platform view. The pin comes from the fixture instead. Step 3
      // is generated from the type either way, which is what this asserts.
      await pumpForm(
        tester,
        existing: _property(
          propertyType: 'villa',
          lat: 24.83,
          lng: 46.65,
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('التالي'));
      await tester.pumpAndSettle();
      expect(find.textContaining('مواصفات فيلا'), findsOneWidget);
      // Scroll to the bottom of the generated list: overflow throws here.
      await tester.drag(find.byType(ListView).last, const Offset(0, -4000));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });

  group('the contact number, on the last step', () {
    // A wanted advert passes the photo floor, so a widget test reaches the
    // last step without a picture; the pin comes from the fixture.
    Future<void> lastStep(WidgetTester tester, {PropertiesWrites? writes}) async {
      userPhone = _author;
      isGuestUser = false;
      final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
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
          child: PropertyFormPage(
            user: _user(),
            cubit: users,
            existing: _property(
              offerType: PropertyOfferType.wantedBuy,
              lat: 24.83,
              lng: 46.65,
              specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      for (int step = 0; step < 4; step++) {
        await tester.tap(find.text('التالي'));
        await tester.pumpAndSettle();
      }
      expect(find.text('عنوان الإعلان'), findsOneWidget, reason: 'the last step, or nothing below proves anything');
      await tester.scrollUntilVisible(find.text('رقم التواصل'), 200,
          scrollable: find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first);
      await tester.pumpAndSettle();
    }

    testWidgets("promises the advertiser's own number for an empty one only where the store dials it",
        (tester) async {
      await lastStep(tester);
      expect(find.text('اختياري — اتركه فارغًا لاستخدام رقم حسابك'), findsOneWidget);
      expect(find.text(_author), findsOneWidget, reason: 'the account number as the hint');
    });

    testWidgets('on the new backend says what an empty one does — «مراسلة» alone, no call and no WhatsApp — and names no account number',
        (tester) async {
      await lastStep(tester, writes: _NewBackend());
      expect(find.text('رقم التواصل'), findsOneWidget);
      expect(find.text('اختياري — بدونه لا يظهر في الإعلان إلا زر المراسلة'), findsOneWidget);
      expect(find.textContaining('اتركه فارغًا لاستخدام'), findsNothing);
      expect(find.text(_author), findsNothing);
    });

    // R22-P45-3: a save that fails says whose failure it was — Firestore offline as no connection, Firestore's
    // refusal as the listing form says it, the API's 503 as the API says it (the control). The form read the cubit's
    // token in the API's table alone, and the cubit gave Firestore's code bare: offline read as the API's 503,
    // a refusal as the form's general line.
    for (final MapEntry<Object, String> arm in <Object, String>{
      FirebaseException(plugin: 'cloud_firestore', code: 'unavailable'): 'لا يوجد اتصال بالإنترنت، حاول مرة أخرى',
      FirebaseException(plugin: 'cloud_firestore', code: 'permission-denied'): 'رُفض الحفظ — تأكد من اكتمال الحقول المطلوبة',
      const ApiException(503, 'unavailable'): 'الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا',
    }.entries) {
      testWidgets('an edit that fails with ${arm.key} says «${arm.value}»', (tester) async {
        // Signed in: the form refuses to send without a session.
        final String? Function() session = SignedIn.firebasePhone;
        SignedIn.firebasePhone = () => _author;
        addTearDown(() => SignedIn.firebasePhone = session);
        final _Refusing writes = _Refusing(arm.key);
        await lastStep(tester, writes: writes);
        await tester.tap(find.text('إعادة الإرسال للمراجعة'));
        await tester.pumpAndSettle();
        expect(writes.asked, 1, reason: 'the edit reached the store, or nothing below proves anything');
        expect(find.text(arm.value, skipOffstage: false), findsOneWidget);
      });
    }

    // R22-W13-1: an edit says what became of it. The store answers the status it left the advertisement in — kept when the
    // save changed nothing (0347) — and the form says that, where it said «تم إرسال إعلانك العقاري للمراجعة» whatever the answer.
    for (final MapEntry<String, String> arm in <String, String>{
      'approved': 'لم يتغيّر شيء في الإعلان، فبقي كما كان',
      'rejected': 'لم يتغيّر شيء في الإعلان، فبقي كما كان',
      'pending': 'تم إرسال التعديل للمراجعة',
    }.entries) {
      testWidgets('an edit the store answers «${arm.key}» says «${arm.value}»', (tester) async {
        final String? Function() session = SignedIn.firebasePhone;
        SignedIn.firebasePhone = () => _author;
        addTearDown(() => SignedIn.firebasePhone = session);
        SharedPreferences.setMockInitialValues(<String, Object>{}); // the draft the form clears on a send
        final _Answering writes = _Answering(PropertyStatus.values.byName(arm.key));
        await lastStep(tester, writes: writes);
        await tester.tap(find.text('إعادة الإرسال للمراجعة'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500)); // the draft cleared, the toast in
        expect(writes.asked, 1, reason: 'the edit reached the store, or nothing below proves anything');
        expect(<int>[
          find.text(arm.value).evaluate().length,
          find.text('تم إرسال إعلانك العقاري للمراجعة').evaluate().length,
        ], <int>[1, 0]);
        await tester.pump(const Duration(seconds: 5)); // the toast, gone
      });
    }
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

/// The new backend's writes, as the form asks them: an advertisement without a contact number shows none.
/// A store whose every edit is answered with [answer].
class _Answering implements PropertiesWrites {
  _Answering(this.answer);

  final PropertyStatus answer;
  int asked = 0;

  @override
  bool get showsAccountPhoneWithoutContact => true;

  @override
  bool get moderatorsAreTold => true;

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    asked++;
    return answer;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A store whose every edit fails with [failure].
class _Refusing implements PropertiesWrites {
  _Refusing(this.failure);

  final Object failure;
  int asked = 0;

  @override
  bool get showsAccountPhoneWithoutContact => true;

  @override
  bool get moderatorsAreTold => false;

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    asked++;
    throw failure;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _NewBackend implements PropertiesWrites {
  @override
  bool get showsAccountPhoneWithoutContact => false;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
