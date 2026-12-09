// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// W8-3 (pathwalk, walk 8, 9 Dec 2026): the poster row of the customer's OWN project page said the trades the project
// was filed under («مقاول عام · عظم بالمواد · …») over «صاحب المشروع · عرض الملف», where a contractor's page of the
// same project says the customer's first name. «طلباتي»'s rows (D9, D10) carried no name, so [AskedService.heading]
// fell back to the job. They now carry the first name the boards show everyone else (`posterFirstName`, 0318's stored
// column), and the app's translation of them keeps it. Each rule with the wrong answer present: the trades are on the
// row, so a heading that fell back to them would be drawn; the viewer's own FULL name is on the cubit, so a page that
// drew it instead of the first name would be seen too.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';

// A number declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';
const String _trades = 'سباكة · كهرباء';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _tradeLabels = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 9, 'label': 'كهرباء'}],
};

/// One of «طلباتي»'s rows as D10 answers it (MY_REQUEST), open, with two trades; [m] on top.
Map<String, dynamic> _mine([Map<String, dynamic> m = const <String, dynamic>{}]) => <String, dynamic>{
      'id': '01a0c1d2-0000-7000-8000-00000000a803', 'slug': 's-a803', 'details': 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس',
      'status': 'open', 'reviewNote': '', 'cityId': 7, 'districtId': null, 'lat': null, 'lng': null,
      'locationUrl': '', 'projectTypeKey': null, 'contractScope': null, 'budgetMin': 0, 'budgetMax': 60000,
      'isUrgent': false, 'applicationsCount': 0, 'views': 0, 'tradeIds': <int>[3, 9], 'specs': <String, dynamic>{},
      'sitePhotos': <Map<String, dynamic>>[], 'inspirationPhotos': <Map<String, dynamic>>[],
      'postedAt': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(), 'publishedAt': null,
      'completedAt': null, 'cancelledAt': null, 'cancelledByModerator': false, 'replaceable': false,
      ...m,
    };

AskedService _read(Map<String, dynamic> row) => AskedService.fromJson(
    requestJsonFromMine(row, PlaceNames.fromJson(_places), TradeNames.fromJson(_tradeLabels), phone: _me));

/// The signed-in customer, with a FULL name the first name is not.
class _Cubit extends UsersCubit {
  _Cubit() {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'سارة عبدالله القحطاني', 'phone': _me});
  }
  @override
  String get phone => _me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => true;
  @override
  Future<ServiceApplication?> loadMyApplication(AskedService askedService) async => null;
}

Future<void> _pump(WidgetTester tester, AskedService row) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>(create: (_) => _Cubit()),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: FullAskedServcePoge(askedService: row)),
      ),
    ),
  ));
  await tester.pump();
  await tester.pump();
}

void main() {
  late bool wasGuest;
  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = false;
  });
  tearDown(() => isGuestUser = wasGuest);

  test('THE TRANSLATION keeps the first name D9/D10 send, and the heading is it; a row without one says none, and the heading is the job', () {
    final AskedService named = _read(_mine(<String, dynamic>{'posterFirstName': 'سارة'}));
    expect(named.posterFirstName, 'سارة');
    expect(named.heading, 'سارة');
    expect(named.customerPhone, _me, reason: 'still the viewer\'s own row');
    // An older server sends no key; a wrong type is no name either.
    for (final (String what, Map<String, dynamic> row) in <(String, Map<String, dynamic>)>[
      ('no key', _mine()),
      ('null', _mine(<String, dynamic>{'posterFirstName': null})),
      ('a number', _mine(<String, dynamic>{'posterFirstName': 7})),
      ('empty', _mine(<String, dynamic>{'posterFirstName': ''})),
    ]) {
      final AskedService s = _read(row);
      expect(s.posterFirstName, '', reason: what);
      expect(s.heading, _trades, reason: '$what: CONTROL, the trades are on the row, so a heading that falls back to them is seen');
    }
  });

  testWidgets('THE PAGE: the customer\'s own project heads its poster row with the first name, never the trades, and not the viewer\'s full name',
      (WidgetTester tester) async {
    final Finder row = find.byKey(const ValueKey<String>('requestPublisherProfile'));
    // CONTROL first: a row with no name draws the trades IN the poster row, so the finder below can see what it checks.
    await _pump(tester, _read(_mine()));
    expect(find.descendant(of: row, matching: find.text(_trades)), findsOneWidget, reason: 'CONTROL: the old answer, drawn');

    await _pump(tester, _read(_mine(<String, dynamic>{'posterFirstName': 'سارة'})));
    expect(row, findsOneWidget);
    expect(find.descendant(of: row, matching: find.text('سارة')), findsOneWidget);
    expect(find.descendant(of: row, matching: find.text(_trades)), findsNothing);
    expect(find.descendant(of: row, matching: find.text('سارة عبدالله القحطاني')), findsNothing,
        reason: 'what a contractor reads, not the account\'s full name');
    expect(find.descendant(of: row, matching: find.text('صاحب المشروع · عرض الملف')), findsOneWidget);
  });
}
