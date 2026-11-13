// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TAP GAP part 2 (owner, 7 Nov, first-hand: every tap opens the linked page; for the account a
// complaint is against, "The case's status only"): a complaint's notice opens the case for its two
// parties — the number, the status and the dates — and the complainant alone is pointed to its
// record. What the page must WITHHOLD is asserted as a whole set: every text on it is one of the
// page's words or the case's facts.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/my_complaint_case_api.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/pages/my_complaint_case_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The site's MY_COMPLAINT_COPY, written out rather than read from the app's map, so a word that
/// drifts fails here instead of agreeing with itself.
const Map<String, String> _siteCopy = <String, String>{
  'title': 'الشكوى',
  'caseNumber': 'رقم القيد',
  'status': 'الحالة',
  'registeredAt': 'تاريخ القيد',
  'dueAt': 'الموعد الملتزم به',
  'closedAt': 'تاريخ الإغلاق',
  'complainant': 'أنت مقدم هذه الشكوى. تابع سجل الإجراءات ورد عليها من صفحة متابعة الشكوى برقم القيد ورقم جوالك.',
  'track': 'متابعة الشكوى',
  'respondent': 'قُدّمت هذه الشكوى بحقك. تُعرض لك حالتها وتواريخها فقط.',
};

const String _caseId = '0b6f6a2e-3c1d-4e5f-8a9b-0c1d2e3f4a5b';

/// The door's answer, with what it must never carry planted beside it: if any of these reached the
/// page, the whole-set check below would find it.
Map<String, dynamic> _door({String role = 'respondent', String? closedAt}) => <String, dynamic>{
      'caseNumber': 'MK-2026-000123-K4QM',
      'role': role,
      'status': 'inReview',
      'statusLabel': 'قيد المعالجة',
      'registeredAt': '2026-11-07T10:41:00.000Z',
      'dueAt': '2026-11-20T22:30:00.000Z',
      'closedAt': closedAt,
      'complainantName': 'PLANTED-NAME',
      'complainantPhone': 'PLANTED-PHONE',
      'details': 'PLANTED-DETAILS',
      'files': <String>['PLANTED-FILE'],
    };

class _Door implements MyComplaintCaseApi {
  _Door(this.answer);
  final Future<MyComplaintCase?> Function(String id) answer;
  final List<String> asked = <String>[];
  @override
  Future<MyComplaintCase?> read(String id) {
    asked.add(id);
    return answer(id);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Inbox extends NotificationsCubit {
  @override
  void heardOfArrival() {}
}

Widget _app(Widget home) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: home),
    );

