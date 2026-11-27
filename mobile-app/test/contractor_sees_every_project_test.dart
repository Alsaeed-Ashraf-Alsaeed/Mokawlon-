// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every contractor sees every project (the owner, 20 November 2026). The contractor's «الطلبات» tab
// (`MyRequestsPage`, not `onlyMine`) used to open narrowed to the services the contractor had listed
// («تناسب خدماتي», `_matchMyTrades = true`), so a plumber saw plumbing and nothing else. It opens on the
// whole board now, and the narrowing is a switch the contractor turns on. Built over the real
// `RequestsApi`, so what is asserted is the query the board actually sent: no `trades` on the first
// page, the contractor's own trade ids once the switch is on, none again once it is off.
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
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'no_adverts.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _plumbing = 'سباكة';
const String _onLabel = 'مشاريع تناسب تخصصاتك (1)';
const String _offLabel = 'كل المشاريع المعروضة';

/// The real `RequestsApi`, over a server whose catalogue names «سباكة» (id 3) and whose board is
/// empty. [asked] records the query string of each board page asked.
RequestsApi _api(List<String> asked) {
  final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(null),
    client: MockClient((http.Request req) async {
      final String p = req.url.path;
      if (p.endsWith('/places')) {
        return http.Response(jsonEncode(<String, dynamic>{'regions': <dynamic>[], 'cities': <dynamic>[], 'districts': <dynamic>[]}), 200, headers: _json);
      }
      if (p.endsWith('/trades')) {
        return http.Response(jsonEncode(<String, dynamic>{
          'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': _plumbing}],
        }), 200, headers: _json);
      }
      if (p.endsWith('/requests')) {
        asked.add(req.url.query);
        return http.Response(jsonEncode(<String, dynamic>{'items': <dynamic>[], 'nextCursor': null}), 200, headers: _json);
      }
      return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
    }),
  );
  return RequestsApi(client, PlacesApi(client), TradesApi(client));
}

/// A signed-in contractor who listed one service.
class _Contractor extends UsersCubit {
  _Contractor(List<String> asked) : super() {
    requestsReads = _api(asked);
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[_plumbing],
      comments: <dynamic>[], phone: '0500000001', stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => '0500000001';
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

/// The `trades` each board page asked for: the comma-free ids the query carried, or none.
List<String?> _tradesAsked(List<String> asked) =>
    <String?>[for (final String q in asked) Uri.parse('x://x?$q').queryParametersAll['trades']?.join(',')];

void main() {
  late bool wasGuest;
  setUp(() => wasGuest = isGuestUser);
  tearDown(() => isGuestUser = wasGuest);

  testWidgets('A CONTRACTOR WITH ONE LISTED SERVICE: the board opens on EVERY project (no `trades` asked), the switch reads «كل المشاريع المعروضة», and turning it on and off narrows and widens the question', (WidgetTester tester) async {
    isGuestUser = false;
    final List<String> asked = <String>[];
    final UsersCubit cubit = _Contractor(asked);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: MultiBlocProvider(
            providers: <BlocProvider<dynamic>>[BlocProvider<UsersCubit>.value(value: cubit), noAdvertsProvider()],
            child: const Scaffold(body: MyRequestsPage(onlyMine: false)),
          ),
        ),
      ),
    ));
    await _settle(tester);

    expect(asked, isNotEmpty, reason: 'the page never reached the API\'s board — nothing below was decided over a real question');
    expect(_tradesAsked(asked).toSet(), <String?>{null},
        reason: 'the contractor\'s board opened narrowed to their own services — a contractor must see every project');
    expect(find.text(_offLabel), findsOneWidget, reason: 'the switch is not drawn off, or not drawn');
    expect(find.text(_onLabel), findsNothing);

    // Opt in: the contractor's own service goes to the server as its catalogue id.
    await tester.tap(find.text(_offLabel));
    await _settle(tester);
    expect(_tradesAsked(asked).last, '3', reason: 'turning «تناسب خدماتي» on did not ask for the contractor\'s trade');
    expect(find.text(_onLabel), findsOneWidget);

    // And back off: the whole board again.
    await tester.tap(find.text(_onLabel));
    await _settle(tester);
    expect(_tradesAsked(asked).last, isNull, reason: 'turning the switch off did not widen the question back to every project');
    expect(find.text(_offLabel), findsOneWidget);
  });
}
