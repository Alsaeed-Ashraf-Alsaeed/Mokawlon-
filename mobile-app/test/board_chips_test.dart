// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «الكل» and «المغلقة» on the projects board (rev, H5-0b-2c). The API's board holds open projects
// alone (`RequestsReads`, divergence 1), so a page showing it must not offer a closed list that is
// always empty — and the board is shown on TWO pages: the home feed's «see more»
// (`AskedServicesPage`) and the contractor's own «الطلبات» tab (`MyRequestsPage`, not `onlyMine`).
// Both ask the store (`holdsClosed`), so each is built here over the real `RequestsApi` and over the
// real Firestore class; the customer's «طلباتي», whose rows hold closed ones, keeps all three.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/asked_services_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

/// The real `RequestsApi`, over a server whose board is empty. [asked] records each board page asked.
RequestsApi _api(List<String> asked) {
  final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(null),
    client: MockClient((http.Request req) async {
      final String p = req.url.path;
      if (p.endsWith('/places')) {
        return http.Response(jsonEncode(<String, dynamic>{'regions': <dynamic>[], 'cities': <dynamic>[], 'districts': <dynamic>[]}), 200, headers: _json);
      }
      if (p.endsWith('/trades')) return http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[]}), 200, headers: _json);
      if (p.endsWith('/requests')) {
        asked.add(req.url.query);
        return http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}), 200, headers: _json);
      }
      return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
    }),
  );
  return RequestsApi(client, PlacesApi(client), TradesApi(client));
}

/// The real Firestore class — `holdsClosed` included — with only its board query answered empty.
class _Firestore extends UsersFirestore {
  final List<AskedServiceFilter> asked = <AskedServiceFilter>[];
  @override
  Future<QueryPage> paginateAskedServices({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all, String? postedAfter}) async {
    asked.add(filter);
    return QueryPage.end;
  }
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// `phone` reads Firebase Auth's session in the app, which a widget test has none of: nobody is
/// signed in, so «طلباتي» settles empty without reaching a store.
class _Cubit extends UsersCubit {
  _Cubit() : super(notificationsFirestore: _Bell());
  @override
  String get phone => '';
}

UsersCubit _overApi(List<String> asked) => _Cubit()
  ..usersFirestore = _Firestore()
  ..requestsReads = _api(asked);
UsersCubit _overFirestore(_Firestore store) => _Cubit()..usersFirestore = store;

Future<void> _pump(WidgetTester tester, Widget page, UsersCubit cubit) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(value: cubit, child: Scaffold(body: page)),
      ),
    ),
  ));
  // The first board page is asked for at or after the first frame; let it land and settle.
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

/// How many times each chip's label is on screen.
Map<String, int> _chips(List<String> labels) =>
    <String, int>{for (final String label in labels) label: find.text(label).evaluate().length};

const List<String> _withUrgent = <String>['المفتوحة', 'المغلقة', 'الكل', 'العاجلة'];
const List<String> _status = <String>['المفتوحة', 'المغلقة', 'الكل'];

void main() {
  late bool wasGuest;
  setUp(() => wasGuest = isGuestUser);
  tearDown(() => isGuestUser = wasGuest);

  group('the contractor\'s «الطلبات» tab (MyRequestsPage, the work feed)', () {
    testWidgets('OVER THE API: none of «المفتوحة» / «المغلقة» / «الكل» — its board is open projects alone — while العاجلة stays; and the API is the store that answered', (WidgetTester tester) async {
      isGuestUser = true;
      final List<String> asked = <String>[];
      await _pump(tester, const MyRequestsPage(onlyMine: false), _overApi(asked));
      expect(_chips(_withUrgent), <String, int>{'المفتوحة': 0, 'المغلقة': 0, 'الكل': 0, 'العاجلة': 1});
      expect(asked, isNotEmpty, reason: 'the page never reached the API\'s board — the chips were decided over nothing');
    });

    testWidgets('OVER FIRESTORE — the control: the instrument sees all three and العاجلة, and Firestore is the store that answered', (WidgetTester tester) async {
      isGuestUser = true;
      final _Firestore store = _Firestore();
      await _pump(tester, const MyRequestsPage(onlyMine: false), _overFirestore(store));
      expect(_chips(_withUrgent), <String, int>{'المفتوحة': 1, 'المغلقة': 1, 'الكل': 1, 'العاجلة': 1});
      expect(store.asked, isNotEmpty);
    });
  });

  testWidgets('THE CUSTOMER\'S «طلباتي» (onlyMine) keeps all three over the API — its rows are their own, closed ones included — and has no العاجلة', (WidgetTester tester) async {
    isGuestUser = true;
    await _pump(tester, const MyRequestsPage(onlyMine: true), _overApi(<String>[]));
    expect(_chips(_withUrgent), <String, int>{'المفتوحة': 1, 'المغلقة': 1, 'الكل': 1, 'العاجلة': 0});
  });

  group('the home feed\'s «see more» (AskedServicesPage)', () {
    testWidgets('OVER THE API: none of the three, and the API is the store that answered', (WidgetTester tester) async {
      isGuestUser = true;
      final List<String> asked = <String>[];
      await _pump(tester, const AskedServicesPage(), _overApi(asked));
      expect(_chips(_status), <String, int>{'المفتوحة': 0, 'المغلقة': 0, 'الكل': 0});
      expect(asked, isNotEmpty);
    });

    testWidgets('OVER FIRESTORE — the control: all three', (WidgetTester tester) async {
      isGuestUser = true;
      final _Firestore store = _Firestore();
      await _pump(tester, const AskedServicesPage(), _overFirestore(store));
      expect(_chips(_status), <String, int>{'المفتوحة': 1, 'المغلقة': 1, 'الكل': 1});
      expect(store.asked, isNotEmpty);
    });
  });
}
