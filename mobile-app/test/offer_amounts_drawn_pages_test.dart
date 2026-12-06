// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B4, PRICE-LABEL-SWEEP, the two whole PAGES that draw an offer's stored price on their own (the pure functions and the pin are
// offer_amounts_drawn_as_stored_test.dart's, the offer's own surfaces offer_amounts_drawn_widgets_test.dart's): the project page's bottom bar, where the
// contractor's filed quote says its price beside its state, and the moderator's «مسار العرض», whose header and path name the offer's prices. A stored 1000.50
// says «1,000.50 ريال» and «1,001» is nowhere in view; a whole 1000 says «1,000 ريال» as before.
//
// Every expected sentence is written out here by hand from the rule, never read from the code under test.
//
// Fixtures: no phone-shaped digit run (the amounts are grouped with «,» or are short).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/report_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/moderator_offer_page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';

// ---------------------------------------------------------------------------------------------------------------- the project page

AskedService _project() => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000f001', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'districtName': 'الملقا', 'projectType': 'bathroom',
      'contractScope': 'supplyAndInstall', 'budgetMin': 20000, 'budgetMax': 40000, 'serviceDetails': 'ترميم حمامين في شقة مسكونة',
      'services': <String>['سباك'], 'applicationsCount': 4, 'views': 37, 'images': <String>[], 'posterFirstName': 'سلطان',
    });

class _Contractor extends UsersCubit {
  _Contractor(this.mine) {
    currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'c1', 'name': 'مقاول', 'phone': _me, 'wasCustomer': false});
  }
  final ServiceApplication mine;
  @override
  String get phone => _me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
  @override
  Future<ServiceApplication?> loadMyApplication(AskedService askedService) async => mine;
}

ServiceApplication _quote(num price) => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _me, 'message': 'أنفذ العمل خلال أسبوعين', 'price': price, 'status': 'pending', 'date': '2026-11-16T10:00:00.000Z',
    });

Future<void> _pumpProject(WidgetTester tester, num price) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final _Contractor cubit = _Contractor(_quote(price));
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>(create: (_) => cubit),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: FullAskedServcePoge(askedService: _project())),
      ),
    ),
  ));
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

// -------------------------------------------------------------------------------------------------------------- the moderator's page

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _offerId = '01a0c1d2-0000-7000-8000-00000000f001';

Map<String, dynamic> _answer(num price) => <String, dynamic>{
      'quote': <String, dynamic>{
        'id': _offerId, 'status': 'pending', 'price': price, 'filedAt': '2026-11-10T08:00:00.000Z',
        'contractor': <String, dynamic>{'id': 'c1', 'name': 'مقاول التجربة'},
      },
      'rounds': <Map<String, dynamic>>[
        <String, dynamic>{'ordinal': 1, 'byRole': 'customer', 'kind': 'counter', 'price': price, 'durationDays': 0, 'note': '', 'at': '2026-11-11T08:00:00.000Z'},
      ],
      'changes': <Map<String, dynamic>>[
        <String, dynamic>{
          'ordinal': 1, 'kind': 'priced', 'changed': <String>['price'], 'price': price, 'startsOn': null, 'endsOn': null, 'message': null, 'warranty': null,
          'at': '2026-11-12T12:00:00.000Z', 'before': <String, dynamic>{}, 'void': false,
        },
        <String, dynamic>{
          'ordinal': 2, 'kind': 'resplit', 'changed': <String>['stages'], 'price': price, 'startsOn': null, 'endsOn': null, 'message': null, 'warranty': null,
          'at': '2026-11-13T12:00:00.000Z', 'before': <String, dynamic>{}, 'void': false,
        },
      ],
      'schedule': <dynamic>[],
      'messages': <dynamic>[],
      'request': <String, dynamic>{'id': 'r1', 'slug': 'kitchen', 'status': 'open', 'deleted': false, 'customerId': 'u1', 'customerName': 'خالد القحطاني'},
    };

class _Server {
  _Server(this.price);
  final num price;
  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async => http.Response(jsonEncode(_answer(price)), 200, headers: _json)),
  );
  late final ReportQueueApi api = ReportQueueApi(client);
}

class _Moderator extends UsersCubit {
  _Moderator() : super();
}

Future<void> _pumpModerator(WidgetTester tester, num price) async {
  tester.view
    ..physicalSize = const Size(400 * 3, 2600 * 3)
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final _Moderator users = _Moderator();
  addTearDown(users.close);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(value: users, child: ModeratorOfferPage(offerId: _offerId, queue: _Server(price).api)),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

String _words(WidgetTester tester, String key) => tester
    .widgetList<Text>(find.descendant(of: find.byKey(ValueKey<String>(key)), matching: find.byType(Text)))
    .map((Text t) => t.data ?? '')
    .join(' | ');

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

  group('THE PROJECT PAGE\'S BAR: the contractor\'s filed quote says its price with its halalas', () {
    testWidgets('F1 a quote of 1,000.50 says «1,000.50 ريال» in the bar, and «1,001» is nowhere', (WidgetTester tester) async {
      await _pumpProject(tester, 1000.50);
      expect(find.descendant(of: find.byKey(const ValueKey<String>('projectQuoteBar')), matching: find.text('تفاصيل عرضك')), findsOneWidget, reason: 'CONTROL: the quote\'s bar is drawn');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('projectQuotePrice'))).data, '1,000.50 ريال');
      expect(find.textContaining('1,001'), findsNothing);
    });

    testWidgets('F2 CONTROL: a whole 1,000 says «1,000 ريال» exactly as before', (WidgetTester tester) async {
      await _pumpProject(tester, 1000);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('projectQuotePrice'))).data, '1,000 ريال');
    });
  });

  group('THE MODERATOR\'S «مسار العرض» names the offer\'s prices with their halalas', () {
    testWidgets('M1 the header, the counter, the «حدد السعر» step and the re-split say «1,000.50 ريال»', (WidgetTester tester) async {
      await _pumpModerator(tester, 1000.50);
      expect(_words(tester, 'moderatorOfferHeader'), contains('السعر الحالي 1,000.50 ريال'));
      expect(_words(tester, 'moderatorEvent-round-1'), contains('اقترح العميل سعرًا: 1,000.50 ريال'));
      expect(_words(tester, 'moderatorEvent-step-1'), contains('السعر: 1,000.50 ريال'));
      expect(_words(tester, 'moderatorEvent-step-2'), contains('السعر المتفق عليه: 1,000.50 ريال'));
      expect(find.textContaining('1,001'), findsNothing);
    });

    testWidgets('M2 CONTROL: a whole 1,000 says «1,000 ريال» in the same four places', (WidgetTester tester) async {
      await _pumpModerator(tester, 1000);
      expect(_words(tester, 'moderatorOfferHeader'), contains('السعر الحالي 1,000 ريال'));
      expect(_words(tester, 'moderatorEvent-round-1'), contains('اقترح العميل سعرًا: 1,000 ريال'));
      expect(_words(tester, 'moderatorEvent-step-1'), contains('السعر: 1,000 ريال'));
      expect(_words(tester, 'moderatorEvent-step-2'), contains('السعر المتفق عليه: 1,000 ريال'));
    });
  });
}
