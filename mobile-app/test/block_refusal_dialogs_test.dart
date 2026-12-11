// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL0: the two refusal dialogs of the menu's «حظر هذا الحساب» (the owner, 27 and 28 Nov 2026, first-hand:
// «1b-the contractor can't block a user if they are in a hired job , so tell them you can't block but report the», «agreed»).
//   * block_hired: the customer pressed block on the contractor he hired. S1 names the project, «فتح المشروع» opens its page (where
//     «إلغاء المشروع» is), «إغلاق» closes. Not an automatic cancel-then-block.
//   * block_working: the hired contractor pressed block on his customer. S28 names the project, «إبلاغ» opens the SAME report sheet
//     the menu offers, «إغلاق» closes; no «فتح المشروع».
//   * block_working right after he reported the account and pressed «also block»: S28b, «إغلاق» alone, no second report.
// Held at BOTH block doors (by account, by content), with `onBlocked` never called on a refusal, nothing announced, nothing held. Every
// word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

const String _mine = '01a0c1d2-0000-7000-8000-0000000000c9';
const String _poster = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _advert = '01a0c1d2-0000-7000-8000-00000000ee01';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee73';

// The sentences, as the owner approved them (PLAN §6 S1, S2, S29; v2.3 S28, S28b), with a project's label and with none.
const String _s1Label =
    'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على مشروع "ترميم مطبخ". ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.';
const String _s1None =
    'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على أحد مشاريعك. ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.';
const String _s28Label =
    'لا يمكنك حظر هذا العميل الآن لأنك تعمل على مشروعه "ترميم مطبخ". يمكنك الإبلاغ عنه بدلًا من ذلك وسيراجع المشرفون بلاغك، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';
const String _s28None =
    'لا يمكنك حظر هذا العميل الآن لأنك تعمل على أحد مشاريعه. يمكنك الإبلاغ عنه بدلًا من ذلك وسيراجع المشرفون بلاغك، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';
const String _s28bLabel =
    'لا يمكنك حظر هذا العميل الآن لأنك تعمل على مشروعه "ترميم مطبخ". وصل بلاغك وسيراجعه المشرفون، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';
const String _s28bNone =
    'لا يمكنك حظر هذا العميل الآن لأنك تعمل على أحد مشاريعه. وصل بلاغك وسيراجعه المشرفون، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';

BlockHired _hired({String label = 'ترميم مطبخ', String projectId = _project}) =>
    BlockHired(blockedId: _poster, projectId: projectId, label: label, sentence: 'table');
BlockWorking _working({String label = 'ترميم مطبخ'}) =>
    BlockWorking(blockedId: _poster, projectId: _project, label: label, sentence: 'table');

/// M1–M3 and M2b as the menu sees them: every call recorded; the next `block` or `blockByContent` throws [refuse].
class _Server implements BlockedRemote {
  final List<String> calls = <String>[];
  Object? refuse;

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    calls.add('PUT $blockedId');
    if (refuse != null) throw refuse!;
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');

  @override
  Future<String> blockByContent(ContentRef content) async {
    calls.add('M2b');
    if (refuse != null) throw refuse!;
    return _poster;
  }
}

/// Where the sheet files: by account or by content, each recorded.
class _Filer implements ReportFiler {
  final List<String> filed = <String>[];

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async => filed.add('O1 $reportedId');

  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async =>
      filed.add('O1b ${content.id}');
}

UsersCubit _signedIn() => UsersCubit()
  ..currentUserModel = UserModel(
    name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
    comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
    assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], apiId: _mine,
  );

