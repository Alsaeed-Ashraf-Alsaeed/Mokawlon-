// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL0: «تراجع» on «الحسابات المحظورة» blocks the account again, and a hire made meanwhile refuses it (409
// `block_hired`, `block_working`). The page says the TABLE's sentence (S1 with «أحد مشاريعك», S28 with «أحد مشاريعه»; the owner
// approved both) in its own snackbar, with NO button, no line cut and no ellipsis (a person reads all of 143 or 152 characters), and for
// eight seconds. The account stays unblocked, and nothing is sent again (the plan's v2.2 L6 and v2.4 R3-3).
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/blocked_accounts_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee74';

const String _s1 =
    'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على أحد مشاريعك. ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.';
const String _s28 =
    'لا يمكنك حظر هذا العميل الآن لأنك تعمل على أحد مشاريعه. يمكنك الإبلاغ عنه بدلًا من ذلك وسيراجع المشرفون بلاغك، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.';

class _Server implements BlockedRemote {
  final List<BlockedAccount> list = <BlockedAccount>[const BlockedAccount(_a, name: 'مؤسسة الاختبار')];
  final List<String> calls = <String>[];
  Object? refuseBlock;

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    calls.add('GET');
    return List<BlockedAccount>.of(list);
  }

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    calls.add('PUT $blockedId');
    if (refuseBlock != null) throw refuseBlock!;
    if (!list.any((BlockedAccount a) => a.id == blockedId)) list.insert(0, BlockedAccount(blockedId));
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    calls.add('DELETE $blockedId');
    list.removeWhere((BlockedAccount a) => a.id == blockedId);
  }

  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
}

void main() {
  late _Server server;
  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
    server = _Server();
    BlockedUsers.instance.remoteForTesting = server;
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
    userPhone = _me;
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    userPhone = null;
  });

  Future<void> open(WidgetTester tester) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => const MaterialApp(home: BlockedAccountsPage()),
    ));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
  }

  /// Lifts the block, waits for the snackbar to slide in, and presses «تراجع».
  Future<void> undo(WidgetTester tester) async {
    await tester.tap(find.text('إلغاء الحظر'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('تراجع'), findsOneWidget);
    await tester.tap(find.text('تراجع'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
  }

  for (final (String reason, Object refusal, String sentence) in <(String, Object, String)>[
    ('block_hired', const BlockHired(blockedId: _a, projectId: _project, label: 'ترميم', sentence: _s1), _s1),
    ('block_working', const BlockWorking(blockedId: _a, projectId: _project, label: 'ترميم', sentence: _s28), _s28),
  ]) {
    group('«تراجع» refused: $reason', () {
      testWidgets('the TABLE\'s sentence is said in its own snackbar, with no button; the account stays unblocked; nothing is sent again',
          (WidgetTester tester) async {
        await open(tester);
        server.refuseBlock = refusal;
        await undo(tester);
        final Finder snack = find.byKey(const ValueKey<String>('blockRefused'));
        expect(snack, findsOneWidget);
        expect(find.descendant(of: snack, matching: find.text(sentence)), findsOneWidget);
        expect(find.text('تراجع'), findsNothing, reason: 'no button on the refusal: there is nothing to take back');
        expect(find.descendant(of: snack, matching: find.byType(TextButton)), findsNothing);
        expect(find.textContaining('تم إلغاء حظر'), findsNothing, reason: 'the first snackbar is replaced, not stacked');
        expect(BlockedUsers.instance.all, isEmpty, reason: 'the account stays unblocked');
        expect(find.text('إلغاء الحظر'), findsNothing);
        expect(server.calls.where((String c) => c.startsWith('PUT')), <String>['PUT $_a'], reason: 'one attempt');
        await tester.pump(const Duration(seconds: 9));
        expect(server.calls.where((String c) => c.startsWith('PUT')), hasLength(1), reason: 'never retried');
      });

      testWidgets('NO LINE IS CUT: no line cap, no ellipsis, the whole sentence is drawn on as many lines as it takes', (WidgetTester tester) async {
        await open(tester);
        server.refuseBlock = refusal;
        await undo(tester);
        final Finder text = find.descendant(of: find.byKey(const ValueKey<String>('blockRefused')), matching: find.text(sentence));
        final Text widget = tester.widget<Text>(text);
        expect(widget.maxLines, isNull, reason: 'a cap at three lines cut S28 in the review\'s render');
        expect(widget.overflow, isNot(TextOverflow.ellipsis));
        final RenderParagraph paragraph = tester.renderObject<RenderParagraph>(text);
        expect(paragraph.didExceedMaxLines, isFalse);
        // Cut or not, the snackbar must fit the screen: it is no taller than a third of it.
        expect(tester.getRect(find.byKey(const ValueKey<String>('blockRefused'))).height, lessThan(800 / 3));
      });

      testWidgets('it stays EIGHT seconds, not five: still on screen at seven, gone by ten', (WidgetTester tester) async {
        await open(tester);
        server.refuseBlock = refusal;
        await undo(tester);
        expect(tester.widget<SnackBar>(find.byKey(const ValueKey<String>('blockRefused'))).duration, const Duration(seconds: 8));
        // Frame by frame, so each window runs its animations and its timer as a phone does (one long pump would start the timer late).
        Future<void> elapse(int tenths) async {
          for (int i = 0; i < tenths; i++) {
            await tester.pump(const Duration(milliseconds: 100));
          }
        }

        await elapse(60);
        expect(find.byKey(const ValueKey<String>('blockRefused')), findsOneWidget, reason: 'six seconds on: five would have closed it');
        await elapse(10);
        expect(find.byKey(const ValueKey<String>('blockRefused')), findsOneWidget, reason: 'seven seconds on');
        await elapse(30);
        expect(find.byKey(const ValueKey<String>('blockRefused')), findsNothing, reason: 'gone by ten');
      });
    });
  }

  group('«تراجع» TAKEN is as it was', () {
    testWidgets('the account is blocked again with its name, no refusal snackbar', (WidgetTester tester) async {
      await open(tester);
      await undo(tester);
      expect(find.byKey(const ValueKey<String>('blockRefused')), findsNothing);
      expect(BlockedUsers.instance.all, <String>[_a]);
      expect(BlockedUsers.instance.nameOf(_a), 'مؤسسة الاختبار');
      await tester.pump(const Duration(seconds: 9));
    });

    testWidgets('a connection that fails keeps the block here, to send again: no refusal is said', (WidgetTester tester) async {
      await open(tester);
      server.refuseBlock = const FormatException('network');
      await undo(tester);
      expect(find.byKey(const ValueKey<String>('blockRefused')), findsNothing);
      expect(BlockedUsers.instance.all, <String>[_a]);
      await tester.pump(const Duration(seconds: 9));
    });
  });
}
