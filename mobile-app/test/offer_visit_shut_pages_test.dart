// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The visit over a shut project, on the PAGES that draw it (offrw B7 review B, LOW-7). The card's own rule (`visitArrangeLock`) is pinned at the unit and at the card; this file
// holds the three places the PAGE hands the rule to what it draws, each of which a one-line change would silence while every other test stayed green:
//   * the customer's tile draws no «معاينة» over a closed project (and does over an open one);
//   * the customer's visit card over a closed project says why and keeps «لا يناسبني» alone;
//   * the contractor's «عرضي» visit card over a closed project says the same;
//   * the line about a BLOCK («لأنك حظرت هذا الحساب») names the VIEWER as the blocker, so each side draws it only over a block the viewer made (the owner, 27 Nov 2026: «1-yes»).
// The sentences are written out here, never read from the code under test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:shared_preferences/shared_preferences.dart';

import 'schedule_support.dart';

const String _closedLine = 'لا يمكن ترتيب معاينة الآن لأن المشروع مغلق';
const String _blockedLine = 'لا يمكن ترتيب معاينة لأنك حظرت هذا الحساب. يمكنك إلغاء الحظر من «الحسابات المحظورة»';
// The contractor of schedule_support's offer.
const String _contractorId = '01a0c1d2-0000-7000-8000-00000000ee51';

class _HoldsTheList implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

/// The contractor's reading of the project: [blockedByMe] is `customerBlockedByCaller`, the contractor's OWN block of the customer.
AskedService _publicProject({bool blockedByMe = false}) => AskedService.fromJson(<String, dynamic>{
      'apiId': schedProject, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'], 'customerBlockedByCaller': blockedByMe,
    });