class _Own implements RequestsOwnerReads {
  _Own(this.own);
  final AskedService own;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => id == own.apiId ? own : null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _Server server;
  late _Filer filer;
  late int blockedCalls;
  late List<String> opened;
  late bool wasGuest;
  late String? wasPhone;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
    server = _Server();
    filer = _Filer();
    blockedCalls = 0;
    opened = <String>[];
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    BlockedUsers.instance.remoteForTesting = server;
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
    debugReportFiler = filer;
    userPhone = _me;
    ModerationMenu.projectPageForTesting = (BuildContext context, String id) async {
      opened.add(id);
      return Scaffold(body: Text('صفحة المشروع $id'));
    };
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    debugReportFiler = null;
    userPhone = wasPhone;
    isGuestUser = wasGuest;
    ModerationMenu.projectPageForTesting = null;
  });

  /// The menu of a profile page (a block by account) or of a content page (a block by content).
  Future<void> menu(WidgetTester tester, {bool byContent = false}) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        key: UniqueKey(),
        home: BlocProvider<UsersCubit>.value(
          value: _signedIn(),
          child: Scaffold(
            appBar: AppBar(actions: <Widget>[
              ModerationMenu(
                authorPhone: '',
                authorId: byContent ? '' : _poster,
                authorName: byContent ? '' : 'مقاول',
                kind: byContent ? ReportedContentKind.property : ReportedContentKind.profile,
                contentId: byContent ? _advert : '',
                content: byContent ? const ContentRef(ContentRefKind.property, _advert) : null,
                onBlocked: () => blockedCalls++,
              ),
            ]),
          ),
        ),
      ),
    ));
  }

  Future<void> choose(WidgetTester tester, String item) async {
    await tester.tap(find.byIcon(Icons.more_vert));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining(item));
    await tester.pumpAndSettle();
  }

  /// «حظر هذا الحساب», confirmed.
  Future<void> block(WidgetTester tester) async {
    await choose(tester, 'حظر هذا الحساب');
    await tester.tap(find.text('حظر'));
    await tester.pumpAndSettle();
  }

  /// A report, sent for the first reason.
  Future<void> sendReport(WidgetTester tester) async {
    await tester.tap(find.text('محتوى مسيء أو غير لائق'));
    await tester.pump();
    await tester.tap(find.text('إرسال البلاغ'));
    await tester.pumpAndSettle();
  }

  Future<void> settle(WidgetTester tester) => tester.pump(const Duration(seconds: 5));

  Finder dialog() => find.byKey(const ValueKey<String>('blockRefusalDialog'));
  Finder said() => find.byKey(const ValueKey<String>('blockRefusalSentence'));
  Finder button(String key) => find.byKey(ValueKey<String>(key));
  String sentence(WidgetTester tester) => tester.widget<Text>(said()).data!;

  /// Nothing was announced, held, or told to the host.
  void expectNothingHeld() {
    expect(find.textContaining('تم حظر'), findsNothing, reason: 'nothing is announced that did not happen');
    expect(blockedCalls, 0, reason: 'onBlocked is not called on a refusal: the chat stays open');
    expect(BlockedUsers.instance.all, isEmpty);
  }

  for (final bool byContent in <bool>[false, true]) {
    final String door = byContent ? 'BY CONTENT (M2b)' : 'BY ACCOUNT (M2)';

    group('THE CUSTOMER BLOCKS THE CONTRACTOR HE HIRED, $door', () {
      testWidgets('S1 names the project; «فتح المشروع» and «إغلاق» are the buttons; no «إبلاغ»; nothing held or announced',
          (WidgetTester tester) async {
        server.refuse = _hired();
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(dialog(), findsOneWidget);
        expect(sentence(tester), _s1Label);
        expect(find.text('فتح المشروع'), findsOneWidget);
        expect(find.text('إغلاق'), findsOneWidget);
        expect(find.text('إبلاغ'), findsNothing, reason: 'the customer is sent to «إلغاء المشروع», not to a report');
        expect(find.byType(TextButton), findsNWidgets(2), reason: 'ONE button for the project, and the close');
        expectNothingHeld();
      });

      testWidgets('a project with no label is «أحد مشاريعك»', (WidgetTester tester) async {
        server.refuse = _hired(label: '');
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(sentence(tester), _s1None);
      });

      testWidgets('«فتح المشروع» opens THAT project\'s page (by its id) and closes the dialog; the host is not told it blocked', (WidgetTester tester) async {
        server.refuse = _hired();
        await menu(tester, byContent: byContent);
        await block(tester);
        await tester.tap(button('blockRefusalOpenProject'));
        await tester.pumpAndSettle();
        expect(opened, <String>[_project]);
        expect(find.text('صفحة المشروع $_project'), findsOneWidget);
        expect(dialog(), findsNothing);
        expectNothingHeld();
      });

      testWidgets('«إغلاق» closes it and opens nothing; so does the back gesture on the barrier', (WidgetTester tester) async {
        server.refuse = _hired();
        await menu(tester, byContent: byContent);
        await block(tester);
        await tester.tap(button('blockRefusalClose'));
        await tester.pumpAndSettle();
        expect(dialog(), findsNothing);
        expect(opened, isEmpty);

        await block(tester);
        expect(dialog(), findsOneWidget);
        await tester.tapAt(const Offset(4, 4));
        await tester.pumpAndSettle();
        expect(dialog(), findsNothing, reason: 'closable by the back gesture');
        expect(opened, isEmpty);
        expectNothingHeld();
      });

      testWidgets('with no project id on the wire there is no button that opens nothing: the sentence and «إغلاق» only', (WidgetTester tester) async {
        server.refuse = _hired(projectId: '');
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(sentence(tester), _s1Label);
        expect(find.text('فتح المشروع'), findsNothing);
        expect(find.text('إغلاق'), findsOneWidget);
      });

      testWidgets('right after a report the refusal is still S1 with «فتح المشروع»: only a contractor\'s refusal has a report-sent sentence',
          (WidgetTester tester) async {
        server.refuse = _hired();
        await menu(tester, byContent: byContent);
        await choose(tester, 'الإبلاغ عن');
        await sendReport(tester);
        await tester.tap(find.text('حظر'));
        await tester.pumpAndSettle();
        expect(sentence(tester), _s1Label);
        expect(find.text('فتح المشروع'), findsOneWidget);
        await settle(tester);
      });
    });

    group('THE HIRED CONTRACTOR BLOCKS HIS CUSTOMER, $door', () {
      testWidgets('S28 names the project; «إبلاغ» and «إغلاق» are the buttons; no «فتح المشروع»; nothing held or announced',
          (WidgetTester tester) async {
        server.refuse = _working();
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(dialog(), findsOneWidget);
        expect(sentence(tester), _s28Label);
        expect(find.text('إبلاغ'), findsOneWidget);
        expect(find.text('إغلاق'), findsOneWidget);
        expect(find.text('فتح المشروع'), findsNothing, reason: 'the owner: «you can\'t block but report»');
        expect(find.byType(TextButton), findsNWidgets(2));
        expectNothingHeld();
      });

      testWidgets('a project with no label is «أحد مشاريعه»', (WidgetTester tester) async {
        server.refuse = _working(label: '');
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(sentence(tester), _s28None);
      });

      testWidgets('«إبلاغ» opens the menu\'s own report sheet for the menu\'s own target, files ONE report, and never offers a block after it',
          (WidgetTester tester) async {
        server.refuse = _working();
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(server.calls, hasLength(1));
        await tester.tap(button('blockRefusalReport'));
        await tester.pumpAndSettle();
        expect(find.text('إرسال البلاغ'), findsOneWidget, reason: 'the report sheet');
        await sendReport(tester);
        expect(filer.filed, <String>[byContent ? 'O1b $_advert' : 'O1 $_poster'], reason: 'the same kind and target as the menu\'s own «الإبلاغ عن»');
        expect(find.byType(AlertDialog), findsNothing,
            reason: 'a report from the refusal never chains back into «also block»: no block dialog, no second refusal');
        expect(server.calls, hasLength(1), reason: 'only the refused block: no second block was tried');
        expectNothingHeld();
        await settle(tester);
      });

      testWidgets('«إبلاغ» then closing the sheet unsent files nothing and leaves nothing open', (WidgetTester tester) async {
        server.refuse = _working();
        await menu(tester, byContent: byContent);
        await block(tester);
        await tester.tap(button('blockRefusalReport'));
        await tester.pumpAndSettle();
        // The sheet scrolls: on this file's 800x600 test screen its seventh reason (legal issue 20, «نشاط تجاري وهمي…») puts «إلغاء»
        // below the fold, and a person scrolls to it. On a phone's face it fits unscrolled (report_sheet_reason_pick_test.dart).
        await tester.ensureVisible(find.text('إلغاء'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('إلغاء'));
        await tester.pumpAndSettle();
        expect(filer.filed, isEmpty);
        expect(find.byType(AlertDialog), findsNothing);
        expect(server.calls, hasLength(1));
      });

      testWidgets('«إغلاق» closes it and files nothing', (WidgetTester tester) async {
        server.refuse = _working();
        await menu(tester, byContent: byContent);
        await block(tester);
        await tester.tap(button('blockRefusalClose'));
        await tester.pumpAndSettle();
        expect(dialog(), findsNothing);
        expect(filer.filed, isEmpty);
        expectNothingHeld();
      });

      testWidgets('AFTER A REPORT: report, «also block», refused: S28b with «إغلاق» alone; no «إبلاغ», no second sheet, one report filed',
          (WidgetTester tester) async {
        server.refuse = _working();
        await menu(tester, byContent: byContent);
        await choose(tester, 'الإبلاغ عن');
        await sendReport(tester);
        expect(find.widgetWithText(AlertDialog, byContent ? 'حظر هذا الحساب' : 'حظر \u2068مقاول\u2069'), findsOneWidget, reason: 'the block offered after a report');
        await tester.tap(find.text('حظر'));
        await tester.pumpAndSettle();
        expect(dialog(), findsOneWidget);
        expect(sentence(tester), _s28bLabel);
        expect(find.text('إغلاق'), findsOneWidget);
        expect(find.text('إبلاغ'), findsNothing, reason: 'it was reported a moment ago');
        expect(find.text('فتح المشروع'), findsNothing);
        expect(find.byType(TextButton), findsOneWidget, reason: '«إغلاق» alone');
        expect(find.text('إرسال البلاغ'), findsNothing, reason: 'no second report sheet');
        expect(filer.filed, hasLength(1));
        expectNothingHeld();
        await tester.tap(button('blockRefusalClose'));
        await tester.pumpAndSettle();
        expect(filer.filed, hasLength(1));
        await settle(tester);
      });

      testWidgets('AFTER A REPORT with no label: S28b says «أحد مشاريعه»', (WidgetTester tester) async {
        server.refuse = _working(label: '');
        await menu(tester, byContent: byContent);
        await choose(tester, 'الإبلاغ عن');
        await sendReport(tester);
        await tester.tap(find.text('حظر'));
        await tester.pumpAndSettle();
        expect(sentence(tester), _s28bNone);
        await settle(tester);
      });

      testWidgets('THE CONTROL: the plain «حظر هذا الحساب» after no report says S28 with «إبلاغ», not S28b', (WidgetTester tester) async {
        server.refuse = _working();
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(sentence(tester), _s28Label);
        expect(sentence(tester), isNot(_s28bLabel));
        expect(find.text('إبلاغ'), findsOneWidget);
      });
    });

    group('A BLOCK NOBODY REFUSES, $door, is as it was', () {
      testWidgets('announced, held, and the host told; no dialog', (WidgetTester tester) async {
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(dialog(), findsNothing);
        expect(find.text(byContent ? 'تم حظر هذا الحساب' : 'تم حظر \u2068مقاول\u2069'), findsOneWidget);
        expect(blockedCalls, 1);
        expect(BlockedUsers.instance.all, <String>[_poster]);
        await settle(tester);
      });

      testWidgets('any other refusal is not these dialogs', (WidgetTester tester) async {
        server.refuse = const FormatException('anything');
        await menu(tester, byContent: byContent);
        await block(tester);
        expect(dialog(), findsNothing);
        await settle(tester);
      });
    });
  }

  group('«فتح المشروع» opens the project the way a notice about it does', () {
    testWidgets('the customer\'s own project page, by its id: the page that holds «إلغاء المشروع»', (WidgetTester tester) async {
      ModerationMenu.projectPageForTesting = null;
      final AskedService own = AskedService.fromJson(<String, dynamic>{
        'apiId': _project, 'customerPhone': _me, 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
        'status': 'inProgress', 'isOpen': false, 'services': <String>['سباكة'],
      });
      final UsersCubit users = _signedIn()..requestsOwner = _Own(own);
      addTearDown(users.close);
      late BuildContext context;
      await tester.pumpWidget(BlocProvider<UsersCubit>.value(
        value: users,
        child: BlocProvider<ChatCubit>(
          create: (_) => ChatCubit(),
          child: Builder(builder: (BuildContext c) {
            context = c;
            return const SizedBox();
          }),
        ),
      ));
      final Widget? page = await ModerationMenu.projectPage(context, _project);
      expect(page, isA<FullAskedServcePoge>());
      expect((page! as FullAskedServcePoge).askedService.apiId, _project);
      expect(await ModerationMenu.projectPage(context, '01a0c1d2-0000-7000-8000-00000000ee99'), isNull,
          reason: 'a project that is gone or cannot be read opens nothing');
    });
  });
}
