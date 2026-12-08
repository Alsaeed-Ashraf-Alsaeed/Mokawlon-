// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The API's stamps are UTC; a day cut from the string is the UTC day, which between midnight and
// three in the morning in Riyadh is the day before (main2's finding on the complaints register,
// 3 Nov, and the same cut on a review's date and an offer's fallback title). The helper turns an
// instant into Riyadh's wall clock and leaves everything that is not an instant as it was.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/riyadh_time.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' show quoteNow;
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

void main() {
  test('an instant after 21:00 UTC is the NEXT day in Riyadh, to the day and to the minute', () {
    expect(riyadhDay('2026-11-09T22:30:00.000Z'), '2026-11-10');
    expect(riyadhMinute('2026-11-02T22:30:00.000Z'), '2026-11-03 01:30');
  });

  test('an instant before 21:00 UTC is the same day, three hours on', () {
    expect(riyadhDay('2026-11-09T20:59:00.000Z'), '2026-11-09');
    expect(riyadhMinute('2026-11-09T20:59:00.000Z'), '2026-11-09 23:59');
  });

  test('an offset other than Z is honoured', () {
    expect(riyadhMinute('2026-11-09T23:30:00+01:00'), '2026-11-10 01:30');
    expect(riyadhMinute('2026-11-10T01:30:00+03:00'), '2026-11-10 01:30');
  });

  test('what is not an instant is cut as it is: a stored day, a stamp from before the new backend, a short or empty string', () {
    expect(riyadhDay('2026-11-09'), '2026-11-09', reason: 'a day is not an instant: no zone to move from');
    expect(riyadhDay('2026-09-01 22:30:00.000'), '2026-09-01');
    expect(riyadhMinute('2026-09-01 22:30:00.000'), '2026-09-01 22:30');
    expect(riyadhDay('أمس'), 'أمس');
    expect(<String>[riyadhDay(''), riyadhMinute('')], <String>['', '']);
  });

  test("an offer with no summary is titled by its project's day in Riyadh, written as the card's other dates are (N5: «7 ديسمبر», the "
      "year only when it is not this year's)", () {
    final DateTime Function() was = quoteNow;
    addTearDown(() => quoteNow = was);
    quoteNow = () => DateTime.utc(2026, 12, 7, 9);
    MyOffer at(String serviceDate) => MyOffer(
          application: ServiceApplication.fromJson(<String, dynamic>{'status': 'pending'}),
          customerPhone: '',
          serviceDate: serviceDate,
        );
    expect(at('2026-11-09T22:30:00.000Z').title, 'مشروع بتاريخ 10 نوفمبر', reason: '01:30 in Riyadh on the 10th');
    expect(at('2025-11-09T22:30:00.000Z').title, 'مشروع بتاريخ 10 نوفمبر 2025', reason: 'another year says it');
    expect(at('2026-12-07T09:00:00.000Z').title, isNot(contains('07-12')), reason: 'the walk\'s «07-12-2026»');
    // Riyadh's new year comes three hours before the phone's on UTC: a project of 1 Jan in Riyadh, read at 22:00 UTC on 31 Dec, is this year's.
    quoteNow = () => DateTime.utc(2026, 12, 31, 22);
    expect(at('2026-12-31T21:30:00.000Z').title, 'مشروع بتاريخ 1 يناير', reason: 'today in Riyadh is 1 Jan 2027');
    expect(at('').title, 'مشروع بتاريخ ', reason: 'no day: as it was');
  });

  testWidgets('a review written at 01:30 in Riyadh is dated that day, not the day before', (WidgetTester tester) async {
    final RateModel review = RateModel.fromJson(<String, dynamic>{
      'rate': 5,
      'body': 'عمل ممتاز',
      'date': '2026-11-09T22:30:00.000Z',
      'raterName': 'عميل',
      'rateAdderPhone': '',
    });
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Scaffold(body: ReviewTile(review: review, reportable: false)),
      ),
    ));
    expect(find.textContaining('10 نوفمبر 2026'), findsOneWidget);
    expect(find.textContaining('9 نوفمبر'), findsNothing, reason: 'not the UTC day');
    expect(find.textContaining('2026-11-'), findsNothing, reason: 'F30: no ISO day in the sentence');
  });
}
