// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A SITE VISIT IS A TIME IN RIYADH, picked and drawn on Riyadh's clock on any phone (the path walk of 22 Nov 2026, B01: the
// customer picked «الثلاثاء 24 نوفمبر 10:00 ص» on an Android set to Riyadh; after a reload both phones drew «7:00 ص», the API's
// UTC read as the clock; and the pickers built a PHONE-local moment, so an iPhone on UTC+1 sent a visit two hours off what was
// picked). Every fixture here is an instant (UTC, or an offset), so each holds whatever zone the machine running it is set to:
// run it under TZ=UTC, TZ=Europe/Paris and TZ=America/New_York and it answers the same.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/riyadh_time.dart';
import 'package:real_state/ui/widgets/quotes/offer_updates.dart';
import 'package:real_state/ui/widgets/quotes/offer_path.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';

ServiceApplication _offer(String visitAt, {String status = 'proposed', bool? mine = false}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorPhone': '', 'status': 'pending',
      'message': 'عرض', 'price': 40000, 'date': '2026-11-20T10:00:00.000Z',
      'visitAt': visitAt, 'visitStatus': status, 'visitProposedByMe': mine,
    });

/// Opens the two pickers from a button, reads what they open on, says yes to both (or picks [tapDay] first), and answers what
/// [pickSiteVisit] answered.
Future<({DateTime? picked, DateTime firstDay, DateTime openDay, TimeOfDay openTime})> _pick(
  WidgetTester tester, {
  required DateTime now,
  DateTime? initial,
  String? tapDay,
}) async {
  DateTime? picked;
  bool done = false;
  await tester.pumpWidget(MaterialApp(
    home: Scaffold(
      body: Builder(
        builder: (BuildContext context) => TextButton(
          onPressed: () async {
            picked = await pickSiteVisit(context, initial: initial, now: now);
            done = true;
          },
          child: const Text('موعد'),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('موعد'));
  await tester.pumpAndSettle();
  final DatePickerDialog dates = tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
  if (tapDay != null) {
    await tester.tap(find.text(tapDay));
    await tester.pumpAndSettle();
  }
  await tester.tap(find.text('التالي'));
  await tester.pumpAndSettle();
  final TimePickerDialog times = tester.widget<TimePickerDialog>(find.byType(TimePickerDialog));
  await tester.tap(find.text('تأكيد'));
  await tester.pumpAndSettle();
  expect(done, isTrue, reason: 'both pickers answered');
  return (picked: picked, firstDay: dates.firstDate, openDay: dates.initialDate!, openTime: times.initialTime);
}

void main() {
  test('THE MOMENT DRAWN is Riyadh\'s: 07:00 UTC is «10:00 ص», a late UTC evening is the next day there, an offset is honoured',
      () {
    expect(formatVisitMoment(DateTime.utc(2026, 11, 24, 7)), 'الثلاثاء 24 نوفمبر، 10:00 ص', reason: 'B01: the walk\'s visit');
    expect(formatVisitMoment(DateTime.parse('2026-11-24T07:00:00.000Z')), 'الثلاثاء 24 نوفمبر، 10:00 ص',
        reason: 'as the API sends it');
    expect(formatVisitMoment(DateTime.parse('2026-11-24T08:00:00+01:00')), 'الثلاثاء 24 نوفمبر، 10:00 ص',
        reason: 'the same instant from a phone on UTC+1');
    expect(formatVisitMoment(DateTime.utc(2026, 11, 23, 22, 30)), 'الثلاثاء 24 نوفمبر، 1:30 ص',
        reason: '22:30 UTC on Monday is 01:30 on Tuesday in Riyadh');
    expect(formatVisitMoment(DateTime.utc(2026, 11, 24, 13, 5)), 'الثلاثاء 24 نوفمبر، 4:05 م');
    expect(formatVisitMoment(DateTime.utc(2026, 11, 24, 9)), 'الثلاثاء 24 نوفمبر، 12:00 م', reason: 'noon is «م»');
    expect(formatVisitMoment(DateTime.utc(2026, 11, 23, 21)), 'الثلاثاء 24 نوفمبر، 12:00 ص', reason: 'midnight is «ص»');
  });

  test('THE TWO HELPERS are each other\'s inverse: Riyadh\'s clock at an instant, and the instant Riyadh\'s clock names', () {
    expect(riyadhMoment(2026, 11, 24, 10), DateTime.utc(2026, 11, 24, 7));
    expect(riyadhMoment(2026, 11, 24, 1, 30), DateTime.utc(2026, 11, 23, 22, 30));
    expect(riyadhMoment(2026, 11, 24, 10).isUtc, isTrue);
    final DateTime clock = riyadhClock(riyadhMoment(2026, 11, 24, 1, 30));
    expect(<int>[clock.year, clock.month, clock.day, clock.hour, clock.minute], <int>[2026, 11, 24, 1, 30]);
  });

  testWidgets('THE CARD says the visit at Riyadh\'s time, proposed and confirmed', (WidgetTester tester) async {
    Future<void> card(ServiceApplication a) => tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: Scaffold(
                body: SiteVisitCard(application: a, myPhone: '', onPropose: (_) {}, onRespond: (_) {}),
              ),
            ),
          ),
        ));
    await card(_offer('2026-11-24T07:00:00.000Z'));
    expect(find.text('الثلاثاء 24 نوفمبر، 10:00 ص'), findsOneWidget);
    expect(find.textContaining('7:00'), findsNothing, reason: 'B01: the UTC hour');
    await card(_offer('2026-11-24T07:00:00.000Z', status: 'confirmed'));
    expect(find.text('معاينة الموقع: الثلاثاء 24 نوفمبر، 10:00 ص'), findsOneWidget);
  });

  test('THE CONTRACTOR\'S «ما الجديد» line and the offer\'s path say the same Riyadh moment and day', () {
    final OfferUpdate line = offerUpdatesFor(_offer('2026-11-23T22:30:00.000Z')).singleWhere((OfferUpdate u) => u.what == 'visit');
    expect(line.detail, 'الثلاثاء 24 نوفمبر، 1:30 ص');
    final AskedService project = AskedService.fromJson(<String, dynamic>{
      'apiId': 'p-1', 'customerPhone': '', 'date': '2026-11-20T10:00:00.000Z', 'serviceDetails': 'ترميم', 'status': 'open',
      'isOpen': true, 'services': <String>['سباكة'],
    });
    final OfferPathItem visit = offerPathItems(_offer('2026-11-23T22:30:00.000Z'),
            viewerIsCustomer: false, now: DateTime.utc(2026, 11, 22, 9), projectClosed: !project.isOpen, visit: const SizedBox())
        .singleWhere((OfferPathItem s) => s.title == 'العميل اقترح زيارة الموقع');
    expect(visit.sub, '24 نوفمبر — بانتظار تأكيدك', reason: 'the day in Riyadh, not the UTC 23rd');
  });

  group('THE PICKERS ask for a day and a time in Riyadh, and answer the instant they name', () {
    testWidgets('tomorrow at ten in Riyadh by default, never before Riyadh\'s today; yes to both is 07:00 UTC',
        (WidgetTester tester) async {
      final r = await _pick(tester, now: DateTime.utc(2026, 11, 22, 9));
      expect(r.firstDay, DateTime(2026, 11, 22));
      expect(r.openDay, DateTime(2026, 11, 23));
      expect(r.openTime, const TimeOfDay(hour: 10, minute: 0));
      expect(r.picked, DateTime.utc(2026, 11, 23, 7), reason: '10:00 in Riyadh on the 23rd');
      expect(formatVisitMoment(r.picked!), 'الاثنين 23 نوفمبر، 10:00 ص', reason: 'and it is drawn as it was picked');
    });

    testWidgets('after 21:00 UTC it is already tomorrow in Riyadh: the day the pickers count from is Riyadh\'s',
        (WidgetTester tester) async {
      // 22:00 UTC on Sunday the 22nd is 01:00 on Monday the 23rd in Riyadh; a phone on UTC or west of it is still on the 22nd.
      final r = await _pick(tester, now: DateTime.utc(2026, 11, 22, 22));
      expect(r.firstDay, DateTime(2026, 11, 23));
      expect(r.openDay, DateTime(2026, 11, 24));
      expect(r.picked, DateTime.utc(2026, 11, 24, 7));
    });

    testWidgets('a day picked is that day in Riyadh', (WidgetTester tester) async {
      final r = await _pick(tester, now: DateTime.utc(2026, 11, 22, 9), tapDay: '26');
      expect(r.picked, DateTime.utc(2026, 11, 26, 7));
    });

    testWidgets('a visit still ahead opens the pickers on its own Riyadh day and hour; one gone opens on tomorrow at ten',
        (WidgetTester tester) async {
      final r = await _pick(tester, now: DateTime.utc(2026, 11, 22, 9), initial: DateTime.utc(2026, 11, 23, 22, 30));
      expect(r.openDay, DateTime(2026, 11, 24), reason: '22:30 UTC on the 23rd is the 24th in Riyadh');
      expect(r.openTime, const TimeOfDay(hour: 1, minute: 0));
      expect(r.picked, DateTime.utc(2026, 11, 23, 22), reason: '01:00 in Riyadh on the 24th');
      final gone = await _pick(tester, now: DateTime.utc(2026, 11, 22, 9), initial: DateTime.utc(2026, 11, 20, 7));
      expect(<Object>[gone.openDay, gone.openTime], <Object>[DateTime(2026, 11, 23), const TimeOfDay(hour: 10, minute: 0)]);
    });
  });
}
