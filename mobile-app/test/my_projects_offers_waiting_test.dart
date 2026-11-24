// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-MYPROJ-COUNT (offrw B2, push 4a, plan §13.1 item 15, cases CU27 and RR11). «مشاريعي» says «N عروض بانتظار قرارك» from the
// server's `pendingOffersCount`, which a withdrawn, a refused and a passed-over offer leave; `applicationsCount` counts every
// offer ever filed and only grows. Where the server sent no such number (an older one) the card says what it said before; where
// it says 0 it is believed. The page reads the number again with its page: a push heard while it is on screen (a contractor
// withdrew) moves the card from 3 to 2. Every word expected is written out here.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';

Map<String, dynamic> _json(String id, Map<String, dynamic> m) => <String, dynamic>{
      'apiId': id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': _me,
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'districtName': 'الملقا', 'projectType': 'bathroom',
      'contractScope': 'supplyAndInstall', 'serviceDetails': 'وصف طويل لا يظهر على بطاقة المالك', 'services': <String>['سباك'],
      'images': <String>[], 'applicationsCount': 0, 'views': 0,
      ...m,
    };

class _Cubit extends UsersCubit {
  _Cubit(this.rows) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': true});
  }
  List<AskedService> rows;

  /// How often the page asked for its list, and whether it asked from the top.
  final List<bool> asked = <bool>[];

  @override
  Future<void> paginateMyAskedServices({AskedServiceFilter? filter, bool reset = false}) async {
    asked.add(reset);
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
}

AskedService _project(String id, {int count = 0, int? pending, String status = 'open'}) => AskedService.fromJson(_json(id, <String, dynamic>{
      'applicationsCount': count, if (pending != null) 'pendingOffersCount': pending, 'status': status, 'isOpen': status == 'open',
    }));

Future<_Cubit> _pump(WidgetTester tester, List<AskedService> rows, {double width = 400, double textScale = 1}) async {
  final _Cubit cubit = _Cubit(rows);
  addTearDown(cubit.close);
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, 2600 * 3);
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
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return cubit;
}

Finder get _waiting => find.byKey(const ValueKey<String>('myProjectOffersWaiting'));

String _said(WidgetTester tester) {
  final Iterable<String> words = tester.widgetList<Text>(find.descendant(of: _waiting, matching: find.byType(Text))).map((Text t) => t.data ?? '');
  return words.join('|');
}

void main() {
  late bool wasGuest;
  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = false;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  testWidgets('THE SERVER\'S COUNT, not the one that only grows: four offers filed, one waiting, says «عرض واحد بانتظار قرارك»',
      (WidgetTester tester) async {
    await _pump(tester, <AskedService>[_project('01a0c1d2-0000-7000-8000-00000000a001', count: 4, pending: 1)]);
    expect(_waiting, findsOneWidget);
    expect(_said(tester), 'عرض واحد بانتظار قرارك');
  });

  testWidgets('the counted noun follows the app\'s own forms: «عرضان», «3 عروض», «11 عرضًا»', (WidgetTester tester) async {
    for (final (int n, String words) in <(int, String)>[(2, 'عرضان بانتظار قرارك'), (3, '3 عروض بانتظار قرارك'), (11, '11 عرضًا بانتظار قرارك')]) {
      await _pump(tester, <AskedService>[_project('01a0c1d2-0000-7000-8000-00000000a001', count: 12, pending: n)]);
      expect(_said(tester), words, reason: '$n waiting');
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('NONE WAITING although offers were filed (all withdrawn or refused): no «بانتظار قرارك» line at all', (WidgetTester tester) async {
    await _pump(tester, <AskedService>[_project('01a0c1d2-0000-7000-8000-00000000a001', count: 4, pending: 0)]);
    expect(find.text('مشروعك قيد المراجعة', skipOffstage: false), findsNothing, reason: 'CONTROL: another notice is not what is missing');
    expect(_waiting, findsNothing, reason: 'the server says 0: believed, not replaced by the 4 ever filed');
    expect(find.textContaining('بانتظار قرارك'), findsNothing);
  });

  testWidgets('AN OLDER SERVER sends no count: the card says what it said before, from the offers filed', (WidgetTester tester) async {
    final AskedService old = _project('01a0c1d2-0000-7000-8000-00000000a001', count: 4);
    expect(old.pendingOffersCount, isNull, reason: 'CONTROL: the fixture has no pending count');
    await _pump(tester, <AskedService>[old]);
    expect(_said(tester), '4 عروض بانتظار قرارك');
  });

  testWidgets('a project that takes no offers (closed) says nothing even with offers waiting', (WidgetTester tester) async {
    await _pump(tester, <AskedService>[_project('01a0c1d2-0000-7000-8000-00000000a001', count: 4, pending: 2, status: 'closed')]);
    expect(_waiting, findsNothing);
  });

  testWidgets('A PUSH HEARD ON THE PAGE (a contractor withdrew) reads the list again, and the card moves from 3 to 2',
      (WidgetTester tester) async {
    final _Cubit cubit = await _pump(tester, <AskedService>[_project('01a0c1d2-0000-7000-8000-00000000a001', count: 3, pending: 3)]);
    expect(_said(tester), '3 عروض بانتظار قرارك', reason: 'CONTROL');
    final int before = cubit.asked.length;
    cubit.rows = <AskedService>[_project('01a0c1d2-0000-7000-8000-00000000a001', count: 3, pending: 2)];
    ShownPageNudge.pushHeard();
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(cubit.asked.length - before, 1, reason: 'one read, from the top (reset: ${cubit.asked.last})');
    expect(cubit.asked.last, isTrue, reason: 'a reader\'s own requests are read again from their first page');
    expect(_said(tester), 'عرضان بانتظار قرارك');
  });

  for (final double scale in <double>[1.0, 1.3]) {
    for (final double width in <double>[320, 360]) {
      testWidgets('THE LINE FITS at width ${width.toInt()} and text ×$scale (eleven offers: the longest form)', (WidgetTester tester) async {
        await _pump(tester, <AskedService>[_project('01a0c1d2-0000-7000-8000-00000000a001', count: 12, pending: 11)], width: width, textScale: scale);
        expect(_said(tester), '11 عرضًا بانتظار قرارك');
        expect(tester.takeException(), isNull, reason: 'no overflow');
        final Rect r = tester.getRect(_waiting);
        expect(r.left >= -0.5 && r.right <= width + 0.5, isTrue, reason: 'inside the screen');
      });
    }
  }
}
