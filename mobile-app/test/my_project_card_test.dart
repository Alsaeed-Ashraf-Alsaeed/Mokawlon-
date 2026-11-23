// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مشاريعي», the customer's own projects, as the card the owner picked (design D, 16 Nov 2026: «D», of five rendered):
// «عقاراتي»'s card for projects. Every action on a project and what the owner must read about it are INSIDE its card
// (before, the close switch, «تعديل» and «حذف» were drawn under it, where they read as the next project's). Each rule
// with a fixture where the wrong answer exists: an open project with offers and one without, under review, refused
// with a reason, hired, closed and cancelled; and a phone 320 wide at a large text size.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/ui/widgets/my_project_card.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';

const String _me = '+966500000001';

Map<String, dynamic> _json(String id, Map<String, dynamic> m) => <String, dynamic>{
      'apiId': id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': _me,
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'districtName': 'الملقا', 'projectType': 'bathroom',
      'contractScope': 'supplyAndInstall', 'serviceDetails': 'وصف طويل لا يظهر على بطاقة المالك', 'services': <String>['سباك'],
      'images': <String>[], 'applicationsCount': 0, 'views': 0,
      ...m,
    };

final Map<String, Map<String, dynamic>> _all = <String, Map<String, dynamic>>{
  'offers': <String, dynamic>{'applicationsCount': 4, 'views': 37, 'budgetMin': 20000, 'budgetMax': 40000},
  'none': <String, dynamic>{'views': 9, 'budgetMax': 25000},
  'pending': <String, dynamic>{'status': 'pending', 'isOpen': false},
  'rejected': <String, dynamic>{'status': 'rejected', 'isOpen': false, 'reviewNote': 'الصور لا تخص الموقع'},
  'hired': <String, dynamic>{'status': 'inProgress', 'isOpen': false, 'applicationsCount': 6},
  'completed': <String, dynamic>{'status': 'completed', 'isOpen': false, 'applicationsCount': 3},
  'closed': <String, dynamic>{'status': 'closed', 'isOpen': false, 'applicationsCount': 2},
  'cancelled': <String, dynamic>{'status': 'closed', 'isOpen': false, 'cancelledAt': '2026-11-10T10:00:00Z'},
};

/// D11's first page for the hired project: the hire named wherever it sits ([QuotesOnPage.approved]); [fails], a read refused.
class _Quotes implements CustomerQuotes {
  bool fails = false;
  final List<String> asked = <String>[];
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    asked.add(project.apiId);
    if (fails) throw const ApiException(503, 'unavailable');
    final ServiceApplication hire = ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'خالد', 'contractorPhone': '', 'status': 'approved',
      'message': 'عرض', 'price': 40000, 'date': '2026-11-10T10:00:00.000Z',
    });
    return QuotesOnPage(const <ServiceApplication>[], approved: hire);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The cancel's door (0390), counted; [refuse] is what it answers instead.
