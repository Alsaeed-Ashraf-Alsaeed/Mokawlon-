// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PUBLISH FORM IS NOT TOUCHED BY THE READERS (goods plan B2; PLAN.md §13, row 4: «B2 app reader … display»; the form's rebuild is batch 8).
// This batch added `rent` to the offer enum and taught every screen to read four modes; it must not give the form a chip, a choice or a rule.
// Three witnesses, the three kinds of type the plan names: a material that is never hired (cement), a machine (the excavator) and an «أخرى»
// type, which names no offers of its own and so takes the default list: the nine as they were, not the ten the enum has now. Written out
// by hand, and DRAWN: step 1's offer chips and step 3's «السعر لكل» choices, read off a form a seller walked to them.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

/// What each witness offers in step 1, in the order the form draws it (the type's own list, or the default's), written out.
const List<ListingOfferType> _nine = <ListingOfferType>[
  ListingOfferType.sale,
  ListingOfferType.clearance,
  ListingOfferType.exchange,
  ListingOfferType.dailyRent,
  ListingOfferType.weeklyRent,
  ListingOfferType.monthlyRent,
  ListingOfferType.withOperator,
  ListingOfferType.wantedBuy,
  ListingOfferType.wantedRent,
];

final Map<String, List<ListingOfferType>> _offered = <String, List<ListingOfferType>>{
  // consumable: «للبيع», «تصفية», «مطلوب للشراء». Never hired.
  'cement': <ListingOfferType>[ListingOfferType.sale, ListingOfferType.clearance, ListingOfferType.wantedBuy],
  // the machines: four hires, a sale, and both wishes.
  'excavator': <ListingOfferType>[
    ListingOfferType.dailyRent,
    ListingOfferType.weeklyRent,
    ListingOfferType.monthlyRent,
    ListingOfferType.withOperator,
    ListingOfferType.sale,
    ListingOfferType.wantedRent,
    ListingOfferType.wantedBuy,
  ],
  // an «أخرى» type names none: the nine it always had.
  'otherOpenings': _nine,
};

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

Map<String, dynamic> _draft(String typeKey, ListingOfferType offer) => <String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': typeKey,
      'offer': offer.name,
      'specs': _filled(kListingTypes[typeKey]!, offer),
      'quantity': '500',
      'minOrder': '',
      'unit': 'طن',
      'price': '2990',
      'city': 'الرياض',
      'title': 'عرض اختبار للنموذج',
      'images': <Map<String, String>>[
        <String, String>{'url': 'https://files.test/a.webp', 'uploadId': '01a0c1d2-0000-7000-8000-000000000001'},
      ],
    };

class _Writes implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _seller, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

Future<void> _open(WidgetTester tester, Map<String, dynamic> draft) async {
  tester.view.physicalSize = const Size(1600, 5200);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  userPhone = _seller;
  isGuestUser = false;
  SharedPreferences.setMockInitialValues(<String, Object>{'listingDraft|$_seller': jsonEncode(draft)});
  final ListingsCubit cubit = ListingsCubit(listingsWrites: _Writes());
  cubit.bind(_seller);
  final UsersCubit users = UsersCubit();
  addTearDown(cubit.close);
  addTearDown(users.close);
  await tester.pumpWidget(const SizedBox.shrink());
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
          child: ListingFormPage(user: _user()),
        ),
      ),
    ),
  ));
  await tester.pumpAndSettle();
}