/// The offer with a visit in play: [visit] ('none', 'proposed', 'confirmed') a week from the real clock the page reads, proposed by the side [byMe] says.
Map<String, dynamic> _withVisit(String visit, {required bool byMe}) => <String, dynamic>{
      ...schedOffer(stages: false),
      'visitStatus': visit,
      if (visit != 'none') 'visitAt': DateTime.now().add(const Duration(days: 7)).toUtc().toIso8601String(),
      'visitProposedByMe': byMe,
    };

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  Future<void> customerPage(WidgetTester tester, Map<String, dynamic> offer, {required String project}) async {
    userPhone = schedCustomer;
    await schedPump(tester, schedOwnProject(status: project), SchedCubit(SchedStore(offer), schedCustomer), size: const Size(400, 2400));
  }

  Future<void> contractorPage(WidgetTester tester, Map<String, dynamic> offer, {required String project}) async {
    userPhone = schedContractor;
    await schedPump(tester, schedPublicProject(status: project), SchedCubit(SchedStore(offer), schedContractor), size: const Size(400, 2400));
  }

  group('the customer\'s tile', () {
    testWidgets('no visit yet: «معاينة» is drawn over an OPEN project (CONTROL) and NOT over a closed one', (WidgetTester tester) async {
      await customerPage(tester, _withVisit('none', byMe: false), project: 'open');
      expect(key('offerCard-api:q1'), findsOneWidget, reason: 'CONTROL: the offer is drawn');
      expect(key('offerVisit-api:q1'), findsOneWidget, reason: 'CONTROL: an open project takes a visit: the cell is drawn');
      await customerPage(tester, _withVisit('none', byMe: false), project: 'closed');
      expect(key('offerCard-api:q1'), findsOneWidget, reason: 'CONTROL: the offer is still drawn over the closed project');
      expect(key('offerVisit-api:q1'), findsNothing, reason: 'a closed project takes no visit (the server: not_open): no cell to propose one');
      expect(find.text('معاينة'), findsNothing);
    });

    testWidgets('the contractor\'s proposal waits: over an OPEN project «يناسبني» and «لا يناسبني» (CONTROL); over a closed one the line says why and «لا يناسبني» alone is left',
        (WidgetTester tester) async {
      await customerPage(tester, _withVisit('proposed', byMe: false), project: 'open');
      expect(key('visitShutLine'), findsNothing, reason: 'CONTROL: nothing is shut');
      expect(find.text('يناسبني'), findsOneWidget, reason: 'CONTROL: the proposal can be confirmed');
      expect(find.text('لا يناسبني'), findsOneWidget);
      await customerPage(tester, _withVisit('proposed', byMe: false), project: 'closed');
      expect(key('visitShutLine'), findsOneWidget);
      expect(tester.widget<Text>(key('visitShutLine')).data, _closedLine);
      expect(find.text('يناسبني'), findsNothing, reason: 'a confirmation over a closed project is refused: not drawn');
      expect(find.text('اقترح موعدًا آخر'), findsNothing);
      expect(find.text('لا يناسبني'), findsOneWidget, reason: 'a decline always passes');
    });
  });

  group('the block line names the VIEWER as the blocker: drawn only over a block the viewer made', () {
    setUp(() {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      BlockedUsers.instance.remoteForTesting = _HoldsTheList();
    });
    tearDown(() {
      BlockedUsers.instance.clearInMemory();
      BlockedUsers.instance.remoteForTesting = null;
    });

    test('the sentence says «أنت حظرت» and where the way out is', () {
      expect(_blockedLine, contains('لأنك حظرت هذا الحساب'));
      expect(_blockedLine, contains('الحسابات المحظورة'));
    });

    testWidgets('the CUSTOMER: nothing blocked on his list, no line (a block the OTHER side made is on no list of his); he blocked the contractor, the line is there with «لا يناسبني» alone',
        (WidgetTester tester) async {
      await customerPage(tester, _withVisit('proposed', byMe: false), project: 'open');
      expect(key('visitShutLine'), findsNothing, reason: 'CONTROL: nothing is shut');
      expect(find.textContaining('حظرت'), findsNothing, reason: 'no card tells him he blocked somebody he did not');
      await BlockedUsers.instance.block(_contractorId, ownerPhone: schedCustomer, name: 'مقاول');
      expect(BlockedUsers.instance.contains(_contractorId), isTrue, reason: 'CONTROL: the block is in the device\'s list');
      await customerPage(tester, _withVisit('proposed', byMe: false), project: 'open');
      expect(tester.widget<Text>(key('visitShutLine')).data, _blockedLine);
      expect(find.text('يناسبني'), findsNothing);
      expect(find.text('لا يناسبني'), findsOneWidget);
    });

    testWidgets('the CONTRACTOR: the customer blocked HIM (his reading of the project does not say so), no line; he blocked the customer, the line is there with «لا يناسبني» alone',
        (WidgetTester tester) async {
      userPhone = schedContractor;
      Future<void> page(AskedService project) =>
          schedPump(tester, project, SchedCubit(SchedStore(_withVisit('proposed', byMe: false)), schedContractor), size: const Size(400, 2400));
      await page(_publicProject());
      expect(key('visitShutLine'), findsNothing, reason: 'CONTROL: nothing is shut');
      expect(find.textContaining('حظرت'), findsNothing, reason: 'no card tells him he blocked somebody he did not');
      expect(find.text('يناسبني'), findsOneWidget, reason: 'CONTROL: the proposal can be confirmed');
      await page(_publicProject(blockedByMe: true));
      expect(tester.widget<Text>(key('visitShutLine')).data, _blockedLine);
      expect(find.text('يناسبني'), findsNothing);
      expect(find.text('لا يناسبني'), findsOneWidget);
    });
  });

  group('the customer\'s path over the HIRED offer of a project UNDER WAY: the card\'s own rule, not «the project is not open»', () {
    testWidgets('a visit proposed to the customer by the hired contractor is answered («بانتظار تأكيدك», «يناسبني» drawn); the same proposal on a PENDING offer of a closed project is not', (WidgetTester tester) async {
      await customerPage(tester, <String, dynamic>{..._withVisit('proposed', byMe: false), 'status': 'approved'}, project: 'inProgress');
      expect(key('offerCard-api:q1'), findsOneWidget, reason: 'CONTROL: the hired offer is drawn');
      expect(key('visitShutLine'), findsNothing, reason: 'a project under way takes a visit on its hired offer');
      expect(find.textContaining('بانتظار تأكيدك'), findsWidgets, reason: 'the path asks for the answer the card can take');
      expect(find.text('يناسبني'), findsOneWidget);
      await customerPage(tester, _withVisit('proposed', byMe: false), project: 'closed');
      expect(key('visitShutLine'), findsOneWidget, reason: 'CONTROL: a pending offer of a closed project is shut');
      expect(find.textContaining('بانتظار تأكيدك'), findsNothing, reason: 'and its path asks for no answer');
    });
  });

  group('the contractor\'s own card', () {
    testWidgets('the customer\'s proposal waits: over an OPEN project «يناسبني» and «لا يناسبني» (CONTROL); over a closed one the line says why and «لا يناسبني» alone is left',
        (WidgetTester tester) async {
      await contractorPage(tester, _withVisit('proposed', byMe: false), project: 'open');
      expect(key('visitShutLine'), findsNothing, reason: 'CONTROL: nothing is shut');
      expect(find.text('يناسبني'), findsOneWidget, reason: 'CONTROL: the proposal can be confirmed');
      expect(find.text('لا يناسبني'), findsOneWidget);
      await contractorPage(tester, _withVisit('proposed', byMe: false), project: 'closed');
      expect(key('visitShutLine'), findsOneWidget);
      expect(tester.widget<Text>(key('visitShutLine')).data, _closedLine);
      expect(find.text('يناسبني'), findsNothing, reason: 'a confirmation over a closed project is refused: not drawn');
      expect(find.text('اقترح موعدًا آخر'), findsNothing);
      expect(find.text('لا يناسبني'), findsOneWidget, reason: 'a decline always passes');
    });
  });
}
