// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// API-ONLY-b (rev22, W-2): the profile's eight edits on the API, each through the cubit — what it
// sends, and that the account as the server ANSWERED it is what the page then holds, the fields
// the edit did not name included. A rename un-verifies a verified contractor on the server (0110,
// Decision Y); the cubit took seven named fields from the answer and kept «موثق».
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image_picker/image_picker.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/me_api.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/verification.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _phone = '+966552160054';
const String _verifiedAt = '2026-10-20T09:00:00.000Z';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[
    <String, dynamic>{'id': 10, 'name': 'الرياض', 'regionId': 1, 'isRegion': true},
    <String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false},
  ],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[
    <String, dynamic>{'id': 3, 'label': 'سباكة'},
    <String, dynamic>{'id': 7, 'label': 'كهرباء'},
    // Retired (legal issue 19, 0575): the server still names it, for whoever holds it.
    <String, dynamic>{'id': 17, 'label': 'عامل'},
  ],
};
const Map<int, String> _tradeLabel = <int, String>{3: 'سباكة', 7: 'كهرباء', 17: 'عامل'};

/// The account as `/me` answers it, in the server's words.
Map<String, dynamic> _me({
  String name = 'مؤسسة الاختبار',
  String city = 'الرياض',
  int cityId = 10,
  String about = '',
  String imageUrl = '',
  List<int> trades = const <int>[3],
  bool isAvailable = true,
  String? rate,
  String verification = 'verified',
  String? verifiedAt = _verifiedAt,
}) =>
    <String, dynamic>{
      'id': 'c-me', 'slug': 'مؤسسة-الاختبار', 'phone': _phone, 'name': name, 'role': 'contractor', 'imageUrl': imageUrl,
      'aboutMe': about, 'city': <String, dynamic>{'id': cityId, 'name': city}, 'verificationStatus': verification,
      'verifiedAt': verifiedAt, 'nafathVerified': false, 'createdAt': '2026-01-01T00:00:00.000Z',
      'contractor': <String, dynamic>{
        'trades': <Map<String, dynamic>>[
          for (final int t in trades) <String, dynamic>{'id': t, 'label': _tradeLabel[t]},
        ],
        'isAvailable': isAvailable,
        'hourlyRateText': rate,
      },
    };

/// The API, answering each write with the account as it now stands ([answer]), and recording what was sent.
class _Server {
  _Server(this.answer);

  Map<String, dynamic> Function(http.Request) answer;
  final List<String> heard = <String>[];
  final List<Object?> bodies = <Object?>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'c-me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request r) async {
      final String path = r.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
      if (path == '/trades') return http.Response(jsonEncode(_trades), 200, headers: _json);
      heard.add('${r.method} $path');
      bodies.add(r.body.isEmpty ? null : jsonDecode(r.body));
      return http.Response(jsonEncode(answer(r)), 200, headers: _json);
    }),
  );
}

class _Uploads implements PhotoUploads {
  @override
  Future<PickedPhoto> uploadPublicImage(File file) async => const PickedPhoto(url: 'https://files.test/public/images/u-9.webp', uploadId: 'u-9');
}

/// A cubit holding the account as `/me` first answered it ([held]).
UsersCubit _cubit(_Server s, Map<String, dynamic> held) {
  final UsersCubit cubit = UsersCubit()
    ..meApi = MeApi(s.client)
    ..placesApi = PlacesApi(s.client)
    ..tradesApi = TradesApi(s.client)
    ..photoUploads = _Uploads()
    ..pickProfilePhoto = (() async => XFile('/picked/me.jpg'))
    ..currentUserModel = userModelFromMe(held);
  addTearDown(cubit.close);
  return cubit;
}

/// A context for the edits' toasts.
Future<BuildContext> _context(WidgetTester tester) async {
  late BuildContext context;
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext _, Widget? __) => MaterialApp(home: Builder(builder: (BuildContext c) {
      context = c;
      return const SizedBox.shrink();
    })),
  ));
  return context;
}

