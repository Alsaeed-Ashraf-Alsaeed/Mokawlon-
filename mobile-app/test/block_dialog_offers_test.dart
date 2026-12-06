// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL3 (the server half is BL1 + BL2; the site is paused): the block confirmation says what a block does to an offer, in a
// SECOND paragraph under the sentence that says where the list is (the owner approved the words word for word, 27 and 28 Nov 2026):
//   * S3, for a customer: «وإن كان لهذا الحساب عرض على أحد مشاريعك لم تقرر فيه بعد، فسيُلغى العرض ويُبلَّغ صاحبه بذلك، ولن يعود إن ألغيت الحظر.»
//   * S4, for a contractor: «وإن كان لك عرض على مشروع لهذا الحساب لم يُقرَّر فيه بعد، فسيُسحب، ولن تستطيع التقديم على ذلك المشروع مرة أخرى.» (the owner, 30 Nov 2026, «4-b»)
// The role is the signed-in account's own (`wasCustomer`). Each paragraph is its own `Text`, never appended to pathwalk's sentence, which
// `report_block_by_content_test.dart` finds by «يمكنك إلغاء الحظر». Every word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

const String _mine = '01a0c1d2-0000-7000-8000-0000000000c9';
const String _poster = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _advert = '01a0c1d2-0000-7000-8000-00000000ee01';

// Pathwalk's sentence (item 44), word for word, as the dialog says it today: the first paragraph, untouched by this batch.
const String _list =
    'لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من: حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة.';
// S3 and S4, the owner's words.
const String _s3 = 'وإن كان لهذا الحساب عرض على أحد مشاريعك لم تقرر فيه بعد، فسيُلغى العرض ويُبلَّغ صاحبه بذلك، ولن يعود إن ألغيت الحظر.';
const String _s4 = 'وإن كان لك عرض على مشروع لهذا الحساب لم يُقرَّر فيه بعد، فسيُسحب، ولن تستطيع التقديم على ذلك المشروع مرة أخرى.';

class _Server implements BlockedRemote {
  final List<String> calls = <String>[];

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async => calls.add('PUT $blockedId');

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');

  @override
  Future<String> blockByContent(ContentRef content) async {
    calls.add('M2b');
    return _poster;
  }
}

class _Filer implements ReportFiler {
  final List<String> filed = <String>[];

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async => filed.add('O1 $reportedId');

  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async =>
      filed.add('O1b ${content.id}');
}

UsersCubit _signedIn({required bool customer}) => UsersCubit()
  ..currentUserModel = UserModel(
    name: customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
    comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: customer, jobsDone: <dynamic>[],
    assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], apiId: _mine,
  );

