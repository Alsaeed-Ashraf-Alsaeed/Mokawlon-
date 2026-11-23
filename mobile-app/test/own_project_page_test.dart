// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NOTHING AN OWNER CANNOT USE ON HIS OWN ITEM, on the project page (pathwalk item 19, the property page's sibling; owner,
// 23 Nov 2026). The page already took the bookmark and the report menu off one's own project; the red «إخفاء المحتوى» a listed
// moderator is offered was still there, and would hide his own project from himself. Known as his own by the row or by the
// server's word; someone else's keeps it.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/own_content_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _stranger = '+966552160051';

const Key _takedown = ValueKey<String>('moderator-takedown');

AskedService _row({String customer = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000f001', 'customerName': '', 'customerImageUrl': '', 'customerPhone': customer,
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'projectType': 'bathroom', 'contractScope': 'supplyAndInstall',
      'serviceDetails': 'ترميم حمامين', 'services': <String>['سباك'], 'applicationsCount': 0, 'views': 1, 'images': <String>[],
      'posterFirstName': 'سلطان',
    });

class _Cubit extends UsersCubit {
  _Cubit({required this.serverSaysMine}) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'c1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': true});
  }
  final bool serverSaysMine;
  @override
  String get phone => _me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => serverSaysMine;
  @override
  Future<bool> refreshProjectState(AskedService askedService) async => false;
}

Future<void> _pump(WidgetTester tester, AskedService row, {bool serverSaysMine = false}) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>(create: (_) => _Cubit(serverSaysMine: serverSaysMine)),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: FullAskedServcePoge(askedService: row)),
      ),
    ),
  ));
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

void main() {
  late bool wasGuest;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    isGuestUser = false;
    ModeratorSession.instance.standing(listed: true, elevated: false);
  });
  tearDown(() {
    isGuestUser = wasGuest;
    ModeratorSession.instance.forget();
  });

  testWidgets('CONTROL: someone else\'s project (a board\'s row) has «إخفاء المحتوى» for a listed moderator', (WidgetTester tester) async {
    await _pump(tester, _row());
    expect(find.byKey(_takedown), findsOneWidget);
    expect(find.byType(OwnContentBanner), findsNothing);
  });

  testWidgets('CONTROL: a viewer who is no moderator has none', (WidgetTester tester) async {
    ModeratorSession.instance.forget();
    await _pump(tester, _row());
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('one\'s OWN project, by the row (its customer is the viewer): no «إخفاء المحتوى» though he is a listed moderator',
      (WidgetTester tester) async {
    await _pump(tester, _row(customer: _me));
    expect(find.byType(OwnContentBanner), findsOneWidget, reason: 'it is read as his own');
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('one\'s OWN project, by the server\'s word (the board\'s row names no customer): no «إخفاء المحتوى»',
      (WidgetTester tester) async {
    await _pump(tester, _row(), serverSaysMine: true);
    expect(find.byType(OwnContentBanner), findsOneWidget);
    expect(find.byKey(_takedown), findsNothing);
  });

  testWidgets('CONTROL: another customer\'s own-looking row (a different phone) is not his', (WidgetTester tester) async {
    await _pump(tester, _row(customer: _stranger));
    expect(find.byKey(_takedown), findsOneWidget);
  });
}
