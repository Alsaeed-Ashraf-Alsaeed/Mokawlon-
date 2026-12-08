// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DRAFT AND THE EDIT OF A GOOD (goods plan B4; PLAN.md §10 items 1-5, §2.3, §11 S14-S19, S35). A good that was sent is not saved again as a draft (F15); a restored draft is read as today's catalogue
// would write it, announced, and can be begun again (F16); an edit opens as the form would have written it, with each old offer as the mode it reads as, its period kept, a sale priced as a lot asked again,
// and the old free-text price dropped only when the price, the unit or the period is changed. `hitTestWarningShouldBeFatal` is on.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'goods_form_harness.dart';

Future<String?> _savedDraft() async => (await SharedPreferences.getInstance()).getString('listingDraft|$kSeller');

Map<String, dynamic> _draft(String type, String offer, {Map<String, dynamic> extra = const <String, dynamic>{}}) => <String, dynamic>{
      ...placeAndTitleDraft(),
      'typeKey': type,
      'offer': offer,
      'specs': filledSpecs(kListingTypes[type]!, ListingOfferType.values.firstWhere((ListingOfferType o) => o.name == offer)),
      ...extra,
    };

Finder _header(String title) => find.text('الخطوة 3 من 5 — $title');

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('§10.1 and S19: a good that was sent is not saved again as a draft', () {
    testWidgets('THE FORM LEFT AFTER A SEND SAVES NOTHING; the same form left unsent saves its draft (control)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft('excavator', 'rent', extra: <String, dynamic>{'period': 'perDay', 'price': '450'}));
      await nextStep(tester, 4);
      await sendForm(tester);
      sentOne(api);
      // The form is taken off the screen, as the page pop does: `dispose` runs.
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      expect(await _savedDraft(), isNull, reason: 'the draft was cleared by the send, and dispose put nothing back (F15)');
    });

    testWidgets('CONTROL: a form closed WITHOUT a send keeps what was typed, as a draft', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', 'rent', extra: <String, dynamic>{'period': 'perDay'}));
      await nextStep(tester);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      final String? saved = await _savedDraft();
      expect(saved, isNotNull);
      expect(jsonDecode(saved!)['offer'], 'rent');
      expect(jsonDecode(saved)['period'], 'perDay');
    });

    testWidgets('F03: A DRAFT SAVED WITH «مكـة المكرمة» (the old spelling) KEEPS ITS CITY, spelled as the vocabulary now spells it', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', 'rent', extra: <String, dynamic>{'period': 'perDay', 'city': 'مكـة المكرمة'}));
      await nextStep(tester);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      final String? saved = await _savedDraft();
      expect(saved, isNotNull, reason: 'CONTROL: the form saved its draft');
      // WRONG PICK: a city the vocabulary did not recognise is dropped, and the draft is saved with none or the account's.
      expect(jsonDecode(saved!)['city'], 'مكة المكرمة');
    });

    testWidgets('S19: «أضف عرضك» AFTER A SEND OPENS EMPTY', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft('excavator', 'rent', extra: <String, dynamic>{'period': 'perDay'}));
      await nextStep(tester, 4);
      await sendForm(tester);
      sentOne(api);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      // The same session opens the form again: nothing is restored, and nothing is announced.
      await openGoodsForm(tester, prefs: <String, Object>{});
      expect(find.byKey(const ValueKey<String>('draft-restored')), findsNothing);
      expect(chipDrawn('معدات'), isTrue);
      expect(chipSelected(tester, 'مواد بناء'), isTrue);
    });
  });

  group('§10.2 and S18: a restored draft is checked, announced, and can be begun again', () {
    testWidgets('IT SAYS SO, WITH THE DAY IT WAS SAVED, and offers «ابدأ من جديد»', (WidgetTester tester) async {
      final DateTime saved = DateTime.now().subtract(const Duration(days: 2));
      await openGoodsForm(tester, draft: <String, dynamic>{..._draft('excavator', 'rent'), 'savedAt': saved.toString()});
      expect(find.byKey(const ValueKey<String>('draft-restored')), findsOneWidget);
      expect(find.text('استعدنا إعلانك الذي لم يُرسل بعد (حُفظ في ${saved.day}/${saved.month}/${saved.year}). أكمله من حيث توقفت، أو اختر «ابدأ من جديد»'), findsOneWidget);
      expect(find.text('ابدأ من جديد'), findsOneWidget);
    });

    // pathwalk F-sweep F11: the notice was pinned above the pages and took its height from all five steps for the whole
    // visit. It is step 1's first row now, inside the step's own scroll.
    testWidgets("F11: THE NOTICE IS STEP 1'S FIRST ROW: it scrolls with the step, one step on it is not drawn, and back on step 1 it is",
        (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', 'rent'));
      final Finder notice = find.byKey(const ValueKey<String>('draft-restored'));
      expect(notice, findsOneWidget);
      expect(find.ancestor(of: notice, matching: find.byType(ListView)), findsOneWidget,
          reason: "the notice is outside the step's scroll, so it does not scroll away");
      await nextStep(tester);
      expect(find.byKey(const ValueKey<String>('offer-choice-rent')), findsNothing, reason: 'still on step 1: this proves nothing');
      expect(notice, findsNothing, reason: 'THE WRONG PICK: the notice pinned above every step');
      expect(find.text('ابدأ من جديد'), findsNothing);
      await tester.tap(find.text('السابق'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.byKey(const ValueKey<String>('offer-choice-rent')), findsOneWidget, reason: 'not back on step 1');
      expect(notice, findsOneWidget, reason: 'step 1 lost the notice');
    });

    testWidgets('A FORM THAT RESTORED NOTHING SAYS NOTHING', (WidgetTester tester) async {
      await openGoodsForm(tester);
      expect(find.byKey(const ValueKey<String>('draft-restored')), findsNothing);
    });

    testWidgets('«ابدأ من جديد» FORGETS THE DRAFT: the form is empty, the banner gone, and nothing of it is left on the phone', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', 'rent', extra: <String, dynamic>{'period': 'perWeek', 'price': '900'}));
      expect(find.text('عرض اختبار للنموذج'), findsNothing, reason: 'the title is on step 5');
      await tapKey(tester, 'draft-start-over');
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.byKey(const ValueKey<String>('draft-restored')), findsNothing);
      expect(await _savedDraft(), isNull);
      // Step 1 is empty again: no type, so no offer chips.
      expect(find.byKey(const ValueKey<String>('offer-choice-rent')), findsNothing);
      await nextStep(tester);
      expectMarked(tester, 'group', 'اختر القسم');
    });

    testWidgets('S18: AN OLD DRAFT OF A DAILY HIRE opens as «للإيجار» by the period it chose, and the unit and the quantity it held are dropped', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', 'dailyRent', extra: <String, dynamic>{
        'priceUnitPick': 'perMonth', 'unit': 'قطعة', 'quantity': '3', 'minOrder': '1', 'price': '9000',
      }));
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-rent'))).selected, isTrue);
      await nextStep(tester, 2);
      expect(_header('مدة الإيجار والسعر'), findsOneWidget);
      expect(chipSelected(tester, 'بالشهر'), isTrue);
      expect(textOf(tester, 'goods-price'), '9000');
      expect(pillIn(tester, 'goods-price'), 'ريال / شهر');
      expect(find.byKey(const ValueKey<String>('goods-quantity')), findsNothing);
    });

    testWidgets('AN OLD DRAFT OF A «تصفية» OPENS AS «للبيع», priced as a lot, with its price asked again and a note', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('cement', 'clearance', extra: <String, dynamic>{
        'priceUnitPick': 'total', 'unit': 'طن', 'quantity': '100', 'price': '18000',
      }));
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-sale'))).selected, isTrue);
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '');
      expect(find.text('كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل طن. اكتب سعر الطن الواحد'), findsOneWidget);
      await typeInto(tester, 'goods-price', '180');
      expect(find.text('كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل طن. اكتب سعر الطن الواحد'), findsNothing);
    });

    testWidgets('A UNIT THE TYPE NO LONGER SELLS IN, A PERIOD THAT IS NOT ONE OF THE SIX, AND AN OFFER THE TYPE DOES NOT HAVE ARE CLEARED, not restored into a form that cannot draw them', (WidgetTester tester) async {
      // «وحدة» was one of cement's units; an hour is no period; a daily rent of cement is no offer.
      await openGoodsForm(tester, draft: _draft('cement', 'sale', extra: <String, dynamic>{'unit': 'وحدة', 'quantity': '5'}));
      await nextStep(tester, 2);
      expect(chip('بالكيس'), findsOneWidget);
      for (final String w in <String>['بالكيس', 'بالطبلية', 'بالطن']) {
        expect(chipSelected(tester, w), isFalse, reason: w);
      }
      expect(textOf(tester, 'goods-quantity'), '5', reason: 'what was typed stays; the unit is asked again');
    });

    testWidgets('A DRAFT OF A RENT OF CEMENT (which is not hired) loses the offer and asks again', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'cement', 'offer': 'dailyRent'});
      expect(find.byKey(const ValueKey<String>('offer-choice-rent')), findsNothing);
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-sale'))).selected, isFalse);
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-wanted'))).selected, isFalse);
    });

    testWidgets('A DRAFT THAT PICKED «مطلوب» AND NOT YET HOW comes back as «مطلوب» with the question still to answer', (WidgetTester tester) async {
      await openGoodsForm(tester);
      await pickOffer(tester, 'excavator', 'مطلوب');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await openGoodsForm(tester, prefs: <String, Object>{'listingDraft|$kSeller': (await _savedDraft())!});
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-wanted'))).selected, isTrue);
      expect(find.text('ماذا تطلب؟'), findsOneWidget);
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('wanted-kind-wantedBuy'))).selected, isFalse);
    });

    testWidgets('A SALE\'S DRAFT KEEPS ITS UNIT, QUANTITY AND PRICE, as typed', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('rebar', 'sale', extra: <String, dynamic>{'unit': 'طن', 'quantity': '2.5', 'minOrder': '1', 'price': '3150.5'}));
      await nextStep(tester, 2);
      expect(chipSelected(tester, 'بالطن'), isTrue);
      expect(textOf(tester, 'goods-quantity'), '2.5');
      expect(textOf(tester, 'goods-min-order'), '1');
      expect(textOf(tester, 'goods-price'), '3150.5');
      expect(find.text('سيظهر في إعلانك: 3,150.5 ريال / طن'), findsOneWidget);
    });
  });

  group('§10.3, §2.3: an edit opens folded', () {
    testWidgets('S14: A DAILY RENT PRICED «لكل شهر» OPENS AS «للإيجار» BY THE MONTH, and is sent so — the stored time unit wins', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.dailyRent, priceUnit: ListingPriceUnit.perMonth, price: 9000, unit: 'قطعة', quantity: 2, minOrder: 1));
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-rent'))).selected, isTrue);
      expect(chip('تصفية'), findsNothing);
      await nextStep(tester, 2);
      expect(_header('مدة الإيجار والسعر'), findsOneWidget);
      expect(chipSelected(tester, 'بالشهر'), isTrue);
      expect(textOf(tester, 'goods-price'), '9000');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.offerType, sent.priceUnit, sent.price, sent.unit, sent.quantity, sent.minOrder],
          <Object>[ListingOfferType.rent, ListingPriceUnit.perMonth, 9000, '', 0, 0]);
    });

    for (final MapEntry<ListingPriceUnit, String> e in <ListingPriceUnit, String>{
      ListingPriceUnit.perSixMonths: 'لستة أشهر',
      ListingPriceUnit.perYear: 'بالسنة',
    }.entries) {
      testWidgets('AN OLD RENT PRICED ${e.key.name} KEEPS IT: it does not reset to the offer\'s own period', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: ListingOfferType.dailyRent, priceUnit: e.key, price: 30000));
        await nextStep(tester, 2);
        expect(chipSelected(tester, e.value), isTrue);
        await nextStep(tester, 2);
        await sendForm(tester, edit: true);
        expect(sentOne(api, edit: true).priceUnit, e.key);
      });
    }

    testWidgets('AN OLD RENT WITH NO PRICE KEEPS THE PERIOD ITS KEY WAS NAMED FOR (a weekly rent opens «بالأسبوع»), and is sent with it', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: ListingOfferType.weeklyRent));
      await nextStep(tester, 2);
      expect(chipSelected(tester, 'بالأسبوع'), isTrue);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.priceUnit, sent.price], <Object>[ListingPriceUnit.perWeek, 0]);
    });

    testWidgets('«إيجار مع مشغّل» OPENS WITH «التأجير مع مشغّل» ANSWERED «مع مشغل» when it never was', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.withOperator, priceUnit: ListingPriceUnit.perDay, price: 700, specs: <String, dynamic>{
            ...filledSpecs(kListingTypes['excavator']!, ListingOfferType.rent)..remove('withOperator'),
          }));
      await nextStep(tester);
      final Finder operator = find.byKey(const ValueKey<String>('excavator|rent|withOperator'));
      // The question is far down step 2, and a list builds what is near the view: scrolled to, not looked for where it is not built.
      await tester.scrollUntilVisible(operator, 400,
          scrollable: find.byWidgetPredicate((Widget w) => w is Scrollable && w.axisDirection == AxisDirection.down).first);
      expect(find.descendant(of: operator, matching: find.byWidgetPredicate((Widget w) => w is ChoiceChip && w.selected && (w.label as Text).data == 'مع مشغل')), findsOneWidget);
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).specs['withOperator'], 'مع مشغل');
    });

    for (final ListingOfferType old in <ListingOfferType>[ListingOfferType.clearance, ListingOfferType.exchange]) {
      testWidgets('S15: AN OLD «${old.label}» OPENS AS «للبيع» and is sent as a sale', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester,
            existing: savedListing(type: 'rebar', offer: old, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 12, price: 2500));
        expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-sale'))).selected, isTrue);
        expect(chip('تصفية'), findsNothing);
        expect(chip('مبادلة'), findsNothing);
        await nextStep(tester, 2);
        expect(chipSelected(tester, 'بالطن'), isTrue);
        expect(textOf(tester, 'goods-quantity'), '12');
        expect(textOf(tester, 'goods-price'), '2500');
        await nextStep(tester, 2);
        await sendForm(tester, edit: true);
        final Listing sent = sentOne(api, edit: true);
        expect(<Object>[sent.offerType, sent.unit, sent.quantity, sent.price, sent.priceUnit], <Object>[ListingOfferType.sale, 'طن', 12, 2500, ListingPriceUnit.perUnit]);
      });
    }

    testWidgets('S16: A SALE PRICED AS THE WHOLE LOT OPENS WITH ITS PRICE EMPTY AND THE NOTE; «التالي» refuses nothing until the price is wanted, and a price typed is sent per unit', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'rebar', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.total, unit: 'طن', quantity: 100, price: 18000));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '');
      expect(find.text('كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل طن. اكتب سعر الطن الواحد'), findsOneWidget);
      expect(find.text('سيظهر في إعلانك: السعر عند الطلب'), findsOneWidget);
      await typeInto(tester, 'goods-price', '180');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.price, sent.priceUnit, sent.quantity], <Object>[180, ListingPriceUnit.perUnit, 100]);
    });

    testWidgets('A SALE OF ONE PRICED AS A TOTAL KEEPS ITS PRICE: for one, the lot and the unit are the same number', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.total, unit: 'قطعة', quantity: 1, price: 250000));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '250000');
      expect(find.textContaining('كان سعرك محفوظًا'), findsNothing);
    });

    testWidgets('A SALE ON A UNIT THE TYPE NO LONGER SELLS IN is asked its unit again, and the quantity it had stays', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'cement', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.perUnit, unit: 'وحدة', quantity: 40, price: 20));
      await nextStep(tester, 2);
      for (final String w in <String>['بالكيس', 'بالطبلية', 'بالطن']) {
        expect(chipSelected(tester, w), isFalse, reason: w);
      }
      expect(textOf(tester, 'goods-quantity'), '40');
      await nextStep(tester);
      expectMarked(tester, 'unit', 'اختر وحدة البيع');
    });
  });

  group('M2, L1: an old total is nobody\'s «per»', () {
    const String wishNote = 'كانت ميزانيتك محفوظة للكمية كلها (50,000 ريال)، والإعلان يعرض الميزانية الآن لكل وحدة. اكتب ميزانيتك للوحدة الواحدة';

    testWidgets('M2: AN OLD WISH TO BUY budgeted as a whole (no quantity, no unit) OPENS WITH AN EMPTY PRICE AND THE NOTE, and what is typed next is sent per unit', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'rebar', offer: ListingOfferType.wantedBuy, priceUnit: ListingPriceUnit.total, price: 50000, images: const <String>[]));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '', reason: '50,000 for the whole is no price per ton');
      expect(find.text(wishNote), findsOneWidget);
      expect(find.text('سيظهر في إعلانك: الميزانية غير محددة'), findsNothing, reason: 'nothing to preview before a unit is picked');
      await tapKey(tester, 'unit-طن');
      expect(find.text('كانت ميزانيتك محفوظة للكمية كلها (50,000 ريال)، والإعلان يعرض الميزانية الآن لكل طن. اكتب ميزانيتك للطن الواحد'), findsOneWidget, reason: 'the note names the unit once it is picked');
      expect(find.text('سيظهر في إعلانك: الميزانية غير محددة'), findsOneWidget);
      await typeInto(tester, 'goods-quantity', '50');
      await typeInto(tester, 'goods-price', '1000');
      expect(find.textContaining('كانت ميزانيتك محفوظة'), findsNothing);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.offerType, sent.unit, sent.quantity, sent.price, sent.priceUnit], <Object>[ListingOfferType.wantedBuy, 'طن', 50, 1000, ListingPriceUnit.perUnit]);
    });

    testWidgets('M2: A SALE PRICED AS A WHOLE LOT WITH NO QUANTITY opens the same way', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.total, unit: 'طن', price: 18000));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '');
      expect(find.text('كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل طن. اكتب سعر الطن الواحد'), findsOneWidget);
      expect(find.text('سيظهر في إعلانك: السعر عند الطلب'), findsOneWidget);
    });

    testWidgets('M2 CONTROL: A LOT OF EXACTLY ONE KEEPS ITS PRICE, and so does a price per unit with no quantity', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.total, unit: 'طن', quantity: 1, price: 18000));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '18000');
      expect(find.textContaining('كان سعرك محفوظًا'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: ListingOfferType.wantedBuy, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', price: 900, images: const <String>[]));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '900');
      expect(find.textContaining('كانت ميزانيتك محفوظة'), findsNothing);
    });

    testWidgets('M2: AN OLD DRAFT OF A WISH with no «السعر لكل» picked was priced as a whole: its price is asked again, with the note', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('rebar', 'wantedBuy', extra: <String, dynamic>{'priceUnitPick': null, 'unit': 'طن', 'quantity': '50', 'price': '50000'}));
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-wanted'))).selected, isTrue);
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '');
      expect(textOf(tester, 'goods-quantity'), '50');
      expect(find.text('كانت ميزانيتك محفوظة للكمية كلها (50,000 ريال)، والإعلان يعرض الميزانية الآن لكل طن. اكتب ميزانيتك للطن الواحد'), findsOneWidget);
    });

    testWidgets('M2 CONTROLS FOR THE DRAFT: an old draft that picked «لكل وحدة», and a draft of today (it has a `period`), keep the price', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('rebar', 'wantedBuy', extra: <String, dynamic>{'priceUnitPick': 'perUnit', 'unit': 'طن', 'quantity': '50', 'price': '900'}));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '900');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await openGoodsForm(tester, draft: _draft('rebar', 'wantedBuy', extra: <String, dynamic>{'period': null, 'unit': 'طن', 'quantity': '50', 'price': '900'}));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '900', reason: 'a draft the form saved today is per its unit when it has a price');
      expect(find.textContaining('كانت ميزانيتك محفوظة'), findsNothing);
    });

    const String rentNote = 'كانت ميزانيتك محفوظة كمبلغ إجمالي (30,000 ريال)، والإعلان يعرض الميزانية الآن لكل مدة. اختر مدة الاستئجار، ثم اكتب ميزانيتك لها';

    testWidgets('L1: AN OLD WISH TO RENT budgeted as a whole OPENS WITH AN EMPTY BUDGET AND THE NOTE; the period picked and a budget typed are sent per it', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.wantedRent, priceUnit: ListingPriceUnit.total, price: 30000, images: const <String>[]));
      await nextStep(tester, 2);
      expect(_header('مدة الاستئجار والميزانية'), findsOneWidget);
      for (final String w in <String>['بالساعة', 'باليوم', 'بالأسبوع', 'بالشهر', 'لستة أشهر', 'بالسنة']) {
        expect(chipSelected(tester, w), isFalse, reason: w);
      }
      expect(textOf(tester, 'goods-price'), '');
      expect(find.text(rentNote), findsOneWidget);
      expect(find.text('اختر مدة الاستئجار أولًا، ثم اكتب ميزانيتك لها'), findsOneWidget, reason: 'the budget waits for a period');
      await tapChip(tester, 'بالشهر');
      expect(find.text(rentNote), findsOneWidget, reason: 'still said until a budget is typed');
      await typeInto(tester, 'goods-price', '30000');
      expect(find.textContaining('كانت ميزانيتك محفوظة'), findsNothing);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.offerType, sent.priceUnit, sent.price, sent.unit, sent.quantity], <Object>[ListingOfferType.wantedRent, ListingPriceUnit.perMonth, 30000, '', 0]);
    });

    testWidgets('L1: THE SAME OLD WISH TO RENT with no period at all, as a draft: the budget is emptied', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', 'wantedRent', extra: <String, dynamic>{'priceUnitPick': null, 'price': '30000'}));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '');
      expect(find.text(rentNote), findsOneWidget);
    });

    testWidgets('L1 CONTROLS: a wish to rent that HAS its period keeps its budget; an old SELLER\'s rent keeps §2.3\'s rule (its key\'s period, its price)', (WidgetTester tester) async {
      await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.wantedRent, priceUnit: ListingPriceUnit.perWeek, price: 2500, images: const <String>[]));
      await nextStep(tester, 2);
      expect(chipSelected(tester, 'بالأسبوع'), isTrue);
      expect(textOf(tester, 'goods-price'), '2500');
      expect(find.textContaining('كانت ميزانيتك محفوظة'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: ListingOfferType.dailyRent, priceUnit: ListingPriceUnit.total, price: 450));
      await nextStep(tester, 2);
      expect(chipSelected(tester, 'باليوم'), isTrue);
      expect(textOf(tester, 'goods-price'), '450');
      expect(find.textContaining('كانت ميزانيتك محفوظة'), findsNothing);
    });
  });

  group('§10.4, S17: the old free-text price', () {
    Listing migrated() => savedListing(
          type: 'cement', offer: ListingOfferType.sale, unit: 'طن', quantity: 50, price: 0, priceText: 'من ٥٠٠ إلى ١٠٠٠',
          specs: <String, dynamic>{...filledSpecs(kListingTypes['cement']!, ListingOfferType.sale), 'packaging': 'جامبو باج'},
        );

    testWidgets('UNTOUCHED, IT STAYS: a migrated good edited in its title alone is sent with the words it had', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: migrated());
      await nextStep(tester, 4);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(sent.priceText, 'من ٥٠٠ إلى ١٠٠٠');
      expect(sent.priceLabel, 'من ٥٠٠ إلى ١٠٠٠');
    });

    for (final String change in <String>['the price', 'the unit']) {
      testWidgets('S17: CHANGING $change DROPS THE OLD WORDS: the number typed is the price', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: migrated());
        await nextStep(tester, 2);
        if (change == 'the price') {
          await typeInto(tester, 'goods-price', '900');
        } else {
          await tapKey(tester, 'unit-كيس');
          await typeInto(tester, 'goods-price', '45');
        }
        await nextStep(tester, 2);
        await sendForm(tester, edit: true);
        final Listing sent = sentOne(api, edit: true);
        expect(sent.priceText, '');
        expect(sent.priceLabel, change == 'the price' ? '900 ريال / طن' : '45 ريال / كيس');
      });
    }

    testWidgets('N2: TAPPING THE UNIT THAT IS ALREADY PICKED CHANGES NOTHING: a migrated good keeps its old words (a chip deselects with `false`)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: migrated());
      await nextStep(tester, 2);
      expect(chipSelected(tester, 'بالطن'), isTrue);
      await tapKey(tester, 'unit-طن');
      expect(chipSelected(tester, 'بالطن'), isTrue, reason: 'a picked unit stays picked');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.priceText, sent.priceLabel, sent.unit], <Object>['من ٥٠٠ إلى ١٠٠٠', 'من ٥٠٠ إلى ١٠٠٠', 'طن']);
    });

    testWidgets('N2: TAPPING THE PERIOD THAT IS ALREADY PICKED CHANGES NOTHING either', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.monthlyRent, priceUnit: ListingPriceUnit.perMonth, price: 0, priceText: 'حسب المدة'));
      await nextStep(tester, 2);
      expect(chipSelected(tester, 'بالشهر'), isTrue);
      await tapChip(tester, 'بالشهر');
      expect(chipSelected(tester, 'بالشهر'), isTrue);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.priceText, sent.priceUnit], <Object>['حسب المدة', ListingPriceUnit.perMonth]);
    });

    testWidgets('CHANGING THE PERIOD OF A MIGRATED HIRE DROPS THEM TOO', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.monthlyRent, priceUnit: ListingPriceUnit.perMonth, price: 0, priceText: 'حسب المدة'));
      await nextStep(tester, 2);
      await tapChip(tester, 'بالأسبوع');
      await typeInto(tester, 'goods-price', '2500');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.priceText, sent.priceUnit, sent.price], <Object>['', ListingPriceUnit.perWeek, 2500]);
    });
  });

  // Goods E1 (goods DECISIONS R72 (lead), plan §10b, 4 Dec 2026). The opener EMPTIES the price box of an old total, of a time unit on a sale and of a
  // wish budgeted as a whole (§2.3), and a form left that way sent the number as none beside the words the listing already held. The server refuses
  // such a pair (`409 price_text_disagrees`, it was a 500), so the words are sent only when they still describe the price sent. Each row is a body
  // written out by hand, never read from the form's own rule.
  group('E1: the old words go with the price the opener emptied', () {
    Listing old({required ListingPriceUnit unit, num price = 5000, String words = '٥٠٠٠', num quantity = 3}) => savedListing(
          type: 'cement', offer: ListingOfferType.sale, priceUnit: unit, unit: 'طن', quantity: quantity, price: price, priceText: words);

    for (final ListingPriceUnit unit in <ListingPriceUnit>[ListingPriceUnit.total, ListingPriceUnit.perDay]) {
      testWidgets('AN OLD ${unit.name.toUpperCase()} SALE EMPTIED ON OPENING, LEFT EMPTY: no price and NO old words go to the server', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: old(unit: unit));
        await nextStep(tester, 2);
        expect(textOf(tester, 'goods-price'), '', reason: 'the opener emptied it (§2.3): without this the test judges nothing');
        await nextStep(tester, 2);
        await sendForm(tester, edit: true);
        final Listing sent = sentOne(api, edit: true);
        expect(<Object>[sent.priceText, sent.price], <Object>['', 0]);
        final Map<String, dynamic> wire = wireBodyOf(sent, edit: true);
        expect(<Object?>[wire['price'], wire['priceText']], <Object?>[null, ''], reason: 'the pair on the wire: no price, no words');
      });
    }

    testWidgets('CONTROL: THE SAME LISTING WITH A PRICE TYPED sends that price and no old words, as it always did', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: old(unit: ListingPriceUnit.total));
      await nextStep(tester, 2);
      await typeInto(tester, 'goods-price', '4000');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> wire = wireBodyOf(sentOne(api, edit: true), edit: true);
      expect(<Object?>[wire['price'], wire['priceText']], <Object?>[4000, '']);
    });

    testWidgets('CONTROL: A PRICE THE OPENER KEPT, untouched, is sent with the words it had (they agree: the number is the one they say)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: old(unit: ListingPriceUnit.perUnit, price: 500, words: 'من ٥٠٠ إلى ١٠٠٠'));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '500', reason: 'the opener kept a price per the unit');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> wire = wireBodyOf(sentOne(api, edit: true), edit: true);
      expect(<Object?>[wire['price'], wire['priceText']], <Object?>[500, 'من ٥٠٠ إلى ١٠٠٠']);
    });

    // A CONTROL, not a row of the fix: picking the period already counts as touching the price, and a timed wish cannot be sent without one, so
    // this row stays green with the `_emptiedTotal` clause reverted (review P4, mutant E1-i).
    testWidgets('CONTROL: A WISH TO RENT BUDGETED AS A WHOLE, emptied on opening, with its period picked and no budget typed: no old words either', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.wantedRent, priceUnit: ListingPriceUnit.total, price: 30000, priceText: '٣٠٠٠٠', images: const <String>[]));
      await nextStep(tester, 2);
      expect(textOf(tester, 'goods-price'), '', reason: 'the opener emptied the whole budget (L1)');
      await tapChip(tester, 'بالشهر');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> wire = wireBodyOf(sentOne(api, edit: true), edit: true);
      expect(<Object?>[wire['price'], wire['priceText'], wire['priceUnit']], <Object?>[null, '', 'perMonth']);
    });
  });

  // Goods E8 (PLAN-E10 §3, 5 Dec 2026). The opener writes the stored price as `_plain(existing.price)` (a whole number without «.0», a fraction as it is), and the
  // SEND reads the box in `listingSentShape`. Nothing pinned either end for a price with halalas: a `toInt()` in the opener (pathwalk's PROP-NUM-A defect on the
  // property form) or a `.truncate()` in the send would change a seller's price with no word. Each row is the box and the body written out by hand, and the wire
  // is read through `jsonEncode`, never `==` (4500 == 4500.0 in Dart).
  group('E8: an edit keeps the price it opened with', () {
    for (final (num, String, String) row in <(num, String, String)>[(4500.46, '4500.46', '4500.46'), (4500, '4500', '4500'), (4500.0, '4500', '4500')]) {
      testWidgets('STORED ${row.$1} (${row.$1.runtimeType}) opens «${row.$2}» and an untouched save sends ${row.$3}', (WidgetTester tester) async {
        final Listing old = savedListing(type: 'cement', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 3, price: row.$1, priceText: '');
        if (row.$1 is double) expect(old.price, isA<double>(), reason: 'precondition: the model keeps a double a double, so the row can tell 4500 from 4500.0');
        final ApiWrites api = await openGoodsForm(tester, existing: old);
        await nextStep(tester, 2);
        expect(textOf(tester, 'goods-price'), row.$2, reason: 'the opener shows the stored price as written, a whole one without «.0»');
        await nextStep(tester, 2);
        await sendForm(tester, edit: true);
        final Map<String, dynamic> wire = wireBodyOf(sentOne(api, edit: true), edit: true);
        expect(jsonEncode(wire['price']), row.$3, reason: 'the price on the wire, as JSON writes it');
        expect(wire['priceText'], '', reason: 'a stored price with no words sends none');
      });
    }
  });

  group('«السعر قابل للتفاوض» is an offer\'s, not a wish\'s (§3.3)', () {
    testWidgets('AN OLD WISH THAT WAS SAVED «قابل للتفاوض» (the old form showed the switch to it) IS SENT WITHOUT, and its step 3 has no switch', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'cement', offer: ListingOfferType.wantedBuy, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 50, price: 900, priceNegotiable: true));
      await nextStep(tester, 2);
      expect(find.text('السعر قابل للتفاوض'), findsNothing);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).priceNegotiable, isFalse);
    });

    testWidgets('A RENT KEEPS ITS «قابل للتفاوض», and its switch is drawn', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: ListingOfferType.rent, priceUnit: ListingPriceUnit.perDay, price: 450, priceNegotiable: true));
      await nextStep(tester, 2);
      expect(find.text('السعر قابل للتفاوض'), findsOneWidget);
      expect(tester.widget<Switch>(find.byType(Switch).last).value, isTrue);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).priceNegotiable, isTrue);
    });
  });

  group('§10.5, S35: editing a sale or a rent into a wish takes its photographs off, and asks first', () {
    testWidgets('«متابعة» TAKES THEM OFF: the good is sent as a wish with none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'cement', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 50, price: 900));
      await tapKey(tester, 'offer-choice-wanted');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('إعلان «مطلوب» لا يحمل صورًا، وستُزال صور هذا الإعلان. متابعة؟'), findsOneWidget);
      await tester.tap(find.text('متابعة'));
      await tester.pumpAndSettle();
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-wanted'))).selected, isTrue);
      await nextStep(tester);
      await answerStepTwo(tester, 'cement', ListingOfferType.wantedBuy);
      await nextStep(tester);
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '50');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object>[sent.offerType, sent.images, sent.uploadIds], <Object>[ListingOfferType.wantedBuy, <String>[], <String?>[]]);
    });

    testWidgets('«إلغاء» KEEPS THE GOOD AS IT WAS: still a sale, still photographed', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'cement', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 50, price: 900));
      await tapKey(tester, 'offer-choice-wanted');
      await tester.pump(const Duration(milliseconds: 300));
      await tester.tap(find.text('إلغاء'));
      await tester.pumpAndSettle();
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-sale'))).selected, isTrue);
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('offer-choice-wanted'))).selected, isFalse);
      expect(find.text('إعلان «مطلوب» لا يحمل صورًا، وستُزال صور هذا الإعلان. متابعة؟'), findsNothing);
    });

    testWidgets('A NEW GOOD, WITH NOTHING TO LOSE, IS NOT ASKED', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'cement', 'مطلوب');
      expect(find.text('متابعة'), findsNothing);
    });
  });
}
