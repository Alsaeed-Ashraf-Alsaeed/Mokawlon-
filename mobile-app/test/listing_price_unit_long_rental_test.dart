// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «لكل 6 أشهر» and «لكل سنة» (goods plan B1a, 0516): the two words the database enum gained for a long rental. The app's enum is held to the
// database's, value for value and in order, by `backend/db/test/0015_enums.test.mjs`; this holds what the app DOES with them. They parse, they read
// as a price, they round-trip the wire, they count as time (the server's `TIMED_PRICE_UNITS`: pathwalk's refusal of a time unit on an offer that is
// not a hire covers them) — and today's form does NOT offer them, on a hire either, because the form that offers them (B4) is a later batch.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

Listing _priced(String? unit, {double price = 900, String unitWord = ''}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض للقياس', 'description': 'وصف كافٍ للاختبار',
      'category': 'excavator', 'offerType': 'rent', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': '2026-11-25 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'price': price, 'priceUnit': unit, 'unit': unitWord,
    }, id: 'P1');

Map<String, dynamic> _filled(ListingTypeSpec spec, ListingOfferType offer) => <String, dynamic>{
      for (final SpecField f in fieldsFor(spec, offer))
        if (f.required)
          f.key: switch (f.kind) {
            SpecKind.choice => f.options.first,
            SpecKind.multiChoice => <String>[f.options.first],
            SpecKind.boolean => true,
            SpecKind.integer || SpecKind.decimal => f.min ?? 1,
            SpecKind.text => 'مطلوب',
          },
    };

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  test('the enum is the database\'s nine words in the database\'s order, and the two new ones are the rental\'s', () {
    expect(ListingPriceUnit.values.map((ListingPriceUnit u) => u.name).toList(),
        <String>['total', 'perUnit', 'perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear', 'unstated']);
    expect(ListingPriceUnit.values.where((ListingPriceUnit u) => u.isTimed).toList(), <ListingPriceUnit>[
      ListingPriceUnit.perHour, ListingPriceUnit.perDay, ListingPriceUnit.perWeek, ListingPriceUnit.perMonth,
      ListingPriceUnit.perSixMonths, ListingPriceUnit.perYear,
    ]);
  });

  test('each reads as a price and as a choice, and the wire says its own name — written out, not read from the code', () {
    expect(_priced('perSixMonths').priceUnit, ListingPriceUnit.perSixMonths);
    expect(_priced('perYear').priceUnit, ListingPriceUnit.perYear);
    expect(_priced('perSixMonths').priceLabel, '900 ريال / 6 أشهر');
    expect(_priced('perYear').priceLabel, '900 ريال / سنة');
    expect(ListingPriceUnit.perSixMonths.label, 'لكل 6 أشهر');
    expect(ListingPriceUnit.perYear.label, 'لكل سنة');
    expect(priceUnitToJson(ListingPriceUnit.perSixMonths), 'perSixMonths');
    expect(priceUnitToJson(ListingPriceUnit.perYear), 'perYear');
    // The four it kept beside them are not changed by them (control).
    expect(_priced('perMonth').priceLabel, '900 ريال / شهر');
    expect(_priced('perHour').priceLabel, '900 ريال / ساعة');
    // A word this build does not know is still «unstated», never an exception: an older build meets a newer server's.
    expect(_priced('perDecade').priceUnit, ListingPriceUnit.unstated);
  });

  // A HIRE is the form that would offer a long rental if any did: «مطلوب» for rent takes the whole of «السعر لكل»'s hire row (the same six words as before
  // this batch, and the four rents are drawn the same way). pathwalk's chip checks name the words they expect; this one names the two that must
  // not be there.
  testWidgets('today\'s form, for a hire, offers the six choices it always did, and neither «لكل 6 أشهر» nor «لكل سنة»', (WidgetTester tester) async {
    // Tall, so the step's lazy list builds every chip: a hire's unit row is longer than a sale's (as in listing_price_unit_test.dart).
    tester.view.physicalSize = const Size(1600, 5200);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    userPhone = _seller;
    isGuestUser = false;
    const ListingOfferType offer = ListingOfferType.wantedRent;
    final String type = kListingTypes.entries
        .firstWhere((MapEntry<String, ListingTypeSpec> e) =>
            e.value.offerTypes.contains(offer) && validateListingSpecs(e.value, offer, _filled(e.value, offer)) == null)
        .key;
    SharedPreferences.setMockInitialValues(<String, Object>{
      'listingDraft|$_seller': jsonEncode(<String, dynamic>{
        'savedAt': DateTime.now().toString(), 'typeKey': type, 'offer': offer.name,
        'specs': _filled(kListingTypes[type]!, offer), 'city': 'الرياض', 'title': 'مطلوب للإيجار بالرياض',
      }),
    });
    final ListingsCubit cubit = ListingsCubit();
    cubit.bind(_seller);
    final UsersCubit users = UsersCubit();
    addTearDown(cubit.close);
    addTearDown(users.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(800, 2600),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[
              BlocProvider<ListingsCubit>.value(value: cubit),
              BlocProvider<UsersCubit>.value(value: users),
            ],
            child: ListingFormPage(user: UserModel(
              name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _seller,
              stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
              goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
            )),
          ),
        ),
      ),
    ));
    await tester.pumpAndSettle();
    for (int step = 0; step < 2; step++) {
      await tester.tap(find.text('التالي'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump(const Duration(milliseconds: 400));
    }
    expect(find.text('السعر لكل'), findsOneWidget, reason: 'the walk did not reach the price step, so the count below says nothing');
    for (final String chip in <String>['الإجمالي', 'لكل وحدة', 'لكل ساعة', 'لكل يوم', 'لكل أسبوع', 'لكل شهر']) {
      expect(find.widgetWithText(ChoiceChip, chip), findsOneWidget, reason: chip);
    }
    expect(find.widgetWithText(ChoiceChip, 'لكل 6 أشهر'), findsNothing);
    expect(find.widgetWithText(ChoiceChip, 'لكل سنة'), findsNothing);
  });
}
