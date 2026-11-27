// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أضف مشروع» MOVED FROM THE BAR TO «مشاريعي» (the owner, 16 Nov 2026, first-hand: «in the user app there is a bottom nav bar
// called add project remove it», then «in my projects … add a button to add a project instead of the one that we will delete
// it»). The page is drawn under a floating button, as «عقاراتي» is, so its list leaves room under the last card: scrolled to
// the end, no card is under the button. A list drawn under no floating button (the contractor's «المشاريع» tab) keeps its own
// gap. That the profile's «مشاريعي» carries the button, and that it opens the form, is profile_activity_rows_test's; that the
// bar has no centre for a customer is centre_action_test's and home_requests_tab_label_test's.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/widgets/hides_while_scrolling_down.dart' show kFloatingButtonRoom;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';

AskedService _row(int i) => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p$i', 'customerName': '', 'customerImageUrl': '', 'customerPhone': _me,
      'date': DateTime.now().toUtc().subtract(Duration(hours: 3 + i)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'districtName': 'الملقا', 'projectType': 'bathroom',
      'contractScope': 'supplyAndInstall', 'serviceDetails': 'مشروع رقم $i', 'services': <String>['سباك'],
      'images': <String>[], 'applicationsCount': i, 'views': 10 + i, 'budgetMax': 25000,
    });

/// A customer whose «مشاريعي» holds [count] projects, all on one page.
class _Cubit extends UsersCubit {
  _Cubit(this.count) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': true});
  }
  final int count;

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {
    emit(MyAskedServices(<AskedService>[for (int i = 0; i < count; i++) _row(i)], true, filter: filter ?? AskedServiceFilter.all));
  }
}

/// «مشاريعي» on the phone's face (1080x2400 at 2.625), under a floating button when [fab].
Future<void> _pump(WidgetTester tester, {required bool fab, int count = 10}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Cubit cubit = _Cubit(count);
  addTearDown(cubit.close);
  await tester.pumpWidget(BlocProvider<UsersCubit>.value(
    value: cubit,
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            floatingActionButton: fab
                ? FloatingActionButton.extended(key: const ValueKey<String>('fab'), onPressed: () {}, label: const Text('أضف مشروع'))
                : null,
            body: const MyRequestsPage(onlyMine: true),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder _list = find.byWidgetPredicate((Widget w) => w is ListView && w.scrollDirection == Axis.vertical);

void main() {
  testWidgets('UNDER A FLOATING BUTTON: scrolled to the end, the last project\'s card ends above the button, actions and all',
      (WidgetTester tester) async {
    await _pump(tester, fab: true);
    expect(find.byKey(const ValueKey<String>('myProjectCard-p0')), findsOneWidget, reason: 'CONTROL: the projects are drawn');
    await tester.drag(_list.first, const Offset(0, -20000));
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    final Finder last = find.byKey(const ValueKey<String>('myProjectCard-p9'));
    expect(last, findsOneWidget, reason: 'CONTROL: scrolled to the last project');
    final double cardBottom = tester.getRect(last).bottom;
    final double buttonTop = tester.getRect(find.byKey(const ValueKey<String>('fab'))).top;
    expect(cardBottom, lessThanOrEqualTo(buttonTop), reason: 'the last card ($cardBottom) ends above the button ($buttonTop)');
    // The button's own height, margin and a gap (and the gesture bar's inset, none on this view), not a flat 90.h (pathwalk item 51, 27 Nov 2026).
    expect(tester.widget<ListView>(_list.first).padding!.resolve(TextDirection.rtl).bottom, kFloatingButtonRoom);
  });

  testWidgets('UNDER NO FLOATING BUTTON (the contractor\'s board tab is drawn so): the list keeps its own gap', (WidgetTester tester) async {
    await _pump(tester, fab: false);
    expect(find.byKey(const ValueKey<String>('myProjectCard-p0')), findsOneWidget, reason: 'CONTROL: the projects are drawn');
    expect(tester.widget<ListView>(_list.first).padding!.resolve(TextDirection.rtl).bottom, 24.h);
  });
}