Future<void> _toastsOut(WidgetTester tester) async {
  await tester.pump(const Duration(seconds: 5));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('THE EIGHT EDITS each send their own route and body, and the page then holds the account as the server answered it',
      (WidgetTester tester) async {
    final BuildContext context = await _context(tester);
    Map<String, dynamic> now = _me(verification: 'unverified', verifiedAt: null);
    final _Server s = _Server((_) => now);
    final UsersCubit cubit = _cubit(s, now);
    UserModel me() => cubit.currentUserModel!;

    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء');
    await cubit.updateNameFromCubit(name: ' مؤسسة البناء ', phone: _phone, context: context);
    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء', city: 'الخرج', cityId: 11);
    expect(await cubit.updateLocationFromCubit(location: 'الخرج', phone: _phone, context: context), isTrue);
    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء', city: 'الخرج', cityId: 11, imageUrl: 'https://files.test/public/images/u-9.webp');
    await cubit.updateProfileImageUrl();
    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء', city: 'الخرج', cityId: 11, imageUrl: 'https://files.test/public/images/u-9.webp', trades: <int>[3, 7]);
    await cubit.addNewService(service: 'كهرباء', context: context);
    expect(me().services, <String>['سباكة', 'كهرباء']);
    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء', city: 'الخرج', cityId: 11, imageUrl: 'https://files.test/public/images/u-9.webp', trades: <int>[7]);
    await cubit.removeUserService('سباكة');
    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء', city: 'الخرج', cityId: 11, imageUrl: 'https://files.test/public/images/u-9.webp', trades: <int>[7], rate: '150 ريال');
    await cubit.updateHourRateFormCubit(rate: '150 ريال', context: context);
    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء', city: 'الخرج', cityId: 11, imageUrl: 'https://files.test/public/images/u-9.webp', trades: <int>[7], rate: '150 ريال', about: 'نبني منذ ٢٠٠٥');
    await cubit.updateUserAboutMe('نبني منذ ٢٠٠٥', context);
    now = _me(verification: 'unverified', verifiedAt: null, name: 'مؤسسة البناء', city: 'الخرج', cityId: 11, imageUrl: 'https://files.test/public/images/u-9.webp', trades: <int>[7], rate: '150 ريال', about: 'نبني منذ ٢٠٠٥', isAvailable: false);
    expect(await cubit.setAvailabilityFromCubit(false), isTrue);
    await _toastsOut(tester);

    expect(s.heard, <String>['PATCH /me', 'PATCH /me', 'PUT /me/photo', 'PUT /me/services', 'PUT /me/services', 'PATCH /me', 'PATCH /me', 'PATCH /me']);
    expect(s.bodies, <Object?>[
      <String, dynamic>{'name': 'مؤسسة البناء'},
      <String, dynamic>{'cityId': 11},
      <String, dynamic>{'uploadId': 'u-9'},
      <String, dynamic>{'tradeIds': <int>[3, 7]},
      <String, dynamic>{'tradeIds': <int>[7]},
      <String, dynamic>{'contractor': <String, dynamic>{'hourlyRateText': '150 ريال'}},
      <String, dynamic>{'aboutMe': 'نبني منذ ٢٠٠٥'},
      <String, dynamic>{'contractor': <String, dynamic>{'isAvailable': false}},
    ]);
    expect(<Object>[me().name, me().location, me().imageUrl, me().services, me().hourlyRate, me().aboutMe, me().isAvailable], <Object>[
      'مؤسسة البناء', 'الخرج', 'https://files.test/public/images/u-9.webp', <String>['كهرباء'], '150 ريال', 'نبني منذ ٢٠٠٥', false,
    ]);
  });

  testWidgets('A HELD «عامل» (retired, legal issue 19, 11 Dec 2026) is left out of the list a change sends: the server refuses it '
      '(0575, trade_retired), so keeping it would stop every change to the list', (WidgetTester tester) async {
    final BuildContext context = await _context(tester);
    Map<String, dynamic> now = _me(trades: <int>[17, 3]);
    final _Server s = _Server((_) => now);
    final UsersCubit cubit = _cubit(s, now);
    expect(cubit.currentUserModel!.services, <String>['عامل', 'سباكة'], reason: 'it is not held: this measures nothing');
    now = _me(trades: <int>[3, 7]);
    await cubit.addNewService(service: 'كهرباء', context: context);
    await _toastsOut(tester);
    expect(s.bodies, <Object?>[<String, dynamic>{'tradeIds': <int>[3, 7]}]);
    expect(cubit.currentUserModel!.services, <String>['سباكة', 'كهرباء']);
  });

  testWidgets('A RENAME OF A VERIFIED CONTRACTOR: the server un-verifies (0110, Decision Y), and the page holds what it answered — '
      'no badge, no date — where it kept «موثق» (rev22, API-ONLY W-2)', (WidgetTester tester) async {
    final BuildContext context = await _context(tester);
    final _Server s = _Server((_) => _me(name: 'مؤسسة البناء', verification: 'unverified', verifiedAt: null));
    final UsersCubit cubit = _cubit(s, _me());
    expect(<Object>[cubit.currentUserModel!.isVerified, cubit.currentUserModel!.verifiedAt], <Object>[true, _verifiedAt],
        reason: 'CONTROL: held verified, with its date');
    await cubit.updateNameFromCubit(name: 'مؤسسة البناء', phone: _phone, context: context);
    await tester.pump();
    // W8-1: the toast spells «الاسم» (hamzat wasl), not «الأسم».
    expect(find.text('تم تعديل الاسم'), findsOneWidget);
    await _toastsOut(tester);
    final UserModel me = cubit.currentUserModel!;
    expect(<Object>[me.name, me.verificationStatus, me.isVerified, me.verifiedAt], <Object>['مؤسسة البناء', VerificationStatus.unverified, false, '']);
  });

  testWidgets('P2\'S NOTE is kept while the rejection it explains stands, and dropped once an answer moves the status',
      (WidgetTester tester) async {
    final BuildContext context = await _context(tester);
    String status = 'rejected';
    final _Server s = _Server((_) => _me(verification: status, verifiedAt: null, about: 'نبذة'));
    final UsersCubit cubit = _cubit(s, _me(verification: 'rejected', verifiedAt: null));
    cubit.currentUserModel!.verificationNote = 'رقم السجل التجاري يتكون من 10 أرقام';
    await cubit.updateUserAboutMe('نبذة', context);
    expect(cubit.currentUserModel!.verificationNote, 'رقم السجل التجاري يتكون من 10 أرقام');
    status = 'pending';
    await cubit.updateUserAboutMe('نبذة', context);
    expect(<Object>[cubit.currentUserModel!.verificationStatus, cubit.currentUserModel!.verificationNote], <Object>[VerificationStatus.pending, '']);
    await _toastsOut(tester);
  });

  testWidgets('THE RENAME SHEET tells a verified contractor, before the save, that a rename takes the badge — and nobody else',
      (WidgetTester tester) async {
    final BuildContext context = await _context(tester);
    for (final (String status, bool told) in <(String, bool)>[('verified', true), ('pending', false), ('unverified', false)]) {
      final UsersCubit cubit = _cubit(_Server((_) => _me()), _me(verification: status));
      unawaited(showEditNameSheet(context, cubit: cubit, phone: _phone, currentName: 'مؤسسة الاختبار'));
      await tester.pumpAndSettle();
      expect(find.text('تعديل الاسم'), findsOneWidget, reason: 'CONTROL: the sheet is open ($status)');
      expect(find.text(kRenameUnverifies), told ? findsOneWidget : findsNothing, reason: status);
      Navigator.of(context).pop();
      await tester.pumpAndSettle();
    }
  });

  testWidgets('W8-1: A NAME UNDER THREE LETTERS is refused on the sheet in its own words, «الاسم» spelt right, and nothing is sent',
      (WidgetTester tester) async {
    final BuildContext context = await _context(tester);
    final _Server s = _Server((_) => _me());
    final UsersCubit cubit = _cubit(s, _me(verification: 'unverified', verifiedAt: null));
    unawaited(showEditNameSheet(context, cubit: cubit, phone: _phone, currentName: 'مؤسسة الاختبار'));
    await tester.pumpAndSettle();
    expect(<Object>[find.text('تعديل الاسم').evaluate().length, find.text('الاسم الجديد هنا').evaluate().length], <int>[1, 1],
        reason: 'CONTROL: the sheet is open, its title and hint spelt «الاسم»');
    await tester.enterText(find.byType(TextField), 'مب');
    await tester.tap(find.text('حفظ'));
    await tester.pumpAndSettle();
    expect(find.text('يجب ألا يقل الاسم عن 3 أحرف'), findsOneWidget);
    expect(s.heard, isEmpty);
    Navigator.of(context).pop();
    await tester.pumpAndSettle();
  });
}