Future<void> _next(WidgetTester tester, int times) async {
  for (int i = 0; i < times; i++) {
    await tester.tap(find.text('التالي'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
  }
}

bool _chip(String word) => find.widgetWithText(ChoiceChip, word).evaluate().isNotEmpty;

/// The offers drawn as chips on step 1, in the order of the enum's own list of the nine and the tenth (so a missing or an extra one shows).
List<ListingOfferType> _drawnOffers() => <ListingOfferType>[for (final ListingOfferType o in ListingOfferType.values) if (_chip(o.label)) o];

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  group('the catalogue the form reads', () {
    test('EACH WITNESS TYPE OFFERS EXACTLY WHAT IT DID, in the same order; none is offered «للإيجار»', () {
      for (final MapEntry<String, List<ListingOfferType>> e in _offered.entries) {
        expect(kListingTypes[e.key]!.offerTypes, e.value, reason: e.key);
        expect(kListingTypes[e.key]!.offerTypes, isNot(contains(ListingOfferType.rent)), reason: e.key);
      }
    });

    test('NO TYPE AT ALL OFFERS `rent` (the form cannot write it yet), and every type that names no offers gets the nine, not the ten', () {
      final List<String> offersRent = <String>[
        for (final MapEntry<String, ListingTypeSpec> e in kListingTypes.entries)
          if (e.value.offerTypes.contains(ListingOfferType.rent)) e.key,
      ];
      expect(offersRent, isEmpty);
      final List<String> others = <String>[for (final String k in kListingTypes.keys) if (k.startsWith('other')) k];
      expect(others, isNotEmpty);
      for (final String k in others) {
        expect(kListingTypes[k]!.offerTypes, _nine, reason: k);
      }
      // The reference seed's pairs come from these lists, so a tenth in one is a database row nobody decided on: 146 types, none with it.
      expect(kListingTypes.length, 146);
    });
  });

  group('the form, drawn', () {
    for (final MapEntry<String, List<ListingOfferType>> e in _offered.entries) {
      testWidgets('STEP 1 DRAWS ${e.key}\'s offers as chips, the same ones as before, and no «للإيجار»', (WidgetTester tester) async {
        await _open(tester, _draft(e.key, e.value.first));
        // The enum's order, so the comparison is a set with its words: the nine's labels are the old ones («تصفية», «إيجار يومي», …).
        expect(_drawnOffers(), <ListingOfferType>[for (final ListingOfferType o in ListingOfferType.values) if (e.value.contains(o)) o]);
        expect(find.widgetWithText(ChoiceChip, 'للإيجار'), findsNothing, reason: 'the form offers no «للإيجار» chip yet');
      });
    }

    testWidgets('STEP 3\'s «السعر لكل» for cement for sale: «لكل طن» (chosen) and «الإجمالي», and no hour, day, week, month, six months or year', (WidgetTester tester) async {
      await _open(tester, _draft('cement', ListingOfferType.sale));
      await _next(tester, 2);
      expect(find.text('السعر لكل'), findsOneWidget);
      expect(<String, bool>{
        for (final String w in <String>['لكل طن', 'الإجمالي']) if (_chip(w)) w: tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, w)).selected,
      }, <String, bool>{'لكل طن': true, 'الإجمالي': false});
      for (final String w in <String>['لكل ساعة', 'لكل يوم', 'لكل أسبوع', 'لكل شهر', 'لكل 6 أشهر', 'لكل سنة']) {
        expect(find.text(w), findsNothing, reason: w);
      }
    });

    testWidgets('STEP 3\'s «السعر لكل» for an excavator by the day: the four periods, «لكل يوم» chosen, then «لكل طن» and «الإجمالي»; never the two long ones', (WidgetTester tester) async {
      await _open(tester, _draft('excavator', ListingOfferType.dailyRent));
      await _next(tester, 2);
      final List<String> words = <String>['لكل ساعة', 'لكل يوم', 'لكل أسبوع', 'لكل شهر', 'لكل طن', 'الإجمالي'];
      expect(<String, bool>{
        for (final String w in words) if (_chip(w)) w: tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, w)).selected,
      }, <String, bool>{'لكل ساعة': false, 'لكل يوم': true, 'لكل أسبوع': false, 'لكل شهر': false, 'لكل طن': false, 'الإجمالي': false});
      expect(find.text('لكل 6 أشهر'), findsNothing);
      expect(find.text('لكل سنة'), findsNothing);
    });

    testWidgets('STEP 3\'s «السعر لكل» for an «أخرى» type for sale is the sale\'s two, as for any sale', (WidgetTester tester) async {
      await _open(tester, _draft('otherOpenings', ListingOfferType.sale));
      await _next(tester, 2);
      expect(<String, bool>{
        for (final String w in <String>['لكل طن', 'الإجمالي', 'لكل يوم']) if (_chip(w)) w: tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, w)).selected,
      }, <String, bool>{'لكل طن': true, 'الإجمالي': false});
    });
  });
}
