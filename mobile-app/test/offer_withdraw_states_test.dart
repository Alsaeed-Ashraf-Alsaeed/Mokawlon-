// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-WITHDRAW-CLOSED (offrw B2, push 4a, plan §13.1 item 12, case CO44). «سحب العرض» is offered whenever the offer is still
// PENDING, whatever the project says: open, closed by hand, finished, cancelled, taken down by a moderator, or shared with a
// customer the contractor blocked. The server's withdrawal takes the quote's own lock and asks nothing of the project (0307), and
// a contractor who cannot take a waiting offer back from a closed project is held to an offer nobody can decide. A hired,
// refused, passed-over or already withdrawn offer is closed for good: no button. Every word expected is written out here.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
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
const String _project = '01a0c1d2-0000-7000-8000-00000000d487';

const ValueKey<String> _withdraw = ValueKey<String>('myQuoteWithdraw');

AskedService _row(Map<String, dynamic> more) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'date': '2026-11-18T07:00:00.000Z', 'isOpen': true, 'status': 'open', 'location': 'الرياض',
      'projectType': 'bathroom', 'serviceDetails': 'ترميم حمامين', 'services': <String>['سباك'], 'images': <String>[],
      ...more,
    });

ServiceApplication _quote(Map<String, dynamic> more) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-mine', 'contractorPhone': _me, 'message': 'أنفذ العمل خلال أسبوعين', 'price': 30000, 'status': 'pending',
      'date': '2026-11-18T10:00:00.000Z', 'priceMode': 'total', ...more,
    });

UserModel _user() => UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

class _Users extends UsersCubit {
  _Users(this.row, this.quote) {
    currentUserModel = _user();
  }
  final AskedService row;
  final ServiceApplication quote;
  @override
  String get phone => _me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => row;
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

Future<void> _pump(WidgetTester tester, AskedService row, ServiceApplication quote) async {
  final _Users users = _Users(row, quote);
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
      child: MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: MyQuotePage(askedService: row))),
    ),
  ));
  await _frames(tester);
}

void main() {
  late bool wasGuest;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    isGuestUser = false;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  // A PENDING offer, over every state its project can be in.
  final Map<String, Map<String, dynamic>> projects = <String, Map<String, dynamic>>{
    'open': <String, dynamic>{},
    'closed by the customer': <String, dynamic>{'status': 'closed', 'isOpen': false},
    'completed': <String, dynamic>{'status': 'completed', 'isOpen': false},
    'cancelled': <String, dynamic>{'status': 'closed', 'isOpen': false, 'cancelledAt': '2026-11-20T10:00:00.000Z'},
    'in progress with another contractor': <String, dynamic>{'status': 'inProgress', 'isOpen': false},
    'taken down by a moderator': <String, dynamic>{'status': 'closed', 'isOpen': false, 'takenDown': true},
    'the customer is blocked by the contractor': <String, dynamic>{'customerBlockedByCaller': true},
  };
  for (final MapEntry<String, Map<String, dynamic>> p in projects.entries) {
    testWidgets('A PENDING OFFER over a project ${p.key}: «سحب العرض» is in the bar', (WidgetTester tester) async {
      await _pump(tester, _row(p.value), _quote(<String, dynamic>{}));
      expect(find.byKey(const ValueKey<String>('myQuoteBar')), findsOneWidget, reason: 'CONTROL: the bar is drawn');
      expect(find.byKey(_withdraw), findsOneWidget, reason: 'a waiting offer can always be taken back');
      expect(find.text('سحب العرض'), findsOneWidget);
    });
  }

  // A CLOSED offer, over an open project: nothing to withdraw.
  final Map<String, Map<String, dynamic>> closed = <String, Map<String, dynamic>>{
    'hired': <String, dynamic>{'status': 'approved'},
    'refused by the customer': <String, dynamic>{'status': 'rejected'},
    'passed over for another hire': <String, dynamic>{'status': 'rejected', 'lostToHire': true},
    'already withdrawn': <String, dynamic>{'status': 'withdrawn'},
  };
  for (final MapEntry<String, Map<String, dynamic>> q in closed.entries) {
    for (final MapEntry<String, Map<String, dynamic>> p in <MapEntry<String, Map<String, dynamic>>>[
      MapEntry<String, Map<String, dynamic>>('open', projects['open']!),
      MapEntry<String, Map<String, dynamic>>('closed by the customer', projects['closed by the customer']!),
    ]) {
      testWidgets('AN OFFER ${q.key}, over a project ${p.key}: no «سحب العرض»', (WidgetTester tester) async {
        await _pump(tester, _row(p.value), _quote(q.value));
        expect(find.text('عرضي على هذا المشروع'), findsOneWidget, reason: 'CONTROL: the page is there');
        expect(find.byKey(_withdraw), findsNothing);
        expect(find.text('سحب العرض'), findsNothing);
      });
    }
  }
}
