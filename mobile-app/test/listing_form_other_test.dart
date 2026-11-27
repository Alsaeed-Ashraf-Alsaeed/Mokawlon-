// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أخرى» IN THE GOODS FORM (goods plan B5; the owner, 10 Nov 2026: «add other with every select»): every choice and multi-choice of step 2 and step 3 ends with «أخرى» and a box to say what it is, but the two answers the board
// indexes; a written «أخرى: …» is sent, a bare one is marked and blocks «التالي», a declared plain «أخرى» of an old row stays a good answer, and a pick that opens the box on the foot of the screen scrolls to it (§8.2).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
  });

  group('«أخرى» opens a box to write in, on every choice and multi-choice (owner, 10 Nov 2026), but the two the board indexes', () {
    ListingOfferType rent() => ListingOfferType.rent;

    testWidgets('every choice has the «أخرى» chip once, and «الحالة» and «نطاق التوصيل» have none', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.sale));
      for (final SpecField f in askedInStepTwo(kListingTypes['excavator']!, ListingOfferType.sale)) {
        if (f.kind != SpecKind.choice && f.kind != SpecKind.multiChoice) continue;
        final List<String> chips = chipsOf(tester, scopeOf('excavator', ListingOfferType.sale, f.key));
        expect(chips.where((String c) => c == 'أخرى').length, listingAcceptsOther(f) ? 1 : 0, reason: f.key);
        if (listingAcceptsOther(f)) expect(chips.last, 'أخرى', reason: '${f.key}: «أخرى» is the last');
      }
      expect(listingAcceptsOther(kCommonFields.firstWhere((SpecField f) => f.key == 'condition')), isFalse);
      expect(listingAcceptsOther(kSupplyFields.firstWhere((SpecField f) => f.key == 'deliveryScope')), isFalse);
    });

    testWidgets('A WRITTEN «أخرى: …» IS SENT, as the property form sends it', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('excavator', rent()));
      final Finder scope = scopeOf('excavator', rent(), 'sellerKind');
      await tester.tap(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip'))));
      await tester.pump();
      expect(inside(scope, find.byKey(const ValueKey<String>('spec-other-text'))), findsOneWidget, reason: 'the box is open');
      await tester.enterText(inside(scope, find.byKey(const ValueKey<String>('spec-other-text'))), 'مالك الموقع');
      await tester.pump();
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['sellerKind'], 'أخرى: مالك الموقع');
    });

    testWidgets('a multi-choice holds one written «أخرى: …» among its options, and sends it', (WidgetTester tester) async {
      final ApiWrites api = await openStepTwo(tester, stepTwoDraft('excavator', rent()));
      final Finder scope = scopeOf('excavator', rent(), 'attachmentsIncluded');
      await tester.tap(inside(scope, find.widgetWithText(ChoiceChip, 'كسارة')));
      await tester.pump();
      await tester.tap(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip'))));
      await tester.pump();
      await tester.enterText(inside(scope, find.byKey(const ValueKey<String>('spec-other-text'))), 'مكنسة');
      await tester.pump();
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['attachmentsIncluded'], <String>['كسارة', 'أخرى: مكنسة']);
    });

    testWidgets('A BARE «أخرى» IS MARKED AND BLOCKS «التالي»: «اكتب ما تقصده في «أخرى»», under the question, and once something is written it goes', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', rent()));
      final Finder scope = scopeOf('excavator', rent(), 'sellerKind');
      await tester.tap(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip'))));
      await tester.pump();
      await nextStep(tester);
      expect(stepTwoTitle, findsOneWidget, reason: 'the step does not move on');
      expectMarked(tester, 'spec:sellerKind', 'صفة المعلن: اكتب ما تقصده في «أخرى»');
      await tester.enterText(inside(scope, find.byKey(const ValueKey<String>('spec-other-text'))), 'مالك');
      await tester.pump();
      expect(markUnder(tester, 'spec:sellerKind'), isNull, reason: 'the mark goes when its field changes');
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — مدة الإيجار والسعر'), findsOneWidget);
    });

    testWidgets('a bare «أخرى» of a question that LISTS «أخرى» itself is marked the same way, when the seller picked it (the owner: «add other with every select»)', (WidgetTester tester) async {
      // «التوفر» lists «أخرى» among its options, and the shared check passes a listed answer: a pick in this form is still half made.
      expect(kSupplyFields.firstWhere((SpecField f) => f.key == 'availability').options, contains('أخرى'));
      await openStepTwo(tester, stepTwoDraft('excavator', rent()));
      final Finder scope = scopeOf('excavator', rent(), 'availability');
      await tester.tap(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip'))));
      await tester.pump();
      await nextStep(tester);
      expect(stepTwoTitle, findsOneWidget);
      expectMarked(tester, 'spec:availability', 'التوفر: اكتب ما تقصده في «أخرى»');
    });

    testWidgets('A DECLARED PLAIN «أخرى» OF AN OLD ROW STAYS A GOOD ANSWER: an edit of a hire that said «أخرى» for its «التوفر» goes on', (WidgetTester tester) async {
      final Listing old = savedListing(
        type: 'excavator',
        offer: ListingOfferType.rent,
        priceUnit: ListingPriceUnit.perDay,
        price: 450,
        specs: <String, dynamic>{...filledSpecs(kListingTypes['excavator']!, ListingOfferType.rent), 'availability': 'أخرى', 'sellerKind': 'أخرى'},
      );
      await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1);
      expect(chipsOf(tester, scopeOf('excavator', ListingOfferType.rent, 'availability')), contains('أخرى'));
      await nextStep(tester);
      expect(find.text('الخطوة 3 من 5 — مدة الإيجار والسعر'), findsOneWidget, reason: 'an answer saved long ago is not refused when the seller edits something else');
    });

    testWidgets('«أخرى» of a question of step 3 (the way of paying) has its box, and what is written is sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: stepTwoDraft('excavator', rent()), screen: kTallStep, openOnStep: 2);
      final Finder scope = scopeOf('excavator', rent(), '3|paymentTerms');
      await tester.tap(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip'))));
      await tester.pump();
      await tester.enterText(inside(scope, find.byKey(const ValueKey<String>('spec-other-text'))), 'شيك مصدق');
      await tester.pump();
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(sentOne(api).specs['paymentTerms'], 'أخرى: شيك مصدق');
    });
  });


  group('a pick that turns an answer into «أخرى» brings its box into view (§8.2): only down, only when the box is not on the screen', () {
    /// The chip «أخرى» of [scope] put at the foot of the view, so the box it opens is below the foot.
    Future<void> chipAtTheFoot(WidgetTester tester, Finder scope) async {
      final Finder other = inside(scope, find.byKey(const ValueKey<String>('spec-other-chip')));
      await bringIntoView(tester, other);
      final Rect view = stepView(tester);
      final ScrollPosition position = tester.state<ScrollableState>(find.descendant(of: stepScroll, matching: find.byType(Scrollable)).first).position;
      position.jumpTo(position.pixels + (tester.getRect(other).bottom - (view.bottom - 2)));
      await tester.pump();
    }

    Future<void> frames(WidgetTester tester) async {
      for (int i = 0; i < 12; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('THE BOX OPENS BELOW THE FOOT: the list scrolls to it, about an eighth from the top', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.rent), screen: const Size(400, 520));
      final Finder scope = scopeOf('excavator', ListingOfferType.rent, 'sellerKind');
      await chipAtTheFoot(tester, scope);
      final Rect view = stepView(tester);
      final double before = stepOffset(tester);
      await tester.tap(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip'))));
      await tester.pump();
      final Finder box = inside(scope, find.byKey(const ValueKey<String>('spec-other-text')));
      expect(box, findsOneWidget);
      expect(tester.getRect(box).top, greaterThanOrEqualTo(view.bottom - 48), reason: 'CONTROL: the box opens at the foot of the screen or under it');
      await frames(tester);
      expect(stepOffset(tester), greaterThan(before), reason: 'the list scrolled down');
      expect(tester.getRect(box).top - view.top, closeTo(view.height * 0.12, 3), reason: 'to about an eighth of the view from the top');
    });

    testWidgets('A BOX ALREADY ON THE SCREEN does not move the list', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.rent), screen: const Size(400, 640));
      final Finder scope = scopeOf('excavator', ListingOfferType.rent, 'sellerKind');
      final Finder other = inside(scope, find.byKey(const ValueKey<String>('spec-other-chip')));
      await bringIntoView(tester, other);
      // The chip near the top of the view: the box is well inside.
      final Rect view = stepView(tester);
      final ScrollPosition position = tester.state<ScrollableState>(find.descendant(of: stepScroll, matching: find.byType(Scrollable)).first).position;
      position.jumpTo(position.pixels + (tester.getRect(other).top - (view.top + 40)));
      await tester.pump();
      final double before = stepOffset(tester);
      await tester.tap(other);
      await tester.pump();
      final Finder box = inside(scope, find.byKey(const ValueKey<String>('spec-other-text')));
      expect(tester.getRect(box).bottom, lessThan(view.bottom - 48), reason: 'CONTROL: the box opens well inside the view');
      await frames(tester);
      expect(stepOffset(tester), before);
    });

    testWidgets('typing in the box, or taking «أخرى» away, scrolls nothing: only the pick that opens it does', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', ListingOfferType.rent), screen: const Size(400, 520));
      final Finder scope = scopeOf('excavator', ListingOfferType.rent, 'sellerKind');
      await chipAtTheFoot(tester, scope);
      await tester.tap(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip'))));
      await tester.pump();
      await frames(tester);
      final double landed = stepOffset(tester);
      await tester.enterText(inside(scope, find.byKey(const ValueKey<String>('spec-other-text'))), 'مالك');
      await frames(tester);
      expect(stepOffset(tester), landed);
    });
  });

}
