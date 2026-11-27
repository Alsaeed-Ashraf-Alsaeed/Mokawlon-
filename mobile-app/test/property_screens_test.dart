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
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The property screens, rendered at the 400x800 design size with seeded
/// cubits — the same discipline as `sponsored_screens_test.dart`, plus one
/// check nothing else can make: the five-step form must lay out without
/// overflow for the *widest* type in the catalogue, because step three is
/// generated and nobody hand-checked forty variants.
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
  String contactPhone = '',
  Map<String, dynamic>? specs,
  bool checked = true,
}) {
  return Property(
    contactPhone: contactPhone,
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
    // Checked at REGA (0484): its edit keeps the check while the number, type and city are its own.
    adLicenceChecked: checked,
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
    testWidgets('renders the licence line as «إعلان موثّق» with the ad licence\'s number (REGA; the owner, 18 Nov 2026), and '
        'the price', (tester) async {
      await _pump(
        tester,
        Center(
          child: SizedBox(
            width: 380,
            child: PropertyCard(property: _property(), onTap: () {}),
          ),
        ),
      );
      // The badge's words (12 Nov 2026) and, since 18 Nov 2026, the number beside them; the literal pins the TEXT.
      expect(kVerifiedAd, 'إعلان موثّق');
      expect(find.text('إعلان موثّق · ترخيص 7200012345'), findsOneWidget);
      expect(find.textContaining('850,000'), findsOneWidget);
      expect(find.textContaining('النرجس'), findsWidgets);
      expect(tester.takeException(), isNull);
    });

    // The owner, 25 Nov 2026, pathwalk F31: «ad should be verified to display it is verified». A licence number nobody checked at
    // REGA (older adverts read «إعلان موثّق» beside the moderator's «✗ ترخيص الإعلان لدى الهيئة») is still SHOWN, as a number.
    testWidgets('F31: a typed licence number with no REGA check reads «ترخيص <number>», with no «موثّق» and no verified mark', (tester) async {
      await _pump(
        tester,
        Center(child: SizedBox(width: 380, child: PropertyCard(property: _property(checked: false), onTap: () {}))),
      );
      expect(find.text('ترخيص 7200012345'), findsOneWidget, reason: 'the number stays on every advert');
      expect(find.textContaining(kVerifiedAd), findsNothing, reason: '«إعلان موثّق» over an advert nobody checked');
      expect(find.byIcon(Icons.verified), findsNothing, reason: 'the verified mark over an advert nobody checked');
      expect(find.byKey(const ValueKey<String>('propertyCardLicenceNumber')), findsOneWidget);
      // THE CONTROL: the same advert once the check is on file.
      await _pump(tester, Center(child: SizedBox(width: 380, child: PropertyCard(property: _property(), onTap: () {}))));
      expect(find.text('إعلان موثّق · ترخيص 7200012345'), findsOneWidget);
      expect(find.byIcon(Icons.verified), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('propertyCardLicenceVerified')), findsOneWidget);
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
        expect(<int>[find.textContaining(kVerifiedAd).evaluate().length, find.textContaining('7200012345').evaluate().length,
            find.byIcon(Icons.verified).evaluate().length], <int>[lines, lines, lines], reason: expiry);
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
      expect(find.text(kVerifiedAd), findsNothing);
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

    // The owner, 25 Nov 2026, pathwalk F32: «fix it with displaying the rejection message on the top». The edit of an advert a
    // moderator REFUSED opens on their reason, as the refused project's form does (request_form_rejected_edit_test.dart).
    testWidgets('F32: the edit of a REFUSED advert opens on the moderator\'s reason, at the top of the first step, word for word',
        (tester) async {
      const String reason = 'رقم ترخيص الإعلان مفقود أو غير صحيح';
      await pumpForm(tester, existing: _property(status: PropertyStatus.rejected, reviewNote: reason));
      final Finder block = find.byKey(const ValueKey<String>('property-rejection-reason'));
      expect(block, findsOneWidget);
      expect(find.descendant(of: block, matching: find.text('سبب الرفض')), findsOneWidget);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('property-rejection-note'))).data, reason);
      expect(find.descendant(of: block, matching: find.textContaining('إعادة الإرسال للمراجعة')), findsOneWidget,
          reason: 'it says what to press');
      // At the TOP: above the first question of the step.
      expect(tester.getTopLeft(block).dy, lessThan(tester.getTopLeft(find.text('التصنيف')).dy));
      expect(tester.takeException(), isNull);
    });

    testWidgets('F32: a refused advert with no reason on record says so; every other edit, and a new advert, show no such block',
        (tester) async {
      await pumpForm(tester, existing: _property(status: PropertyStatus.rejected));
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('property-rejection-note'))).data, 'رُفض هذا الإعلان دون ذكر سبب.');
      for (final PropertyStatus status in <PropertyStatus>[PropertyStatus.approved, PropertyStatus.pending]) {
        await tester.pumpWidget(const SizedBox()); // a page pumped again in the same tree keeps its State: start from nothing
        await pumpForm(tester, existing: _property(status: status, reviewNote: 'ملاحظة قديمة'));
        expect(find.byKey(const ValueKey<String>('property-rejection-reason')), findsNothing, reason: '$status');
        expect(find.text('ملاحظة قديمة'), findsNothing, reason: '$status: a note left on an advert that is not refused is not shown');
      }
      await tester.pumpWidget(const SizedBox());
      await pumpForm(tester);
      expect(find.byKey(const ValueKey<String>('property-rejection-reason')), findsNothing, reason: 'a new advert');
    });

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

  group('the contact number, on the last step (no field since 10 Nov 2026: contact is through the app only)', () {
    // A wanted advert passes the photo floor, so a widget test reaches the
    // last step without a picture; the pin comes from the fixture.
    Future<void> lastStep(WidgetTester tester, {PropertiesWrites? writes, String contact = ''}) async {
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
              contactPhone: contact,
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
      await tester.scrollUntilVisible(find.text('إعادة الإرسال للمراجعة'), 200,
          scrollable: find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first);
      await tester.pumpAndSettle();
    }

    testWidgets('the form asks for none — no field, no hint, no account number', (tester) async {
      await lastStep(tester, writes: _NewBackend());
      expect(find.text('رقم التواصل', skipOffstage: false), findsNothing);
      expect(find.text('اختياري — بدونه لا يظهر في الإعلان إلا زر المراسلة', skipOffstage: false), findsNothing);
      expect(find.textContaining('اتركه فارغًا لاستخدام', skipOffstage: false), findsNothing);
      expect(find.text(_author), findsNothing);
    });

    // An edit never loses what is stored: the field is gone, the number stays on the advert until the server's own rule
    // says otherwise, and a save sends it back as it was. A blank one stays blank — the login number is never filled in.
    for (final (String stored, String what) in <(String, String)>[
      ('+966552160051', 'the stored number goes back as it was'),
      ('', 'none stays none: the login number is never filled in'),
    ]) {
      testWidgets('an edit: $what', (tester) async {
        SharedPreferences.setMockInitialValues(<String, Object>{});
        final _Answering writes = _Answering(PropertyStatus.pending);
        await lastStep(tester, writes: writes, contact: stored);
        await tester.tap(find.text('إعادة الإرسال للمراجعة'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
        expect(writes.asked, 1, reason: 'the edit reached the store, or nothing below proves anything');
        expect(writes.sent.single.contactPhone, stored);
        await tester.pump(const Duration(seconds: 5));
      });
    }

    // R22-P45-3: a save that fails says whose failure it was — the API's 503 as the API says it.
    for (final MapEntry<Object, String> arm in <Object, String>{
      const ApiException(503, 'unavailable'): 'الخدمة غير متاحة حاليًا، برجاء المحاولة لاحقا',
    }.entries) {
      testWidgets('an edit that fails with ${arm.key} says «${arm.value}»', (tester) async {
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
}

/// The new backend's writes, as the form asks them: an advertisement without a contact number shows none.
/// A store whose every edit is answered with [answer].
class _Answering implements PropertiesWrites {
  _Answering(this.answer);

  final PropertyStatus answer;
  int asked = 0;
  final List<Property> sent = <Property>[];

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    asked++;
    sent.add(property);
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
  Future<PropertyStatus> updateContent(Property property) async {
    asked++;
    throw failure;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _NewBackend implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
