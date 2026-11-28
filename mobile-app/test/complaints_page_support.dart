// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What the tests of the complaints page in pathwalk round 5, batch B2 share (items 45, 47's complainant half, 48 and «found 2»):
// the register's door as an HTTP stub that records every request, the page pumped on a phone-wide view, a signed-in cubit with a
// name, and the finders the form needs. Nothing here is a test; the pages' own files are.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/complaints_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';

const Map<String, String> jsonHeaders = <String, String>{'content-type': 'application/json; charset=utf-8'};

// Declared in backend/etl/fixtures/known-numbers.txt.
const String kPhone = '0552160053';
const String kOtherPhone = '0559020008';
const String kCaseNumber = 'MK-2026-000201';
const String kRegistered = '2026-11-01T10:05:00.000Z';
const String kDue = '2026-11-08T10:05:00.000Z';

http.Response okBody(Map<String, dynamic> body) => http.Response(jsonEncode(body), 200, headers: jsonHeaders);

http.Response refusedBody(int status, String code) =>
    http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code}}), status, headers: jsonHeaders);

/// A case as Q2 to Q5 answer it (core's `TrackedComplaint`), in [status]; [category] is its type's key.
Map<String, dynamic> trackedCase({
  String status = 'inReview',
  String caseNumber = kCaseNumber,
  String category = 'ad',
  bool canRespond = true,
  bool canWithdraw = true,
  bool canAppeal = false,
}) =>
    <String, dynamic>{
      'caseNumber': caseNumber, 'registeredAt': kRegistered, 'dueAt': kDue, 'closedAt': null, 'status': status,
      'statusLabel': 'x', 'category': category, 'categoryLabel': 'x', 'subject': 'إعلان بسعر غير صحيح',
      'details': 'السعر المكتوب في الإعلان غير السعر الذي طلبه المعلن', 'reference': '', 'lastAction': 'none',
      'actionLabel': 'x', 'resolutionNote': '', 'resolvedAt': null, 'appealCount': 0, 'processingLabel': 'يومان',
      'processingMinutes': 0, 'overdue': false, 'paused': false, 'metSla': null, 'canRespond': canRespond,
      'canWithdraw': canWithdraw, 'canAppeal': canAppeal,
      'timeline': <Map<String, dynamic>>[
        <String, dynamic>{
          'status': 'received', 'statusLabel': 'x', 'action': 'none', 'actionLabel': 'x', 'actor': 'platform', 'at': kRegistered, 'note': '',
        },
      ],
      'evidence': <Map<String, dynamic>>[],
      'slotsLeft': 5,
    };

/// The register's door, answering by path and recording every request.
class RegisterStub {
  RegisterStub(this.routes);

  final Map<String, FutureOr<http.Response> Function(http.Request)> routes;
  final List<http.Request> api = <http.Request>[];

  /// The routes asked, without the prefix, in order.
  List<String> get paths => api.map((http.Request r) => r.url.path.replaceFirst('/api/v1', '')).toList();

  int count(String path) => paths.where((String p) => p == path).length;

  Map<String, dynamic> body(int i) => jsonDecode(api[i].body) as Map<String, dynamic>;

  /// The body of the LAST request to [path].
  Map<String, dynamic> lastBody(String path) => body(paths.lastIndexOf(path));

  /// The object store's requests (an evidence PUT), answered with an empty 200.
  final List<http.Request> store = <http.Request>[];

  ComplaintsApi client() => ComplaintsApi(
        ApiClient(
          baseUrl: 'http://api.test/api/v1',
          client: MockClient((http.Request r) async {
            api.add(r);
            final FutureOr<http.Response> Function(http.Request)? answer = routes[r.url.path.replaceFirst('/api/v1', '')];
            return answer == null ? refusedBody(404, 'not_found') : answer(r);
          }),
        ),
        store: MockClient((http.Request r) async {
          store.add(r);
          return http.Response('', 200);
        }),
      );
}

/// A signed-in account's cubit: [name] is what its profile says (the model is not built when [name] is null).
class SignedInUsers extends UsersCubit {
  SignedInUsers(String? name) {
    if (name != null) currentUserModel = userNamed(name);
  }
}

UserModel userNamed(String name) => UserModel(
      name: name, location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: kPhone, stars: '0', wasCustomer: true, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

/// The app's Arabic font, as the goldens load it: the test font draws every glyph a full square.
Future<void> loadArabicFont() async {
  final ByteData data = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync().buffer.asUint8List());
  for (final String family in <String>['font', 'Roboto']) {
    final FontLoader loader = FontLoader(family)..addFont(Future<ByteData>.value(data));
    await loader.load();
  }
}

/// [child] on a view [logicalHeight] tall and 400 wide (the design's width), over [users] when given.
///
/// The default height holds the whole form built at once; a phone's height (800) makes the page the lazy list it is.
Future<void> pumpPage(WidgetTester tester, Widget child, {UsersCubit? users, double logicalHeight = 5000}) async {
  await loadArabicFont();
  tester.view.physicalSize = Size(400 * 3, logicalHeight * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  Widget home = MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: child));
  if (users != null) {
    addTearDown(users.close);
    home = BlocProvider<UsersCubit>.value(value: users, child: home);
  }
  await tester.pumpWidget(ScreenUtilInit(designSize: const Size(400, 800), builder: (BuildContext context, Widget? _) => home));
  await tester.pumpAndSettle();
}

/// The text field under [label] (a required field's label carries ` *`).
Finder fieldUnder(String label) {
  final Finder text = find.byWidgetPredicate((Widget w) => w is Text && (w.data == label || w.data == '$label *'));
  return find.descendant(of: find.ancestor(of: text, matching: find.byType(Column)).first, matching: find.byType(TextField));
}

String textOf(WidgetTester tester, Finder field) => tester.widget<TextField>(field).controller!.text;

Future<void> tapIt(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pumpAndSettle();
  await tester.tap(f);
  await tester.pumpAndSettle();
}

/// The card of a type, by the type's key.
Finder categoryCard(String key) => find.byKey(ValueKey<String>('complaint-category-$key'));

/// The check marks drawn on the picker: one per chosen type, so one at most.
Finder get categoryChecks => find.byKey(const ValueKey<String>('complaint-category-check'));

/// Lets the four-second toasts run out, so no timer outlives the test.
Future<void> toastsOut(WidgetTester tester) async {
  await tester.pump(const Duration(seconds: 5));
  await tester.pumpAndSettle();
}
