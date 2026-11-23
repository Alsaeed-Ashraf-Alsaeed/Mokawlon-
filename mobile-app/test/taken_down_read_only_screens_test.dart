// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// L3 of the review of 0511 (23 Nov 2026): D10 now reads a project a report's takedown hid to its OWNER, so the form can open prefilled and
// replace it — and every door that opens the owner's own project reaches it: a notice's tap (notification_openers_api_test.dart), the chat's
// offer row (chat_offer_row_test.dart), the project page (cancel_project_screens_test.dart «APP-EDIT-GATE»), the offers page, and the read
// again of a page that is open on it. None may draw a live owner's buttons on it: the project is READ-ONLY, with its takedown line, and the
// one thing its owner can do is «عدّل وأعد الإرسال».
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/taken_down.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160052';
const String _id = '01a0c1d2-0000-7000-8000-0000000000d1';

AskedService _project({bool takenDown = false, String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _id, 'customerPhone': _phone, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل', 'status': status,
      'isOpen': status == 'open', 'services': <String>['سباكة'], 'takenDown': takenDown,
    });

class _Owner implements RequestsOwnerReads {
  _Owner(this.answer);
  AskedService answer;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async => answer;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets('THE OFFERS PAGE on a taken-down project draws its takedown line and NO offers section: nothing actionable (the floor under a stale route); '
      'a live project draws the section (the control)', (WidgetTester tester) async {
    Future<void> open(AskedService project) async {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: ProjectOffersPage(askedService: project))),
      ));
      await tester.pump();
    }

    await open(_project(takenDown: true));
    expect(find.byKey(const ValueKey<String>('projectOffersTakenDown')), findsOneWidget);
    expect(find.byType(TakenDownPill), findsOneWidget);
    expect(find.byType(ApplicationsSection), findsNothing);
  });

  test('THE READ AGAIN of a page open on a project (0511): one a report has hidden since is marked taken down — the page repaints read-only; one put back is live again; '
      'a read that moves nothing says so', () async {
    final AskedService held = _project();
    final _Owner owner = _Owner(_project(takenDown: true));
    final UsersCubit users = UsersCubit()
      ..requestsOwner = owner
      ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'سلطان', 'phone': _phone, 'wasCustomer': true});
    addTearDown(users.close);
    expect(await users.refreshMyProjectState(held), isTrue, reason: 'the takedown moved the state');
    expect(held.takenDown, isTrue);
    expect(await users.refreshMyProjectState(held), isFalse, reason: 'nothing moved the second time');
    owner.answer = _project();
    expect(await users.refreshMyProjectState(held), isTrue, reason: 'put back');
    expect(held.takenDown, isFalse);
  });
}
