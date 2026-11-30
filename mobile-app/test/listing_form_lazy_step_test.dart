// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GOODS FORM'S STEPS ARE LAZY LISTS (goods plan B7, review M3). A step builds only what is near the screen: the biggest, step 2 of an excavator for rent (28 questions; a tower crane for rent was as big until C1 stopped asking it its outriggers and its reach, and went one under with C2, which stopped asking it «صالحة للاستخدام الداخلي»; 30 since B5 narrowed what a
// hire is asked, 34 before), is about 4,300 elements built whole (4,800 before) and about 850 lazy, and every tap on a chip or key in a field builds the page again. A scroll to a field far below the screen (a field marked
// at «التالي», one a send found in a step already passed) needs that field built, so the list builds EVERY field while such a scroll runs and goes back to lazy when it has landed.
// The view is the phone's, 411 x 914. `find` does not see what a lazy list built beyond the screen unless it is told so, so the elements are counted by walking the tree.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

import 'goods_form_harness.dart';

const Size _phone = Size(411, 914);

/// Frames, not settling: a step that holds a photograph never stops animating.
Future<void> frames(WidgetTester tester, [int n = 14]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Every element the step's list holds: built, on the screen or beyond it.
int elementsBuilt(WidgetTester tester) {
  int n = 0;
  void visit(Element e) {
    n++;
    e.visitChildren(visit);
  }

  tester.element(stepScroll).visitChildren(visit);
  return n;
}

/// The questions step 2 asks of an excavator for rent, which is the biggest step of the form (28; a tower crane for rent asks 27).
List<SpecField> get _asked => askedInStepTwo(kListingTypes['excavator']!, ListingOfferType.rent);

/// The last question of step 2 that is required: the farthest down the screen a mark can be.
SpecField get _lastRequired => _asked.lastWhere((SpecField f) => f.required);

/// An excavator for rent, every question of step 2 answered but [without], the place, the title and a photograph, the period picked.
Map<String, dynamic> _bigDraft({String? without}) {
  final Map<String, dynamic> specs = filledSpecs(kListingTypes['excavator']!, ListingOfferType.rent);
  if (without != null) specs.remove(without);
  return <String, dynamic>{...placeAndTitleDraft(), 'typeKey': 'excavator', 'offer': 'rent', 'offerChoice': 'rent', 'period': 'perDay', 'specs': specs};
}

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(session.restore);

  testWidgets('CONTROL: an excavator for rent asks as much of step 2 as any other type and offer (28; a tower crane for hire is one under it at 27 since C2), and its last required question is far down', (WidgetTester tester) async {
    int most = 0;
    for (final ListingTypeSpec t in kListingTypes.values) {
      for (final ListingOfferType o in t.offerTypes) {
        if (!const <ListingOfferType>[ListingOfferType.sale, ListingOfferType.rent, ListingOfferType.wantedBuy, ListingOfferType.wantedRent].contains(o)) continue;
        final int n = askedInStepTwo(t, o).length;
        if (n > most) most = n;
      }
    }
    expect(_asked.length, most, reason: 'the biggest step there is');
    expect(_asked.length, 28, reason: 'the excavator for hire: C2 took a tower crane\'s «صالحة للاستخدام الداخلي» (27 left), so it is the one type that asks 28');
    expect(_asked.indexOf(_lastRequired), greaterThan(_asked.length - 9), reason: 'the last required question is among the last eight asked');
  });

  group('a step builds only what is near the screen', () {
    testWidgets('THE BIGGEST STEP, opened: its last question is not built, and the elements are a fraction of the whole step', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _bigDraft(), screen: _phone);
      await nextStep(tester);
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget);
      final int lazy = elementsBuilt(tester);
      // ignore: avoid_print
      print('LAZY: $lazy elements in step 2 of an excavator for rent at 411 x 914');
      expect(frameBuilt('spec:${_lastRequired.key}'), isFalse, reason: 'a question far below the screen has no element');
      expect(frameBuilt('spec:${_asked.first.key}'), isTrue, reason: 'CONTROL: the first question is on the screen');
      expect(lazy, lessThan(1500), reason: 'measured 846; built whole it is about 4,300');
    });

    testWidgets('WHILE A REVEAL RUNS the step builds every question; when it has landed it is lazy again', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _bigDraft(without: _lastRequired.key), screen: _phone);
      await nextStep(tester);
      await tester.tap(find.text('التالي'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      final int whole = elementsBuilt(tester);
      // ignore: avoid_print
      print('BUILT WHOLE (during a reveal): $whole elements');
      expect(whole, greaterThan(3500), reason: 'measured 4,247: every one of the 28 questions, with their chips');
      expect(frameBuilt('spec:${_asked.first.key}'), isTrue);
      expect(frameBuilt('spec:${_lastRequired.key}'), isTrue);
      await frames(tester);
      final int after = elementsBuilt(tester);
      // ignore: avoid_print
      print('LAZY AGAIN (reveal landed): $after elements');
      expect(after, lessThan(2500), reason: 'measured 1,451, about the last screen and a half');
      expect(frameBuilt('spec:${_asked.first.key}'), isFalse, reason: 'the questions far above the screen are let go again');
    });
  });

  group('a field far below the screen is scrolled to', () {
    testWidgets('«التالي» WITH THE LAST REQUIRED QUESTION OF THE BIGGEST STEP EMPTY brings it to about an eighth from the top of the phone\'s view', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _bigDraft(without: _lastRequired.key), screen: _phone);
      await nextStep(tester);
      expect(stepOffset(tester), 0);
      expect(frameBuilt('spec:${_lastRequired.key}'), isFalse, reason: 'CONTROL: it is not even built: the scroll must build it');
      await tester.tap(find.text('التالي'));
      await frames(tester);
      expectMarked(tester, 'spec:${_lastRequired.key}', 'اختر أقل مدة إيجار');
      final Rect view = stepView(tester);
      expect(frameRectOf(tester, 'spec:${_lastRequired.key}').top - view.top, closeTo(view.height * 0.12, 2), reason: '12% of the view, 300 ms, easeOutCubic');
      expect(stepOffset(tester), greaterThan(3000), reason: 'it came from the top of a 4,000 px step');
    });

    testWidgets('A SEND FROM THE LAST STEP that finds it empty takes the seller back to step 2 and to the far question', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _bigDraft(without: _lastRequired.key), screen: _phone, openOnStep: 4);
      await tester.tap(find.text('إرسال للمراجعة'));
      await frames(tester, 20);
      expect(find.text('الخطوة 2 من 5 — المواصفات'), findsOneWidget);
      expectMarked(tester, 'spec:${_lastRequired.key}', 'اختر أقل مدة إيجار', banner: false);
      expect(bannerText(tester), 'الخطوة 2: اختر أقل مدة إيجار');
      final Rect view = stepView(tester);
      expect(frameRectOf(tester, 'spec:${_lastRequired.key}').top - view.top, closeTo(view.height * 0.12, 2));
      expect(api.published, isEmpty);
    });
  });
}
