// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What a list says under its last row when the next page failed. ListEndFooter draws its `error`
// as it is given, and nine of its seventeen hosts gave it their cubit's error — a code, never a
// sentence: `network`, `unavailable`, `firestore-unavailable`, drawn in red under the board, the
// two admin queues, «عروضي», «عقاراتي» and «إعلاناتي» (the phone lane's reviewer, R22-P45-1).
// The other eight passed a sentence of their own. Now all seventeen do.
//
// Every host is listed below with the sentence it passes, written out — an expectation read from
// the code would agree with whatever the code says — so a new host fails here until someone has
// given it words.
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/widgets/list_footer.dart';

/// Every ListEndFooter in lib/, by file, with the sentence its `error:` passes.
const Map<String, List<String>> _hosts = <String, List<String>>{
  'lib/ui/pages/marketplace_page.dart': <String>['تعذر تحميل المزيد من العروض'],
  'lib/ui/pages/my_listings_page.dart': <String>['تعذر تحميل المزيد من العروض'],
  'lib/ui/pages/listings_admin_page.dart': <String>['تعذر تحميل المزيد من العروض'],
  'lib/ui/pages/my_offers_page.dart': <String>['تعذر تحميل المزيد من العروض'],
  'lib/ui/pages/properties_page.dart': <String>['تعذر تحميل المزيد من العقارات'],
  'lib/ui/pages/properties_admin_page.dart': <String>['تعذر تحميل المزيد من العقارات'],
  'lib/ui/pages/my_properties_page.dart': <String>['تعذر تحميل المزيد من الإعلانات'],
  'lib/ui/pages/my_sponsored_ads_page.dart': <String>['تعذر تحميل المزيد من الإعلانات'],
  'lib/ui/pages/sponsored_admin_page.dart': <String>['تعذر تحميل المزيد من الإعلانات'],
  'lib/ui/pages/projects_admin_page.dart': <String>['تعذر تحميل المزيد من المشاريع'],
  'lib/ui/pages/asked_services_page.dart': <String>['تعذر تحميل المزيد من المشاريع'],
  'lib/ui/pages/my_requests_page.dart': <String>['تعذر تحميل المزيد من الطلبات'],
  'lib/ui/pages/workers_page.dart': <String>['تعذر تحميل المزيد من المقاولين'],
  'lib/ui/pages/workers_by_rating_page.dart': <String>['تعذر تحميل المزيد من المقاولين'],
  'lib/ui/pages/goodes_page.dart': <String>['تعذر تحميل المزيد من المنتجات'],
  'lib/ui/pages/my_goods_page.dart': <String>['تعذر تحميل المزيد من المنتجات'],
  'lib/ui/pages/idea_gallery_page.dart': <String>['تعذر تحميل المزيد من الصور'],
};

/// Each `ListEndFooter(` call in [source], to its closing parenthesis.
List<String> _calls(String source) {
  final List<String> calls = <String>[];
  int from = 0;
  while (true) {
    final int at = source.indexOf('ListEndFooter(', from);
    if (at < 0) return calls;
    int depth = 0;
    int i = at + 'ListEndFooter'.length;
    for (; i < source.length; i++) {
      if (source[i] == '(') depth++;
      if (source[i] == ')' && --depth == 0) break;
    }
    calls.add(source.substring(at, i + 1));
    from = i + 1;
  }
}

/// The `error:` argument of [call], to the comma that ends it.
String? _errorArgument(String call) {
  final int at = call.indexOf(RegExp(r'\berror:'));
  if (at < 0) return null;
  int depth = 0;
  int i = at;
  for (; i < call.length; i++) {
    final String c = call[i];
    if (c == '(' || c == '[' || c == '{') depth++;
    if (c == ')' || c == ']' || c == '}') {
      if (depth == 0) break;
      depth--;
    }
    if (c == ',' && depth == 0) break;
  }
  return call.substring(at + 'error:'.length, i).trim();
}

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

class _Owner implements ListingsOwnerReads {
  _Owner(this.failure);

  final Object failure;
  int calls = 0;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    calls++;
    if (startAfter != null) throw failure;
    return ListingsPage(listings: <Listing>[_live()], cursor: const PageCursor('c1'), exhausted: false);
  }

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _Fs implements ListingsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Api implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

Listing _live() => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض منشور', 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': DateTime.now().toString(), 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: 'M1');

/// What «عروضي»'s footer draws once its second page failed with [failure].
Future<List<String>> _footerAfter(WidgetTester tester, Object failure) async {
  userPhone = _seller;
  isGuestUser = false;
  final _Owner owner = _Owner(failure);
  final ListingsCubit cubit =
      ListingsCubit(listingsFirestore: _Fs(), listingsWrites: _Api(), listingsOwner: owner, notificationsFirestore: _Bell());
  cubit.bind(_seller);
  addTearDown(cubit.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  await cubit.loadMine(more: true);
  await tester.pumpAndSettle();
  expect(owner.calls, 2, reason: 'page one, then the page that fails');
  return tester
      .widgetList<Text>(find.descendant(of: find.byType(ListEndFooter), matching: find.byType(Text)))
      .map((Text t) => t.data ?? '')
      .toList();
}

void main() {
  test('every host passes a sentence, the one listed for it, and none is left unlisted', () {
    final Map<String, List<String>> found = <String, List<String>>{};
    final List<String> raw = <String>[];
    for (final File file in Directory('lib').listSync(recursive: true).whereType<File>()) {
      final String path = file.path.replaceAll(r'\', '/');
      if (!path.endsWith('.dart')) continue;
      // The class's own constructor is the definition, not a host.
      if (path.endsWith('ui/widgets/list_footer.dart')) continue;
      for (final String call in _calls(file.readAsStringSync())) {
        final String? error = _errorArgument(call);
        if (error == null) {
          (found[path] ??= <String>[]).add('<no error:>');
          continue;
        }
        // What the argument draws: its string literals. What it must not draw: a value read from
        // a state — anything left once the literals and the `… == null` tests are taken out that
        // names an error, or a `??` that would fall back to one.
        final List<String> literals =
            RegExp(r"'([^']*)'").allMatches(error).map((RegExpMatch m) => m.group(1)!).toList();
        final String rest = error
            .replaceAll(RegExp(r"'[^']*'"), "''")
            .replaceAll(RegExp(r'[\w?.!]+\s*==\s*null'), '');
        if (rest.contains('??') || RegExp(r'(\.|\b_)error\b').hasMatch(rest)) raw.add('$path: $error');
        (found[path] ??= <String>[]).addAll(literals);
      }
    }
    // The control: the scan finds a call where one is known to be.
    expect(found['lib/ui/pages/workers_page.dart'], isNotNull, reason: 'the scan finds no call at all');
    expect(raw, isEmpty, reason: 'a host that draws a state\'s error as it is');
    expect(found, _hosts);
  });

  // The page, as a seller sees it: the second page of «عروضي» fails three ways, and each draws the
  // page's sentence and the retry — never the code. Before, it drew the code (rev22's probe).
  for (final MapEntry<String, Object> arm in <String, Object>{
    'no connection on the API build': const ApiException(0, 'network'),
    'the API answers 503': const ApiException(503, 'unavailable'),
    'Firestore offline': FirebaseException(plugin: 'cloud_firestore', code: 'unavailable'),
  }.entries) {
    testWidgets('«عروضي»: ${arm.key} — the footer says so in words', (WidgetTester tester) async {
      expect(await _footerAfter(tester, arm.value), <String>['تعذر تحميل المزيد من العروض', 'إعادة المحاولة']);
    });
  }
}
