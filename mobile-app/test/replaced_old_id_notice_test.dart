// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-NT-OLD-ID (0511, LOW-7; the owner, 23 Nov 2026: «you will creae a fresh new project and delete the only one»): the customer's
// own notice about a project that was REPLACED — a refusal, a takedown, any moderation line written before the replacement — still
// names the OLD address, which is deleted for good. The tap opens the NEW project: the owner's read of the old address answers 404
// naming its replacement (`error.replacedBy`), the seam follows it ONCE, and the page that opens is the replacement's. Driven through
// the real seam over a recorded transport, and through the page's own tap (`openNotification`), not through a fake of either.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _phone = '+966552160052';
const String _old = '01a0c1d2-0000-7000-8000-00000000cc01';
const String _new = '01a0c1d2-0000-7000-8000-00000000cc02';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

Map<String, dynamic> _row(String id, {required String status}) => <String, dynamic>{
      'id': id, 'slug': 's-$id', 'details': 'ترميم واجهة فيلا مع دهان خارجي للأسوار', 'status': status, 'reviewNote': '',
      'cityId': 7, 'districtId': null, 'lat': null, 'lng': null, 'locationUrl': '', 'projectTypeKey': null, 'contractScope': null,
      'budgetMin': 0, 'budgetMax': 0, 'isUrgent': false, 'applicationsCount': 0, 'views': 0, 'tradeIds': <int>[3],
      'specs': <String, dynamic>{}, 'sitePhotos': <Map<String, dynamic>>[], 'inspirationPhotos': <Map<String, dynamic>>[],
      'postedAt': '2026-11-23T12:00:00.000Z', 'publishedAt': null, 'completedAt': null, 'cancelledAt': null,
      'hireChatId': null, 'takenDown': false,
    };

/// The transport: the old address answers 404 naming [replacedBy] (when set); the new one answers itself. Every path asked, in order.
class _Transport {
  _Transport({this.replacedBy});
  final String? replacedBy;
  final List<String> asked = <String>[];

  RequestsOwnerApi api() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(
          accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        final String p = req.url.path;
        asked.add(p.replaceFirst('/api/v1', ''));
        if (p.endsWith('/places')) {
          return http.Response(jsonEncode(<String, dynamic>{
            'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
            'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
            'districts': <Map<String, dynamic>>[],
          }), 200, headers: _json);
        }
        if (p.endsWith('/trades')) {
          return http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}]}), 200, headers: _json);
        }
        if (p.endsWith('/me/requests/$_old')) {
          return http.Response(jsonEncode(<String, dynamic>{
            'error': <String, dynamic>{'code': 'not_found', if (replacedBy != null) 'replacedBy': replacedBy},
          }), 404, headers: _json);
        }
        if (p.endsWith('/me/requests/$_new')) return http.Response(jsonEncode(_row(_new, status: 'pending')), 200, headers: _json);
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
      }),
    );
    return RequestsOwnerApi(client, PlacesApi(client), TradesApi(client));
  }

  /// The project reads among everything asked (the catalogues are not the question).
  List<String> get projectReads => asked.where((String p) => p.startsWith('/me/requests/')).toList();
}

/// The tap's side reads (the account's profile, the row marked read) are not the question and have no server here.
class _Users extends UsersCubit {
  @override
  Future<void> profileRead({Duration within = const Duration(seconds: 8)}) async {}
}

class _Notices extends NotificationsCubit {
  @override
  Future<void> markAsRead(NotificationModel notification) async {}
}

NotificationModel _notice(String targetId) => NotificationModel(
    id: '01a0c1d2-0000-7000-8000-0000000000e9', type: NotificationType.moderation, title: 'لم يتم نشر مشروعك', body: 'مشروعك: اذكر المدينة',
    read: true, createdAt: DateTime.utc(2026, 11, 22), targetType: 'request', targetId: targetId);

Future<dynamic> _pump(WidgetTester tester, UsersCubit users) async {
  // The providers sit ABOVE the app, as the real ones do, so a page pushed over the inbox finds them.
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>(create: (_) => _Notices()),
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<ListingsCubit>(create: (_) => ListingsCubit()),
        BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()),
        BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
      ],
      child: const MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: NotificationsPage()),
      ),
    ),
  ));
  await tester.pump();
  return tester.state(find.byType(NotificationsPage));
}

void main() {
  late String? wasPhone;
  late bool wasGuest;
  setUp(() {
    wasPhone = userPhone;
    wasGuest = isGuestUser;
    userPhone = _phone;
    isGuestUser = false;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
  });

  UsersCubit cubit(_Transport t) => _Users()
    ..requestsOwner = t.api()
    ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'سلطان', 'phone': _phone, 'wasCustomer': true});

  testWidgets('THE TAP on the customer\'s own notice for the OLD address opens the NEW project: the old address is read once, answers 404 naming its '
      'replacement, the replacement is read once — no third read, no board read, no loop', (WidgetTester tester) async {
    final _Transport t = _Transport(replacedBy: _new);
    final UsersCubit users = cubit(t);
    addTearDown(users.close);
    final dynamic state = await _pump(tester, users);

    final Widget? resolved = await state.resolveTarget(_notice(_old)) as Widget?;
    expect(resolved, isA<FullAskedServcePoge>());
    expect((resolved! as FullAskedServcePoge).askedService.apiId, _new, reason: 'the page the tap resolves is the replacement\'s');
    expect(t.projectReads, <String>['/me/requests/$_old', '/me/requests/$_new'], reason: 'one follow: the old address, then the new one');

    // The tap itself: the page is pushed over the inbox, and it is the NEW project's.
    t.asked.clear();
    await state.openNotification(_notice(_old));
    for (int i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.byType(FullAskedServcePoge), findsOneWidget, reason: 'a project page opened over the inbox');
    expect((tester.widget(find.byType(FullAskedServcePoge)) as FullAskedServcePoge).askedService.apiId, _new);
    expect(t.projectReads, <String>['/me/requests/$_old', '/me/requests/$_new']);
    expect(t.asked.where((String p) => p.startsWith('/requests')), isEmpty, reason: 'the board was not asked for a project that is the reader\'s own');
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('CONTROL: a 404 that names nobody (a contractor\'s link, a project its owner deleted) opens nothing, and the replacement is never read',
      (WidgetTester tester) async {
    final _Transport t = _Transport();
    final UsersCubit users = cubit(t);
    addTearDown(users.close);
    final dynamic state = await _pump(tester, users);
    expect(await state.resolveTarget(_notice(_old)), isNull);
    expect(t.projectReads, <String>['/me/requests/$_old'], reason: 'one read of the old address, and that is all');
  });
}