void main() {
  late _Server server;
  late _Filer filer;
  late bool wasGuest;
  late String? wasPhone;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
    server = _Server();
    filer = _Filer();
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    BlockedUsers.instance.remoteForTesting = server;
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
    debugReportFiler = filer;
    userPhone = _me;
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    debugReportFiler = null;
    userPhone = wasPhone;
    isGuestUser = wasGuest;
  });

  /// The menu of a profile page (a block by account) or of a content page (a block by content), for a customer or a contractor.
  Future<void> menu(WidgetTester tester, {required bool customer, bool byContent = false, double textScale = 1}) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        key: UniqueKey(),
        builder: (BuildContext context, Widget? child) =>
            MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
        home: BlocProvider<UsersCubit>.value(
          value: _signedIn(customer: customer),
          child: Scaffold(
            appBar: AppBar(actions: <Widget>[
              ModerationMenu(
                authorPhone: '',
                authorId: byContent ? '' : _poster,
                authorName: byContent ? '' : 'مقاول',
                kind: byContent ? ReportedContentKind.property : ReportedContentKind.profile,
                contentId: byContent ? _advert : '',
                content: byContent ? const ContentRef(ContentRefKind.property, _advert) : null,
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

  /// The texts inside the confirmation, top to bottom.
  List<String> said(WidgetTester tester) => <String>[
        for (final Element e in find.descendant(of: find.byType(AlertDialog), matching: find.byType(Text)).evaluate())
          if ((e.widget as Text).data != null) (e.widget as Text).data!,
      ];

  Future<void> settle(WidgetTester tester) => tester.pump(const Duration(seconds: 5));

  group('THE BLOCK CONFIRMATION says what a block does to an offer, by the role of the one who blocks (S3, S4)', () {
    for (final bool byContent in <bool>[false, true]) {
      final String door = byContent ? 'by content (M2b)' : 'by account (M2)';

      testWidgets('A CUSTOMER ($door): pathwalk\'s sentence, then S3 as a second paragraph; no S4', (WidgetTester tester) async {
        await menu(tester, customer: true, byContent: byContent);
        await choose(tester, 'حظر هذا الحساب');
        final List<String> texts = said(tester);
        expect(texts, contains(_list), reason: 'the first paragraph is exactly pathwalk\'s, in a Text of its own');
        expect(texts, contains(_s3), reason: 'S3, the owner\'s words, in a Text of its own');
        expect(texts, isNot(contains(_s4)), reason: 'S4 is the contractor\'s');
        expect(texts.indexOf(_s3), greaterThan(texts.indexOf(_list)), reason: 'under it, not above it');
        expect(texts.where((String t) => t.contains('يمكنك إلغاء الحظر')), <String>[_list], reason: 'S3 is not part of the sentence the pin finds');
        // Under it on the screen, too.
        expect(tester.getTopLeft(find.text(_s3)).dy, greaterThan(tester.getBottomLeft(find.text(_list)).dy - 1));
        await tester.tap(find.text('إلغاء'));
        await tester.pumpAndSettle();
        expect(server.calls, isEmpty, reason: 'cancelled: nothing was blocked');
      });

      testWidgets('A CONTRACTOR ($door): pathwalk\'s sentence, then S4 as a second paragraph; no S3', (WidgetTester tester) async {
        await menu(tester, customer: false, byContent: byContent);
        await choose(tester, 'حظر هذا الحساب');
        final List<String> texts = said(tester);
        expect(texts, contains(_list));
        expect(texts, contains(_s4), reason: 'S4, the owner\'s words, in a Text of its own');
        expect(texts, isNot(contains(_s3)), reason: 'S3 is the customer\'s');
        expect(texts.indexOf(_s4), greaterThan(texts.indexOf(_list)));
        expect(texts.where((String t) => t.contains('يمكنك إلغاء الحظر')), <String>[_list]);
        await tester.tap(find.text('إلغاء'));
        await tester.pumpAndSettle();
        expect(server.calls, isEmpty);
      });
    }

    testWidgets('THE BUTTONS are on the screen with no scrolling, and «حظر» still blocks (the paragraph changes nothing else)', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await menu(tester, customer: true);
      await choose(tester, 'حظر هذا الحساب');
      final Rect screen = tester.getRect(find.byType(MaterialApp).first);
      for (final String button in <String>['إلغاء', 'حظر']) {
        final Rect r = tester.getRect(find.widgetWithText(TextButton, button));
        expect(screen.contains(r.topLeft) && screen.contains(r.bottomRight), isTrue, reason: '«$button» is on the screen: $r in $screen');
      }
      expect(tester.state<ScrollableState>(find.byType(Scrollable)).position.maxScrollExtent, 0,
          reason: 'the content scrolls only if the screen is too small for it: nothing to scroll here, the person reads both paragraphs whole');
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(server.calls, <String>['PUT $_poster'], reason: 'the block went out as always');
      await settle(tester);
    });

    testWidgets('A HUGE TEXT SIZE does not overflow: the paragraphs scroll above the buttons, which stay reachable', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await menu(tester, customer: true, textScale: 2.5);
      await choose(tester, 'حظر هذا الحساب');
      expect(tester.takeException(), isNull, reason: 'no overflow stripes at 2.5x');
      expect(tester.state<ScrollableState>(find.byType(Scrollable)).position.maxScrollExtent, greaterThan(0),
          reason: 'the control: at this size the paragraphs do not fit, and it is they that scroll');
      final Rect screen = tester.getRect(find.byType(MaterialApp).first);
      final Rect button = tester.getRect(find.widgetWithText(TextButton, 'حظر'));
      expect(screen.contains(button.topLeft) && screen.contains(button.bottomRight), isTrue, reason: '«حظر» stays on the screen: $button');
      await tester.tap(find.text('حظر'));
      await tester.pumpAndSettle();
      expect(server.calls, <String>['PUT $_poster']);
      await settle(tester);
    });

    // BL5b (owner 4-b, 30 Nov 2026): S4 is longer now («…ولن تستطيع التقديم على ذلك المشروع مرة أخرى.»). A contractor at text scale 2.0 on a 411 dp and a
    // 360 dp wide phone (dp, so the physical size is the dp size times the ratio): nothing overflows, both buttons can be hit (a missed tap only WARNS, and
    // `hitTestWarningShouldBeFatal` is on in setUp), and each one does its work.
    for (final (String face, double dpWidth, double dpHeight) in <(String, double, double)>[('411 dp', 411, 891), ('360 dp', 360, 800)]) {
      testWidgets('S4 AT TEXT SCALE 2.0 on a $face face: no overflow, both buttons are reachable and hit-testable', (WidgetTester tester) async {
        tester.view.devicePixelRatio = 2.625;
        tester.view.physicalSize = Size(dpWidth * 2.625, dpHeight * 2.625);
        addTearDown(tester.view.reset);
        for (final bool block in <bool>[false, true]) {
          await menu(tester, customer: false, textScale: 2.0);
          await choose(tester, 'حظر هذا الحساب');
          expect(tester.takeException(), isNull, reason: 'no overflow stripes at 2.0x on $face');
          expect(said(tester), contains(_s4), reason: 'the contractor reads S4 whole');
          final Rect screen = tester.getRect(find.byType(MaterialApp).first);
          for (final String button in <String>['إلغاء', 'حظر']) {
            final Finder f = find.widgetWithText(TextButton, button);
            // The buttons are outside the scroll (the dialog's actions), so they are on the screen whatever the paragraphs do.
            final Rect r = tester.getRect(f);
            expect(screen.contains(r.topLeft) && screen.contains(r.bottomRight), isTrue, reason: '«$button» is on the screen on $face: $r in $screen');
          }
          await tester.tap(find.widgetWithText(TextButton, block ? 'حظر' : 'إلغاء'), warnIfMissed: true);
          await tester.pumpAndSettle();
          expect(find.byType(AlertDialog), findsNothing, reason: 'the tap reached the button and closed the dialog on $face');
          expect(server.calls, block ? <String>['PUT $_poster'] : isEmpty, reason: block ? 'block went out' : 'cancel blocked nobody');
          await settle(tester);
          server.calls.clear();
        }
      });
    }

    testWidgets('AFTER A REPORT, «also block» says the same paragraph for its role (a customer S3, a contractor S4)', (WidgetTester tester) async {
      for (final (bool customer, String line, String other) in <(bool, String, String)>[(true, _s3, _s4), (false, _s4, _s3)]) {
        await menu(tester, customer: customer);
        await choose(tester, 'الإبلاغ عن');
        await tester.tap(find.text('محتوى مسيء أو غير لائق'));
        await tester.pump();
        await tester.tap(find.text('إرسال البلاغ'));
        await tester.pumpAndSettle();
        final List<String> texts = said(tester);
        expect(texts, contains(_list), reason: 'customer: $customer');
        expect(texts, contains(line), reason: 'customer: $customer');
        expect(texts, isNot(contains(other)), reason: 'customer: $customer');
        await tester.tap(find.text('إلغاء'));
        await tester.pumpAndSettle();
        await settle(tester);
      }
      expect(filer.filed, hasLength(2), reason: 'two reports, one each; nothing blocked');
      expect(server.calls, isEmpty);
    });

    testWidgets('A CALLER THAT CANNOT TELL THE ROLE says nothing about offers (the control: no paragraph, no wrong words)', (WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Builder(
            builder: (BuildContext context) => TextButton(
              onPressed: () => confirmBlock(context, phone: '', displayName: 'مقاول'),
              child: const Text('open'),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      final List<String> texts = said(tester);
      expect(texts, contains(_list));
      expect(texts, isNot(contains(_s3)));
      expect(texts, isNot(contains(_s4)));
    });
  });
}