class _Writes implements RequestsWrites {
  ApiException? refuse;
  final List<String> cancelled = <String>[];
  @override
  Future<void> cancel(AskedService request) async {
    if (refuse != null) throw refuse!;
    cancelled.add(request.apiId);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

List<AskedService> _rows(Iterable<String> ids) =>
    ids.map((String id) => AskedService.fromJson(_json(id, _all[id]!))).toList();

class _Cubit extends UsersCubit {
  _Cubit(this.rows) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': true});
    customerQuotes = quotes;
    requestsWrites = writes;
  }
  final List<AskedService> rows;
  final _Quotes quotes = _Quotes();
  final _Writes writes = _Writes();
  final List<({String id, bool open})> toggles = <({String id, bool open})>[];

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {
    emit(MyAskedServices(rows, true, filter: filter ?? AskedServiceFilter.all));
  }

  @override
  Future<AskedService?> mineDetail(AskedService request) async => request;
  @override
  Future<AskedService?> mineDetailById(String id) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => true;

  @override
  Future<bool> setAskedServiceOpenFromCubit({required AskedService askedService, required bool isOpen}) async {
    toggles.add((id: askedService.apiId, open: isOpen));
    return true;
  }
}

Future<_Cubit> _pump(WidgetTester tester, List<String> ids, {double width = 400, double height = 2600, double textScale = 1}) async {
  final _Cubit cubit = _Cubit(_rows(ids));
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, height * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(BlocProvider<UsersCubit>.value(
    value: cubit,
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        builder: (BuildContext context, Widget? child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        home: const Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: MyRequestsPage(onlyMine: true)),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return cubit;
}

Finder _card(String id) => find.byKey(ValueKey<String>('myProjectCard-$id'));
Finder _in(String id, Finder f) => find.descendant(of: _card(id), matching: f);

Future<List<String>> _menu(WidgetTester tester, String id) async {
  await tester.tap(_in(id, find.byKey(const ValueKey<String>('myProjectMenu'))));
  await tester.pumpAndSettle();
  final List<String> items = tester
      .widgetList<PopupMenuItem<String>>(find.byWidgetPredicate((Widget w) => w is PopupMenuItem<String>))
      .map((PopupMenuItem<String> i) => ((i.child! as Text).data)!)
      .toList();
  return items;
}

void main() {
  late bool wasGuest;
  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = false;
  });
  tearDown(() => isGuestUser = wasGuest);

  testWidgets('INSIDE ITS CARD: the status, «تعديل» and «إجراءات» of each project are within its own card and clear of the '
      'next one; no «حفظ», and no description', (WidgetTester tester) async {
    await _pump(tester, <String>['offers', 'none', 'pending']);
    expect(find.byType(MyProjectCard), findsNWidgets(3));
    final List<String> ids = <String>['offers', 'none', 'pending'];
    for (int i = 0; i < ids.length; i++) {
      final Rect card = tester.getRect(_card(ids[i]));
      for (final String key in <String>['myProjectStatus', 'myProjectEdit', 'myProjectMenu', 'myProjectOffers', 'myProjectViews']) {
        final Finder one = _in(ids[i], find.byKey(ValueKey<String>(key)));
        expect(one, findsOneWidget, reason: '${ids[i]}: $key');
        final Rect r = tester.getRect(one);
        expect(card.contains(r.topLeft) && card.contains(r.bottomRight - const Offset(0.01, 0.01)), isTrue,
            reason: '${ids[i]}: $key inside its card');
      }
      if (i + 1 < ids.length) {
        expect(tester.getRect(_in(ids[i], find.byKey(const ValueKey<String>('myProjectMenu')))).bottom,
            lessThan(tester.getRect(_card(ids[i + 1])).top), reason: '${ids[i]}: clear of the next card');
      }
    }
    expect(find.byType(SaveRequestButton), findsNothing, reason: 'nobody saves their own project');
    expect(find.text('وصف طويل لا يظهر على بطاقة المالك'), findsNothing, reason: 'the project page has it');
    // The old switch under the card is gone.
    expect(find.text('تم العثور على مقاول'), findsNothing);
  });

  testWidgets('THE CARD\'S WORDS: the status, the title, the budget or «بدون ميزانية», the place, the age, the counts',
      (WidgetTester tester) async {
    await _pump(tester, <String>['offers', 'pending']);
    for (final String words in <String>['مفتوح', 'تجديد حمامات', 'من 20,000 إلى 40,000 ريال', 'توريد وتنفيذ · الرياض، الملقا', 'منذ 3 ساعات', '4', '37']) {
      expect(_in('offers', find.text(words)), findsOneWidget, reason: words);
    }
    expect(_in('pending', find.text('قيد المراجعة')), findsOneWidget);
    expect(_in('pending', find.text(kMyProjectNoBudget)), findsOneWidget);
  });

  testWidgets('WHAT TO READ, inside the card: the offers waiting (only while open, only with offers), the review, the '
      'refusal\'s reason; nothing for hired or closed', (WidgetTester tester) async {
    await _pump(tester, <String>['offers', 'none', 'pending', 'rejected', 'hired', 'closed']);
    expect(_in('offers', find.text('4 عروض بانتظار قرارك')), findsOneWidget);
    expect(_in('pending', find.text('مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة.')), findsOneWidget);
    expect(_in('rejected', find.text('سبب الرفض: الصور لا تخص الموقع — عدّل مشروعك وأعد إرساله.')), findsOneWidget);
    for (final String id in <String>['none', 'hired', 'closed']) {
      expect(_in(id, find.byType(MyProjectNotice)), findsNothing, reason: id);
    }
    expect(find.textContaining('بانتظار قرارك'), findsOneWidget, reason: 'closed and hired projects have offers too, and wait on nobody');
  });

  testWidgets('«تعديل» says «وإعادة الإرسال» on a refused project alone, the one an edit sends back for review (0486; the owner, '
      '22 Nov 2026, «8-fix it»), and is not drawn once an offer is accepted (E-a); «إجراءات» offers closing, reopening and «حذف» '
      'exactly where each can succeed, and «إلغاء المشروع» instead of «حذف» while the work is under way («3-fix it»)',
      (WidgetTester tester) async {
    await _pump(tester, <String>['offers', 'pending', 'rejected', 'hired', 'completed', 'closed', 'cancelled']);
    expect(_in('rejected', find.text('تعديل وإعادة الإرسال')), findsOneWidget);
    // A project still waiting for review stays where it is in the queue, edited: «تعديل», as an open one says.
    expect(_in('pending', find.text('تعديل وإعادة الإرسال')), findsNothing);
    // E-a (owner 19 Nov): «تعديل» only while no offer is accepted — open, closed by hand (no hire), and waiting for review.
    for (final String id in <String>['offers', 'closed', 'pending']) {
      expect(_in(id, find.text('تعديل')), findsOneWidget, reason: id);
    }
    // E-a (owner 19 Nov): none once an offer is accepted — in progress, completed or cancelled; D4 refuses it `edit_hired`.
    for (final String id in <String>['hired', 'completed', 'cancelled']) {
      expect(_in(id, find.byKey(const ValueKey<String>('myProjectEdit'))), findsNothing, reason: id);
      expect(_in(id, find.byKey(const ValueKey<String>('myProjectMenu'))), findsOneWidget,
          reason: '$id: CONTROL, the card\'s row is drawn');
    }
    final Map<String, List<String>> want = <String, List<String>>{
      'offers': <String>['إغلاق المشروع', 'حذف'],
      'closed': <String>['إعادة فتح المشروع', 'حذف'],
      'pending': <String>['حذف'],
      'rejected': <String>['حذف'],
      'hired': <String>[kCancelProjectButton],
      'completed': <String>['حذف'],
      'cancelled': <String>['حذف'],
    };
    for (final MapEntry<String, List<String>> e in want.entries) {
      await tester.ensureVisible(_in(e.key, find.byKey(const ValueKey<String>('myProjectMenu'))));
      await tester.pumpAndSettle();
      expect(await _menu(tester, e.key), e.value, reason: e.key);
      await tester.tapAt(const Offset(5, 5));
      await tester.pumpAndSettle();
    }
  });

  testWidgets('«إلغاء المشروع» FROM THE MENU of a project under way (the owner, 22 Nov 2026, «3-fix it»): the project page\'s two '
      'steps, the first naming the contractor whose offer was accepted; «تراجع» at either writes nothing; yes to both cancels that '
      'project once, says so, and the card shows it «ملغي» with «حذف» in the menu', (WidgetTester tester) async {
    final _Cubit cubit = await _pump(tester, <String>['offers', 'hired']);
    Future<void> tap(String text) async {
      await tester.tap(find.text(text));
      await tester.pumpAndSettle();
    }

    await _menu(tester, 'hired');
    await tap(kCancelProjectButton);
    expect(cubit.quotes.asked, <String>['hired'], reason: 'the hire\'s name, read once on the tap');
    expect(find.text(kCancelProjectTitle), findsOneWidget);
    expect(find.text(cancelProjectWarning('خالد')), findsOneWidget, reason: 'the hired contractor by name');
    await tap(kCancelProjectBack);
    expect(cubit.writes.cancelled, isEmpty, reason: '«تراجع» at the first step: nothing written');

    await _menu(tester, 'hired');
    await tap(kCancelProjectButton);
    await tap(kCancelProjectContinue);
    expect(find.text(kCancelProjectFinalTitle), findsOneWidget);
    await tap(kCancelProjectBack);
    expect(cubit.writes.cancelled, isEmpty, reason: '«تراجع» at the second step: nothing written');

    await _menu(tester, 'hired');
    await tap(kCancelProjectButton);
    await tap(kCancelProjectContinue);
    await tester.tap(find.text(kCancelProjectConfirm));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(cubit.writes.cancelled, <String>['hired'], reason: 'that project, once');
    expect(find.text(kCancelProjectDone), findsOneWidget, reason: 'said in the toast');
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(_in('hired', find.text('ملغي')), findsOneWidget, reason: 'the card shows where the project now stands');
    expect(await _menu(tester, 'hired'), <String>['حذف'], reason: 'a cancelled project may be deleted');
    await tester.tapAt(const Offset(5, 5));
    await tester.pumpAndSettle();
    expect(cubit.writes.cancelled, <String>['hired'], reason: 'CONTROL: the open project was never touched');
  });

  testWidgets('«إلغاء المشروع» FROM THE MENU when the offers cannot be read names «المقاول» and still cancels; a refusal says '
      'its own words and the card stays under way', (WidgetTester tester) async {
    final _Cubit cubit = await _pump(tester, <String>['hired']);
    cubit.quotes.fails = true;
    cubit.writes.refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_cancellable'});
    await _menu(tester, 'hired');
    await tester.tap(find.text(kCancelProjectButton));
    await tester.pumpAndSettle();
    expect(find.text(cancelProjectWarning('')), findsOneWidget, reason: 'named «المقاول»');
    await tester.tap(find.text(kCancelProjectContinue));
    await tester.pumpAndSettle();
    await tester.tap(find.text(kCancelProjectConfirm));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(cubit.writes.cancelled, isEmpty);
    expect(find.text(kCancelProjectDone), findsNothing, reason: 'nothing said done that was refused');
    expect(find.text('لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن'), findsOneWidget, reason: 'the refusal in its own words');
    expect(find.byKey(const ValueKey<String>('myProjectBusy')), findsNothing, reason: 'the spinner gave the menu back');
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(_in('hired', find.text('ملغي')), findsNothing, reason: 'still under way');
    expect(await _menu(tester, 'hired'), <String>[kCancelProjectButton]);
    await tester.tapAt(const Offset(5, 5));
    await tester.pumpAndSettle();
  });

  testWidgets('A SAVED EDIT\'S WORD from «مشاريعي», as the project page says it: «أُعيد إرسال طلبك للمراجعة» after a refused '
      'project\'s edit (it goes back to the moderators, 0486), «تم تعديل الطلب» after any other; nothing when the form closes '
      'unsaved', (WidgetTester tester) async {
    final _Cubit cubit = await _pump(tester, <String>['offers', 'pending', 'rejected']);
    for (final (String id, String said, String not) in <(String, String, String)>[
      ('rejected', kEditResubmittedLine, 'تم تعديل الطلب'),
      ('pending', 'تم تعديل الطلب', kEditResubmittedLine),
      ('offers', 'تم تعديل الطلب', kEditResubmittedLine),
    ]) {
      await tester.ensureVisible(_in(id, find.byKey(const ValueKey<String>('myProjectEdit'))));
      await tester.pumpAndSettle();
      await tester.tap(_in(id, find.byKey(const ValueKey<String>('myProjectEdit'))));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      final NavigatorState nav = tester.state<NavigatorState>(find.byType(Navigator).first);
      expect(nav.canPop(), isTrue, reason: '$id: CONTROL, the form opened');
      // The page's read again may land first, the refused project now waiting for review: the word is the one the form
      // was opened on.
      if (id == 'rejected') {
        cubit.rows.firstWhere((AskedService r) => r.apiId == id).status = AskedServiceStatus.pending;
      }
      // The form saved: it closes answering true, as RequestFormPage does once its write lands.
      nav.pop(true);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(said), findsOneWidget, reason: id);
      expect(find.text(not), findsNothing, reason: id);
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    }
    // Closed with nothing saved: nothing said.
    await tester.tap(_in('offers', find.byKey(const ValueKey<String>('myProjectEdit'))));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    tester.state<NavigatorState>(find.byType(Navigator).first).pop();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(<int>[find.text('تم تعديل الطلب').evaluate().length, find.text(kEditResubmittedLine).evaluate().length], <int>[0, 0]);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('CLOSING from the menu asks «إغلاق المشروع؟» first (the owner, 17 Nov 2026), saying what a close does: «لا» '
      'writes nothing, «نعم» closes that project; reopening asks nothing', (WidgetTester tester) async {
    final _Cubit cubit = await _pump(tester, <String>['offers', 'closed']);
    await _menu(tester, 'offers');
    await tester.tap(find.text('إغلاق المشروع'));
    await tester.pumpAndSettle();
    expect(find.text('إغلاق المشروع؟'), findsOneWidget);
    expect(find.text('سيتم إخفاؤه عن المقاولين وإيقاف العروض الجديدة، ويمكنك إعادة فتحه في أي وقت'), findsOneWidget);
    expect(find.text('هل تم العثور على مقاول ؟'), findsNothing, reason: 'the old question, which accepting an offer answers');
    await tester.tap(find.text('لا'));
    await tester.pumpAndSettle();
    expect(cubit.toggles, isEmpty, reason: '«لا»: nothing written');

    await _menu(tester, 'offers');
    await tester.tap(find.text('إغلاق المشروع'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('نعم'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 5));
    expect(cubit.toggles.map((({String id, bool open}) t) => '${t.id}:${t.open}').toList(), <String>['offers:false']);

    await _menu(tester, 'closed');
    await tester.tap(find.text('إعادة فتح المشروع'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 5));
    expect(find.text('إغلاق المشروع؟'), findsNothing);
    expect(cubit.toggles.map((({String id, bool open}) t) => '${t.id}:${t.open}').toList(), <String>['offers:false', 'closed:true']);
  });

  testWidgets('THE CLOSE QUESTION ON A SMALL PHONE WITH LARGE TEXT: nothing overflows, both lines and both answers are on '
      'the screen, and «لا» still answers', (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      // A fresh tree each time: a page kept from the last pump would keep the cubit it first read.
      await tester.pumpWidget(const SizedBox());
      final _Cubit cubit = await _pump(tester, <String>['offers'], width: 320, height: 568, textScale: scale);
      await _menu(tester, 'offers');
      await tester.tap(find.text('إغلاق المشروع'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: 'text at $scale');
      final Rect screen = Offset.zero & const Size(320, 568);
      for (final String word in <String>['إغلاق المشروع؟', 'سيتم إخفاؤه عن المقاولين وإيقاف العروض الجديدة، ويمكنك إعادة فتحه في أي وقت', 'نعم', 'لا']) {
        final Rect r = tester.getRect(find.text(word));
        expect(screen.contains(r.topLeft) && screen.contains(r.bottomRight - const Offset(0.01, 0.01)), isTrue,
            reason: '«$word» inside the screen at $scale');
      }
      await tester.tap(find.text('لا'));
      await tester.pumpAndSettle();
      expect(find.text('إغلاق المشروع؟'), findsNothing, reason: '«لا» closed the question at $scale');
      expect(cubit.toggles, isEmpty, reason: '«لا»: nothing written, at $scale');
    }
  });

  testWidgets('A TAP on the card opens that project\'s page, not another\'s', (WidgetTester tester) async {
    await _pump(tester, <String>['none', 'closed']);
    await tester.tap(_in('closed', find.byKey(const ValueKey<String>('myProjectPrice'))));
    for (int i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    final Finder page = find.byType(FullAskedServcePoge);
    expect(page, findsOneWidget);
    expect(tester.widget<FullAskedServcePoge>(page).askedService.apiId, 'closed');
  });

  testWidgets('THE TITLE: «مشاريعي», as the «حسابي» row that opens it says', (WidgetTester tester) async {
    await _pump(tester, <String>['offers']);
    expect(find.descendant(of: find.byType(SectionHeader), matching: find.text('مشاريعي')), findsOneWidget);
    expect(find.text('طلباتي'), findsNothing);
  });

  testWidgets('A SMALL PHONE: 320 wide at 1.6 text, every state draws with nothing overflowing', (WidgetTester tester) async {
    final List<String> caught = <String>[];
    final void Function(FlutterErrorDetails)? was = FlutterError.onError;
    FlutterError.onError = (FlutterErrorDetails d) => caught.add(d.toString());
    await _pump(tester, _all.keys.toList(), width: 320, textScale: 1.6);
    FlutterError.onError = was;
    expect(caught, isEmpty, reason: caught.join('\n'));
    expect(find.byType(MyProjectCard), findsWidgets);
  });
}
