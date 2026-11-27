// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Step 2 of the goods form, opened and read (goods plan B5): a draft of a type under a mode, the form opened on its second step, the questions found by their key and read as chips.
// Shared by the tests of step 2 per mode, of «أخرى», and of the date questions.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart' show listingModeOf, ListingModeInfo;

import 'goods_form_harness.dart';

/// Tall enough for the biggest step 2 (a hire of a machine: about 4,000 px), so every question is built and `find` sees it.
const Size kTallStep = Size(800, 6000);

/// A draft of [type] under [offer] whose step 2 is answered (every required question, the first answer), with what step 3 needs to be sent.
Map<String, dynamic> stepTwoDraft(String type, ListingOfferType offer, {Map<String, dynamic> specs = const <String, dynamic>{}, Map<String, dynamic> extra = const <String, dynamic>{}}) => <String, dynamic>{
      ...placeAndTitleDraft(),
      'typeKey': type,
      'offer': offer.name,
      'offerChoice': listingModeOf(offer).isWanted ? 'wanted' : (offer == ListingOfferType.rent ? 'rent' : 'sale'),
      'specs': <String, dynamic>{...filledSpecs(kListingTypes[type]!, offer), ...specs},
      if (offer == ListingOfferType.sale || offer == ListingOfferType.wantedBuy) ...<String, dynamic>{'unit': 'وحدة', 'quantity': '1'} else 'period': 'perDay',
      ...extra,
    };

Finder scopeOf(String type, ListingOfferType offer, String key) => find.byKey(ValueKey<String>('$type|${offer.name}|$key'), skipOffstage: false);

Finder inside(Finder scope, Finder matching) => find.descendant(of: scope, matching: matching, skipOffstage: false);

/// The answers a question draws as chips, in the order they are drawn, «أخرى» (the reserved chip, last) included.
List<String> chipsOf(WidgetTester tester, Finder scope) => <String>[
      for (final ChoiceChip c in tester.widgetList<ChoiceChip>(inside(scope, find.byType(ChoiceChip))))
        ((c.label as Text).data ?? ''),
    ];

/// Every «*» the step draws: a question that is required has one after its label.
int starCount() => find.text(' *', skipOffstage: false).evaluate().length;

/// Opens the form on step 2 of [draft].
Future<ApiWrites> openStepTwo(WidgetTester tester, Map<String, dynamic> draft, {Size screen = kTallStep, Object? refuse, bool localized = false}) =>
    openGoodsForm(tester, draft: draft, screen: screen, openOnStep: 1, refuse: refuse, localized: localized);

Finder get stepTwoTitle => find.text('الخطوة 2 من 5 — المواصفات');

