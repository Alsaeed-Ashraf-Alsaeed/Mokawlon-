// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A quote another was picked over is closed for good (the owner, 18 Nov 2026, first-hand: «if the user picked another offer all
// the other offers should be closed and can't be modified and they should be closed too»; then «go on» to the plan, whose picks
// were: a quote refused on its own keeps «edit and resend while the project is open», and the word stays «لم يُختر»).
//
// What the owner saw: «عرضي على هذا المشروع» open when the hire landed. The push read the QUOTE again (now turned out) and never
// the project, which still said «open», so the last step offered «يمكنك تعديل عرضك وإرساله من جديد ما دام المشروع مفتوحًا» and
// the bar «تعديل عرضك». Held here on the page itself, pumped over a store that answers as the server does after a hire:
//   * the page open, a push heard: the closed line, the lock, no «تعديل عرضك», and the project read again (now «قيد التنفيذ»);
//   * a turned-out quote on a project the server still calls open (a hire undone): closed all the same;
//   * a quote refused on its own, or withdrawn, on an open project: closed too since the owner's word of 23 Nov 2026 («if the
//     offer is refused the contractor can't edit it anymore and send other offers»; a withdrawal «will not be able to apply
//     again»; 0510): its own closed line in the path, its own lock, no «تعديل عرضك» and no «سحب العرض»; a waiting quote on the
//     same project keeps both (the control);
//   * opened from the project page, the project is read once on open.
// Every word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
import 'package:real_state/data/api/quotes_api.dart' show quoteJsonFromApi;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';
const String _project = '01a0c1d2-0000-7000-8000-00000000d485';

const String _editLine = 'يمكنك تعديل عرضك وإرساله من جديد ما دام المشروع مفتوحًا';
const String _closedLine = 'شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله';
const String _lockLine = 'أُغلق هذا العرض بعد اختيار العميل عرضًا آخر، ولا يمكن تعديله أو إرساله من جديد';

AskedService _row({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'date': '2026-11-18T07:00:00.000Z', 'isOpen': status == 'open', 'status': status, 'location': 'الرياض',
      'projectType': 'bathroom', 'serviceDetails': 'ترميم حمامين', 'services': <String>['سباك'], 'images': <String>[],
    });

/// The contractor's own quote as D12 answers it, through the app's own mapping.
ServiceApplication _quote({String status = 'pending', bool lostToHire = false}) => ServiceApplication.fromJson(<String, dynamic>{
      ...quoteJsonFromApi(<String, dynamic>{'id': 'q-mine', 'status': status, 'price': 30000, 'message': 'أنفذ العمل خلال أسبوعين',
        'filedAt': '2026-11-18T08:00:00.000Z', 'lostToHire': lostToHire}),
      'contractorPhone': _me,
    });

UserModel _user() => UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

/// The two reads the page makes, answered as the server would; [quote] and [status] move when the test says the hire landed.
class _Users extends UsersCubit {
  _Users({required this.quote, this.status = 'open'}) {
    currentUserModel = _user();
  }

  ServiceApplication quote;
  String status;
  int projectReads = 0;

  @override
  String get phone => _me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    projectReads++;
    return apiId == _project ? _row(status: status) : null;
  }

  @override
  Future<ServiceApplication?> loadMyApplication(AskedService askedService) async => quote;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, _Users users, AskedService project, {bool fromProject = false}) async {
  addTearDown(users.close);
  tester.view.physicalSize = const Size(411 * 3, 2600);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MyQuotePage(askedService: project, fromProject: fromProject),
        ),
      ),
    ),
  ));
  await _frames(tester);
}

/// What the page says about sending the quote again: the path's line, the lock, and the bar's button.
({bool editLine, bool closedLine, bool lock, bool editButton}) _doors() => (
      editLine: find.text(_editLine, skipOffstage: false).evaluate().isNotEmpty,
      closedLine: find.text(_closedLine, skipOffstage: false).evaluate().isNotEmpty,
      lock: find.text(_lockLine, skipOffstage: false).evaluate().isNotEmpty,
      editButton: find.text('تعديل عرضك', skipOffstage: false).evaluate().isNotEmpty,
    );

