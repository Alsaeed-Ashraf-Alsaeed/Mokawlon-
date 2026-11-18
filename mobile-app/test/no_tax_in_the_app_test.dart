// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart' as goods;
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/projects/project_schema.dart' as projects;
import 'package:real_state/ui/widgets/quotes/quote_widgets.dart';

// The owner, 18 Nov 2026, first-hand: every tax mention removed from the app («can you remove them all? without
// affecting a single thing in the app?» → «yes»). App only: the wire, the server and every stored value are as they
// were; the app asks and shows none of it. The offer sheet and the contractor's offer page are held in
// board_quote_screens_test.dart and quote_journey_test.dart; the ranking in quote_breakdown_test.dart.

bool _taxWord(String s) => s.contains('ضريب') || s.contains('زكاة');

Iterable<String> _words(goods.SpecField f) sync* {
  yield f.label;
  yield* f.options;
  if (f.unit != null) yield f.unit!;
}

void main() {
  test('no project question, in any type and scope, asks about tax or zakat', () {
    int seen = 0;
    for (final projects.ProjectTypeSpec spec in projects.kProjectTypes.values) {
      for (final projects.ProjectScope scope in projects.ProjectScope.values) {
        for (final goods.SpecField f in projects.fieldsFor(spec, scope)) {
          seen++;
          expect(f.key, isNot('invoiceRequired'), reason: '${spec.key}/${scope.name}');
          for (final String w in _words(f)) {
            expect(_taxWord(w), isFalse, reason: '${spec.key}/${scope.name}: ${f.key} «$w»');
          }
        }
      }
    }
    expect(seen, greaterThan(100), reason: 'the walk read the catalogue');
  });

  test('no goods question, in any type and offer, asks about tax', () {
    int seen = 0;
    for (final goods.ListingTypeSpec spec in goods.kListingTypes.values) {
      for (final goods.ListingOfferType offer in goods.ListingOfferType.values) {
        for (final goods.SpecField f in goods.fieldsFor(spec, offer)) {
          seen++;
          expect(<String>['vatIncluded', 'hasInvoice'], isNot(contains(f.key)), reason: '${spec.key}/${offer.name}');
          for (final String w in _words(f)) {
            expect(_taxWord(w), isFalse, reason: '${spec.key}/${offer.name}: ${f.key} «$w»');
          }
        }
      }
    }
    expect(seen, greaterThan(100), reason: 'the walk read the catalogue');
  });

  test('a project stored with «شهادة زكاة» reads without it; the other answers stay', () {
    expect(projects.projectAnswerText(<String>['سجل تجاري', 'شهادة زكاة', 'شهادة سعودة'], null), 'سجل تجاري، شهادة سعودة');
    expect(projects.projectAnswerText(<String>['شهادة زكاة'], null), '');
    expect(projects.projectAnswerText(<String>['سجل تجاري'], null), 'سجل تجاري');
    expect(projects.projectAnswerText(true, null), 'نعم');
    expect(projects.projectAnswerText(12, 'م'), '12 م');
  });

  testWidgets('the customer\'s offer card of an offer stored «غير شامل» shows its price and no tax', (WidgetTester tester) async {
    await tester.pumpWidget(
      ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SingleChildScrollView(
                child: QuoteLine(
                  application: ServiceApplication.fromJson(<String, dynamic>{
                    'contractorPhone': '+966500000001',
                    'contractorName': 'مقاول',
                    'message': 'عرض',
                    'date': '2026-08-20 10:00:00.000',
                    'status': 'pending',
                    'price': 100000,
                    'durationDays': 30,
                    'materials': 'included',
                    'vat': 'excluded',
                    'vatRate': 15,
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    expect(find.textContaining('100,000', findRichText: true), findsWidgets, reason: 'the card is drawn');
    expect(find.textContaining('مدة التنفيذ', findRichText: true), findsOneWidget, reason: 'the terms row is drawn');
    expect(find.textContaining('ضريب', findRichText: true), findsNothing);
    expect(find.textContaining('115,000', findRichText: true), findsNothing);
  });
}