Set<String> _textsOnScreen(WidgetTester tester) => <String>{
      for (final Text t in tester.widgetList<Text>(find.byType(Text))) if (t.data != null) t.data!,
    };

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));
  tearDown(() => MyComplaintCaseApi.shared = null);

  test('the copy is the site\'s, word for word', () {
    expect(kMyComplaintCopy, _siteCopy);
  });

  test('a case is read from the door\'s keys alone; half a case is none', () {
    final MyComplaintCase c = MyComplaintCase.fromJson(_door())!;
    expect(c.caseNumber, 'MK-2026-000123-K4QM');
    expect(c.isComplainant, isFalse);
    expect(MyComplaintCase.fromJson(_door(role: 'complainant'))!.isComplainant, isTrue);
    // Anything but the door's `complainant` is the side shown less.
    expect(MyComplaintCase.fromJson(_door(role: 'Complainant'))!.isComplainant, isFalse);
    expect(MyComplaintCase.fromJson(<String, dynamic>{..._door()}..remove('role'))!.isComplainant, isFalse);
    for (final String key in <String>['caseNumber', 'statusLabel', 'registeredAt', 'dueAt']) {
      expect(MyComplaintCase.fromJson(<String, dynamic>{..._door()}..remove(key)), isNull, reason: key);
      expect(MyComplaintCase.fromJson(<String, dynamic>{..._door(), key: ''}), isNull, reason: key);
    }
    expect(MyComplaintCase.fromJson(null), isNull);
    expect(MyComplaintCase.fromJson('x'), isNull);
  });

  test('the facts: the number, the status, then the closure or the deadline, in Riyadh time', () {
    final List<CaseFact> open = caseFacts(MyComplaintCase.fromJson(_door())!);
    expect(open.map((CaseFact f) => '${f.label}=${f.value}=${f.ltr}').toList(), <String>[
      'رقم القيد=MK-2026-000123-K4QM=true',
      'الحالة=قيد المعالجة=false',
      'تاريخ القيد=2026-11-07 13:41=true',
      // 22:30 UTC is past midnight in Riyadh: the deadline's day is the 21st.
      'الموعد الملتزم به=2026-11-21=true',
    ]);
    final List<CaseFact> closed = caseFacts(MyComplaintCase.fromJson(_door(closedAt: '2026-11-09T21:05:00Z'))!);
    expect(closed.last.label, 'تاريخ الإغلاق');
    expect(closed.last.value, '2026-11-10 00:05');
    expect(closed.map((CaseFact f) => f.label), isNot(contains('الموعد الملتزم به')));
  });

  for (final String role in <String>['respondent', 'complainant']) {
    testWidgets('the $role sees the case\'s words and facts and nothing else', (WidgetTester tester) async {
      final MyComplaintCase c = MyComplaintCase.fromJson(_door(role: role))!;
      await tester.pumpWidget(_app(MyComplaintCasePage(complaint: c, phone: '+966552160052')));
      final Set<String> allowed = <String>{
        _siteCopy['title']!,
        role == 'complainant' ? _siteCopy['complainant']! : _siteCopy['respondent']!,
        if (role == 'complainant') _siteCopy['track']!,
        for (final CaseFact f in caseFacts(c)) ...<String>[f.label, f.value],
      };
      final Set<String> shown = _textsOnScreen(tester);
      expect(shown.difference(allowed), isEmpty);
      expect(allowed.difference(shown), isEmpty);
      for (final String planted in <String>['PLANTED-NAME', 'PLANTED-PHONE', 'PLANTED-DETAILS', 'PLANTED-FILE']) {
        expect(find.textContaining(planted), findsNothing);
      }
      // The number and the dates read left to right inside the Arabic page; the status does not.
      expect(tester.widget<Text>(find.text('MK-2026-000123-K4QM')).textDirection, TextDirection.ltr);
      expect(tester.widget<Text>(find.text('2026-11-07 13:41')).textDirection, TextDirection.ltr);
      expect(tester.widget<Text>(find.text('قيد المعالجة')).textDirection, TextDirection.rtl);
      expect(find.byKey(const ValueKey<String>('my-complaint-track')), role == 'complainant' ? findsOneWidget : findsNothing);
    });
  }

  testWidgets('«متابعة الشكوى» opens the complaints page on tracking, the phone filled', (WidgetTester tester) async {
    await tester.pumpWidget(_app(MyComplaintCasePage(
      complaint: MyComplaintCase.fromJson(_door(role: 'complainant'))!,
      phone: '+966552160052',
    )));
    await tester.tap(find.byKey(const ValueKey<String>('my-complaint-track')));
    await tester.pumpAndSettle();
    expect(find.byType(ComplaintsPage), findsOneWidget);
    expect(find.text('رقم قيد الشكوى'), findsOneWidget);
    expect(find.text('بيانات مقدم الشكوى'), findsNothing);
    expect(find.widgetWithText(TextField, '+966552160052'), findsOneWidget);
  });

  test('a complaint names one case: it opens with its id and with nothing else', () {
    expect(NotificationTarget.complaint, 'complaint');
    expect(NotificationTarget.opens('complaint', _caseId), isTrue);
    expect(NotificationTarget.opens('complaint', null), isFalse);
    expect(NotificationTarget.opens('complaint', ''), isFalse);
    expect(NotificationTarget.withoutId, isNot(contains('complaint')));
  });

  group('the tap', () {
    Future<BuildContext> pump(WidgetTester tester, String phone) async {
      late BuildContext ctx;
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<NotificationsCubit>.value(
          value: _Inbox()..phone = phone,
          child: MaterialApp(home: Builder(builder: (BuildContext c) {
            ctx = c;
            return const SizedBox();
          })),
        ),
      ));
      return ctx;
    }

    testWidgets('a party\'s tap opens the case the door answers, by its id', (WidgetTester tester) async {
      final _Door door = _Door((String id) async => MyComplaintCase.fromJson(_door(role: 'complainant')));
      MyComplaintCaseApi.shared = door;
      final BuildContext ctx = await pump(tester, '+966552160052');
      final Widget? page = await resolveNotificationTarget(ctx, 'complaint', _caseId);
      expect(page, isA<MyComplaintCasePage>());
      expect((page! as MyComplaintCasePage).complaint.caseNumber, 'MK-2026-000123-K4QM');
      expect((page as MyComplaintCasePage).phone, '+966552160052');
      // The id it reads the case again by, when shown again or when a push is heard on it.
      expect(page.caseId, _caseId);
      expect(door.asked, <String>[_caseId]);
    });

    testWidgets('a guest\'s phone is not handed on', (WidgetTester tester) async {
      MyComplaintCaseApi.shared = _Door((String id) async => MyComplaintCase.fromJson(_door(role: 'complainant')));
      final BuildContext ctx = await pump(tester, 'guest');
      final Widget? page = await resolveNotificationTarget(ctx, 'complaint', _caseId);
      expect((page! as MyComplaintCasePage).phone, '');
    });

    testWidgets('a door that answers 404 — a stranger, no such case — opens nothing', (WidgetTester tester) async {
      MyComplaintCaseApi.shared = _Door((String id) async => throw const ApiException(404, 'not_found'));
      final BuildContext ctx = await pump(tester, '+966552160052');
      expect(await resolveNotificationTarget(ctx, 'complaint', _caseId), isNull);
    });

    testWidgets('an id that is not the API\'s asks nothing and opens nothing', (WidgetTester tester) async {
      final _Door door = _Door((String id) async => MyComplaintCase.fromJson(_door()));
      MyComplaintCaseApi.shared = door;
      final BuildContext ctx = await pump(tester, '+966552160052');
      for (final String id in <String>['', 'MK-2026-000123-K4QM', '../admin/complaints']) {
        expect(await resolveNotificationTarget(ctx, 'complaint', id), isNull, reason: id);
      }
      expect(door.asked, isEmpty);
    });
  });
}
