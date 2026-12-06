// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A WISH IS NOT AN OFFER (goods D1). Someone posting «مطلوب» was told about «ما تعرضه» and «نوع المعروض» on step 1, and «كل عرض» on step 5. The words
// about the item now follow the mode, as the page's title already did (no mode yet: the sale's words); the question that picks the mode is «نوع الإعلان»,
// because one of its chips is «مطلوب»; and the form's own lines (the review note, the toasts) say «إعلان» in every mode, as the property form says them.
// Every expectation is a literal written here.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552170078 through goods_form_harness.dart).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const String _saleFamily = 'نوع المعروض';
const String _saleFamilyHint = 'اختر ما ينطبق على ما تعرضه: مواد بناء، أو معدة، أو عدة وأداة، أو قطعة غيار';
const String _saleTypeHint = 'اختر الأقرب لما تعرضه، فالأسئلة التالية تتغير حسبه';
const String _wishFamily = 'نوع المطلوب';
const String _wishFamilyHint = 'اختر ما ينطبق على ما تطلبه: مواد بناء، أو معدة، أو عدة وأداة، أو قطعة غيار';
const String _wishTypeHint = 'اختر الأقرب لما تطلبه، فالأسئلة التالية تتغير حسبه';

/// Every text drawn now that holds [part], offstage too.
List<String> _textsHolding(String part) => <String>[
      for (final Element e in find.byType(Text, skipOffstage: false).evaluate())
        if (((e.widget as Text).data ?? (e.widget as Text).textSpan?.toPlainText() ?? '').contains(part)) (e.widget as Text).data ?? (e.widget as Text).textSpan!.toPlainText(),
    ];

void main() {
  testWidgets('STEP 1: before a mode the sale\'s words (CONTROL); after «مطلوب» the words about the item say what is WANTED; back to «للبيع», the sale\'s again', (WidgetTester tester) async {
    await openGoodsForm(tester);
    expect(find.text('الخطوة 1 من 5 — الصنف ونوع الإعلان'), findsOneWidget);
    await tapChip(tester, 'الأسمنت والروابط');
    await tapChip(tester, 'أسمنت');
    expect(find.text(_saleFamily), findsOneWidget, reason: 'CONTROL: no mode yet, the sale\'s words (as the page\'s title «أضف عرضًا للسوق»)');
    expect(find.text(_saleFamilyHint), findsOneWidget);
    expect(find.text(_saleTypeHint), findsOneWidget);
    expect(find.text('نوع الإعلان'), findsOneWidget, reason: 'the question whose chips are للبيع and مطلوب');
    expect(find.text('نوع العرض'), findsNothing);

    await tapKey(tester, 'offer-choice-wanted');
    expect(find.text(_wishFamily), findsOneWidget);
    expect(find.text(_wishFamilyHint), findsOneWidget);
    expect(find.text(_wishTypeHint), findsOneWidget);
    expect(_textsHolding('تعرضه'), isEmpty, reason: 'a wish is told about nothing it offers');
    expect(_textsHolding('المعروض'), isEmpty);
    expect(find.text('الخطوة 1 من 5 — الصنف ونوع الإعلان'), findsOneWidget);

    await tapKey(tester, 'offer-choice-sale');
    expect(find.text(_saleFamily), findsOneWidget, reason: 'the words follow the mode back');
    expect(find.text(_saleFamilyHint), findsOneWidget);
    expect(find.text(_saleTypeHint), findsOneWidget);
    expect(_textsHolding('تطلبه'), isEmpty);
  });

  for (final ListingOfferType offer in <ListingOfferType>[ListingOfferType.wantedBuy, ListingOfferType.sale]) {
    testWidgets('STEP 5 of a ${offer.name}: «يُراجع فريق مقاولون كل إعلان قبل نشره», no «كل عرض»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', offer), screen: kTallStep, openOnStep: 4);
      expect(_textsHolding('يُراجع فريق مقاولون كل إعلان قبل نشره.'), hasLength(1));
      expect(_textsHolding('كل عرض'), isEmpty);
    });
  }
}
