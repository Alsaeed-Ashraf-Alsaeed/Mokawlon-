// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The visit over a shut project, on the PAGES that draw it (offrw B7 review B, LOW-7). The card's own rule (`visitArrangeLock`) is pinned at the unit and at the card; this file
// holds the three places the PAGE hands the rule to what it draws, each of which a one-line change would silence while every other test stayed green:
//   * the customer's tile draws no «معاينة» over a closed project (and does over an open one);
//   * the customer's visit card over a closed project says why and keeps «لا يناسبني» alone;
//   * the contractor's «عرضي» visit card over a closed project says the same.
// The sentences are written out here, never read from the code under test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;

import 'schedule_support.dart';

const String _closedLine = 'لا يمكن ترتيب معاينة الآن لأن المشروع مغلق';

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