void main() {
  late bool wasGuest;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    isGuestUser = false;
  });
  tearDown(() => isGuestUser = wasGuest);

  testWidgets('THE OWNER\'S CASE: the page open when another offer is picked; the push reads the quote AND the project, and the '
      'quote is closed: no «تعديل عرضك», no edit line', (WidgetTester tester) async {
    final _Users users = _Users(quote: _quote());
    await _pump(tester, users, _row());
    // Before the hire: a quote waiting, on an open project — the fixture is live: «سحب العرض» is in the bar, and no edit button
    // exists any more (an offer is sent once, 23 Nov 2026).
    expect(find.text('سحب العرض', skipOffstage: false), findsOneWidget, reason: 'the fixture: a waiting quote on an open project');
    expect(_doors().editButton, isFalse);
    final int before = users.projectReads;

    // The hire lands: the server now answers the quote turned out and the project under way. A push is heard.
    users
      ..quote = _quote(status: 'rejected', lostToHire: true)
      ..status = 'inProgress';
    ShownPageNudge.pushHeard();
    await _frames(tester);

    expect(users.projectReads, greaterThan(before), reason: 'the push read the quote alone, never the project');
    expect(find.text('لم يتم اختيار عرضك', skipOffstage: false), findsWidgets);
    expect(_doors(), (editLine: false, closedLine: true, lock: true, editButton: false));
  });

  testWidgets('A HIRE UNDONE: a turned-out quote on a project the server calls open again is closed all the same',
      (WidgetTester tester) async {
    final _Users users = _Users(quote: _quote(status: 'rejected', lostToHire: true));
    await _pump(tester, users, _row());
    expect(_doors(), (editLine: false, closedLine: true, lock: true, editButton: false));
  });

  // 0510 (the owner, 23 Nov 2026): what was the control here — a quote refused on its own re-sent while the project is open — is
  // closed now, and so is a withdrawn one. Each says its own reason, on an open project, where only the quote can be the reason.
  for (final ({String status, String step, String sub, String lock}) c in <({String status, String step, String sub, String lock})>[
    (
      status: 'rejected',
      step: 'رفض العميل عرضك',
      sub: 'أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع',
      lock: 'رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع',
    ),
    (
      status: 'withdrawn',
      step: 'سحبت العرض',
      sub: 'لم يعد العميل يستطيع قبول هذا العرض، ولا يمكنك التقديم على هذا المشروع مرة أخرى',
      lock: 'سحبت عرضك على هذا المشروع، ولا يمكنك التقديم عليه مرة أخرى',
    ),
  ]) {
    testWidgets('A ${c.status.toUpperCase()} QUOTE IS CLOSED FOR GOOD (0510), on an open project: its line, its lock, no edit, '
        'no withdrawal', (WidgetTester tester) async {
      final _Users users = _Users(quote: _quote(status: c.status));
      await _pump(tester, users, _row());
      expect(find.text(c.step, skipOffstage: false), findsOneWidget);
      expect(find.text(c.sub, skipOffstage: false), findsOneWidget);
      expect(find.text(c.lock, skipOffstage: false), findsOneWidget);
      expect(_doors(), (editLine: false, closedLine: false, lock: false, editButton: false));
      expect(find.text('سحب العرض', skipOffstage: false), findsNothing);
    });
  }

  testWidgets('THE CONTROL: a waiting quote on the same open project keeps «سحب العرض» and has no lock and no edit button (an offer is '
      'sent once)',
      (WidgetTester tester) async {
    final _Users users = _Users(quote: _quote());
    await _pump(tester, users, _row());
    expect(_doors(), (editLine: false, closedLine: false, lock: false, editButton: false));
    expect(find.text('سحب العرض', skipOffstage: false), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('myQuoteLock'), skipOffstage: false), findsNothing);
  });

  // 0510 (the owner, 23 Nov 2026, first-hand: «if the contractor pressed withdraw 1-show alert for the contractor to tell them that
  // they will not be able to apply again for this»): said in the question, before anything is sent.
  testWidgets('«سحب العرض» ASKS FIRST, and says the project takes no other offer from them after it',
      (WidgetTester tester) async {
    final _Users users = _Users(quote: _quote());
    await _pump(tester, users, _row());
    await tester.tap(find.text('سحب العرض'));
    await _frames(tester);
    expect(find.text('سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. '
        'لن تتمكن من التقديم على هذا المشروع مرة أخرى بعد سحب عرضك.'), findsOneWidget);
    await tester.tap(find.text('إلغاء'));
    await _frames(tester);
    expect(find.byType(AlertDialog), findsNothing, reason: 'cancelled: the question closed');
  });

  testWidgets('OPENED FROM THE PROJECT PAGE, the project is read on open: a row read before the hire is put right',
      (WidgetTester tester) async {
    final _Users users = _Users(quote: _quote(status: 'rejected'), status: 'inProgress');
    final AskedService stale = _row();
    await _pump(tester, users, stale, fromProject: true);
    expect(users.projectReads, 1);
    expect(stale.status, AskedServiceStatus.inProgress, reason: 'the row the page draws from still says open');
    // A quote refused on its own, on a project now under way: no edit (the project takes no quotes).
    expect(_doors().editButton, isFalse);
    expect(_doors().editLine, isFalse);
  });

  testWidgets('NOT FROM THE PROJECT PAGE, no extra read on open: «عروضي», a notice and a chat read the project a moment before',
      (WidgetTester tester) async {
    final _Users users = _Users(quote: _quote());
    await _pump(tester, users, _row());
    expect(users.projectReads, 0);
  });
}
